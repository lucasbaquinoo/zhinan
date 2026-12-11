#!/usr/bin/env node
// Abre Pull Request (GitHub) ou Merge Request (GitLab) pela REST API, para quando o MCP
// do provedor não está habilitado.
//
//   node .claude/scripts/zn-git.mjs find   --head <branch> --base <branch>
//   node .claude/scripts/zn-git.mjs create --head <branch> --base <branch> [--draft] < texto
//
// No `create`, a primeira linha do stdin é o título e o restante, a descrição.
//
// Lê `.zhinan/git.json` na raiz do projeto. O token vem de GITHUB_TOKEN ou GITLAB_TOKEN,
// conforme o provedor, ou do campo `token`. Saída: um JSON no stdout; erros em uma linha no
// stderr, sem token nem corpo de resposta (SEC-020, SEC-024, SEC-025). Sem dependências: Node >= 20.

import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';

export const CONFIG_PATH = '.zhinan/git.json';
export const TOKEN_VARIABLES = { github: 'GITHUB_TOKEN', gitlab: 'GITLAB_TOKEN' };
export const TIMEOUT_MS = 15_000;
export const MAX_REDIRECTS = 3;
const MAX_INPUT_BYTES = 64 * 1024;
const MAX_TITLE_LENGTH = 255;
const SEGMENT = /^[A-Za-z0-9_.-]+$/;
const INVALID_BRANCH = /[\s~^:?*[\\\u0000-\u001F\u007F]|\.\.|@\{|^[-/]|\/$|\/\/|\.lock$|\.$/;
const UNTRUSTED_CERTIFICATE = new Set([
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
]);

/** Erro com mensagem segura para exibir: nunca contém token, cabeçalhos nem corpo de resposta. */
export class GitApiError extends Error {
  constructor(message, { usage = false } = {}) {
    super(message);
    this.name = 'GitApiError';
    this.usage = usage;
  }
}

const isPlaceholder = (value) => typeof value === 'string' && /^<[^<>\n]+>$/.test(value.trim());
const isText = (value) => typeof value === 'string' && value.trim() !== '';

/** Somente HTTPS, sem credenciais, consulta ou fragmento. */
export function parseInstanceUrl(value) {
  let url;
  try {
    url = new URL(String(value).trim());
  } catch {
    throw new GitApiError(`${CONFIG_PATH}: url inválida`);
  }
  if (url.protocol !== 'https:') throw new GitApiError(`${CONFIG_PATH}: url deve usar HTTPS`);
  if (url.username !== '' || url.password !== '') throw new GitApiError(`${CONFIG_PATH}: url não pode conter usuário nem senha`);
  if (url.search !== '' || url.hash !== '') throw new GitApiError(`${CONFIG_PATH}: url deve ser só o endereço da instância`);
  return { origin: url.origin, host: url.hostname, path: url.pathname.replace(/\/+$/, '') };
}

/** Endereço da API a partir do endereço da instância usado no navegador. */
export function apiBase(provider, instance) {
  if (provider === 'github' && ['github.com', 'www.github.com', 'api.github.com'].includes(instance.host)) {
    return { origin: 'https://api.github.com', path: '' };
  }
  const suffix = provider === 'github' ? '/api/v3' : '/api/v4';
  const path = instance.path.endsWith(suffix) ? instance.path : `${instance.path}${suffix}`;
  return { origin: instance.origin, path };
}

/** `grupo/projeto` validado: no GitHub são dois níveis; no GitLab, dois ou mais. */
export function parseRepository(value, provider) {
  const segments = String(value).split('/');
  const valid =
    segments.every((segment) => SEGMENT.test(segment) && segment !== '.' && segment !== '..') &&
    (provider === 'github' ? segments.length === 2 : segments.length >= 2);
  return valid ? segments.join('/') : null;
}

/**
 * Caminho do repositório em um remote HTTPS ou SSH. O host do remote é descartado: a
 * credencial só vai ao host do config.
 */
export function repositoryFromRemote(remote, { provider, instancePath = '' }) {
  const value = String(remote ?? '').trim();
  let path = null;
  let web = false;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (!['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol)) return null;
    web = url.protocol.startsWith('http');
    path = url.pathname;
  } else {
    // Forma `usuario@host:caminho`. Um caminho local (inclusive `C:\...`) não serve.
    const scp = /^(?:[^/@\s]+@)?[^/:\s]{2,}:(?!\/\/)(.+)$/.exec(value);
    if (!scp) return null;
    path = scp[1];
  }
  path = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
  // Só a URL web carrega o subcaminho em que a instância está instalada.
  const prefix = instancePath.replace(/^\/+|\/+$/g, '').replace(/\/?api\/v[34]$/, '');
  if (web && prefix !== '' && path.startsWith(`${prefix}/`)) path = path.slice(prefix.length + 1);
  return parseRepository(path, provider);
}

export async function originUrl(root) {
  try {
    // Sem shell (SEC-012).
    const { stdout } = await promisify(execFile)('git', ['remote', 'get-url', 'origin'], { cwd: root, timeout: TIMEOUT_MS });
    return stdout.trim();
  } catch {
    return null;
  }
}

/** Lê e valida o config. Devolve a configuração pronta e o token, sem tocar na rede. */
export async function loadConfig({ root, env = process.env, read = readFile, remoteUrl = originUrl }) {
  let raw;
  try {
    raw = await read(`${root.replace(/\/$/, '')}/${CONFIG_PATH}`, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') throw new GitApiError(`${CONFIG_PATH} não existe; crie-o com \`zhinan install git\``);
    throw new GitApiError(`não foi possível ler ${CONFIG_PATH} (${error.code ?? 'erro'})`);
  }

  let config;
  try {
    config = JSON.parse(raw);
  } catch {
    // A mensagem do parser pode citar um trecho do arquivo, e o arquivo pode ter o token.
    throw new GitApiError(`${CONFIG_PATH} não é um JSON válido`);
  }
  if (config === null || typeof config !== 'object' || Array.isArray(config)) {
    throw new GitApiError(`${CONFIG_PATH} deve ser um objeto JSON`);
  }

  const { provider } = config;
  if (isPlaceholder(provider)) throw new GitApiError(`${CONFIG_PATH} ainda tem os valores do modelo (provider); use "github" ou "gitlab"`);
  if (!Object.hasOwn(TOKEN_VARIABLES, provider)) throw new GitApiError(`${CONFIG_PATH}: provider deve ser "github" ou "gitlab"`);

  const variable = TOKEN_VARIABLES[provider];
  const fromEnv = (env[variable] ?? '').trim();
  const token = fromEnv !== '' ? fromEnv : (config.token ?? '');

  const required = { url: config.url, ...(fromEnv === '' ? { token } : {}) };
  const unfilled = Object.entries(required).filter(([, value]) => isPlaceholder(value)).map(([name]) => name);
  if (isPlaceholder(config.repository)) unfilled.push('repository');
  if (unfilled.length > 0) {
    throw new GitApiError(`${CONFIG_PATH} ainda tem os valores do modelo (${unfilled.join(', ')}); preencha-os`);
  }
  const missing = Object.entries(required).filter(([, value]) => !isText(value)).map(([name]) => name);
  if (missing.length > 0) {
    const hint = missing.includes('token') ? ` (o token também pode vir de ${variable})` : '';
    throw new GitApiError(`${CONFIG_PATH}: campo obrigatório ausente ou vazio: ${missing.join(', ')}${hint}`);
  }

  const instance = parseInstanceUrl(config.url);
  let repository;
  if (config.repository !== undefined) {
    repository = parseRepository(config.repository, provider);
    if (repository === null) throw new GitApiError(`${CONFIG_PATH}: repository deve ser como dono/projeto`);
  } else {
    repository = repositoryFromRemote(await remoteUrl(root), { provider, instancePath: instance.path });
    if (repository === null) {
      throw new GitApiError(`não foi possível identificar o repositório pelo remote origin; informe repository em ${CONFIG_PATH}`);
    }
  }

  return { provider, api: apiBase(provider, instance), repository, token: String(token).trim() };
}

const STATUS_MESSAGES = new Map([
  [400, 'requisição recusada (400)'],
  [401, 'autenticação recusada (401): verifique o token'],
  [403, 'acesso negado (403): verifique as permissões do token'],
  [404, 'repositório não encontrado ou sem acesso (404): verifique url, repository e as permissões do token'],
  [409, 'conflito (409): já existe um pedido para essas branches'],
  [422, 'requisição recusada (422): confira se as branches foram enviadas e se há commits entre elas; se o plano não aceita rascunho, tente sem --draft'],
  [429, 'limite de requisições atingido (429)'],
]);

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

const headersFor = ({ provider, token }) =>
  provider === 'github'
    ? { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'zn-git' }
    : { 'PRIVATE-TOKEN': token, Accept: 'application/json', 'User-Agent': 'zn-git' };

const isTimeout = (error) => error?.name === 'TimeoutError' || error?.name === 'AbortError';

function networkError(error, timeoutMs) {
  if (isTimeout(error)) return new GitApiError(`o servidor não respondeu em ${Math.round(timeoutMs / 1000)}s`);
  const code = error?.cause?.code ?? error?.code ?? 'erro';
  if (UNTRUSTED_CERTIFICATE.has(code)) {
    return new GitApiError(`certificado não reconhecido (${code}); para uma CA interna, defina NODE_EXTRA_CA_CERTS com o caminho do certificado`);
  }
  return new GitApiError(`falha de rede ao acessar o servidor (${code})`);
}

/**
 * Chama a API. O token só vai ao host derivado do config: redirecionamento para outro host
 * é recusado e redirecionamento de escrita não é seguido.
 */
export async function apiRequest(config, { method = 'GET', path, body }, { fetchFn = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
  let url = new URL(`${config.api.origin}${config.api.path}/${path}`);
  const headers = { ...headersFor(config), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) };

  for (let hops = 0; ; hops += 1) {
    let response;
    try {
      response = await fetchFn(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw networkError(error, timeoutMs);
    }

    if (REDIRECTS.has(response.status)) {
      const location = response.headers.get('location');
      let next = null;
      try {
        next = location === null ? null : new URL(location, url);
      } catch {
        next = null;
      }
      if (next === null) throw new GitApiError(`redirecionamento inválido (${response.status})`);
      if (next.origin !== config.api.origin) throw new GitApiError('o servidor redirecionou para outro host; o token não foi enviado');
      if (method !== 'GET') throw new GitApiError(`o servidor redirecionou uma escrita (${response.status}); confira url e repository`);
      if (hops >= MAX_REDIRECTS) throw new GitApiError('redirecionamentos demais');
      url = next;
      continue;
    }

    if (!response.ok) {
      const known = STATUS_MESSAGES.get(response.status);
      if (known) throw new GitApiError(known);
      throw new GitApiError(response.status >= 500 ? `erro do servidor (${response.status})` : `o servidor respondeu ${response.status}`);
    }
    try {
      return await response.json();
    } catch (error) {
      // O tempo limite também vale para a leitura do corpo.
      if (isTimeout(error)) throw networkError(error, timeoutMs);
      throw new GitApiError('a resposta não é um JSON válido; confira a url configurada');
    }
  }
}

// O que muda entre os provedores: caminhos, corpo e nomes dos campos da resposta.
const PROVIDERS = {
  github: {
    findPath: ({ repository }, { head, base }) => {
      const owner = repository.split('/')[0];
      return `repos/${repository}/pulls?${new URLSearchParams({ state: 'open', head: `${owner}:${head}`, base, per_page: '1' })}`;
    },
    createPath: ({ repository }) => `repos/${repository}/pulls`,
    createBody: ({ head, base, title, body, draft }) => ({ title, body, head, base, draft }),
    summarize: (item) => ({ number: item.number, url: item.html_url, title: item.title, draft: Boolean(item.draft) }),
  },
  gitlab: {
    findPath: ({ repository }, { head, base }) =>
      `projects/${encodeURIComponent(repository)}/merge_requests?${new URLSearchParams({ state: 'opened', source_branch: head, target_branch: base, per_page: '1' })}`,
    createPath: ({ repository }) => `projects/${encodeURIComponent(repository)}/merge_requests`,
    // No GitLab o rascunho é indicado pelo prefixo do título.
    createBody: ({ head, base, title, body, draft }) => ({
      source_branch: head,
      target_branch: base,
      title: draft && !/^draft:/i.test(title) ? `Draft: ${title}` : title,
      description: body,
    }),
    summarize: (item) => ({ number: item.iid, url: item.web_url, title: item.title, draft: Boolean(item.draft ?? item.work_in_progress) }),
  },
};

export function assertBranch(name, option) {
  if (typeof name !== 'string' || name === '' || name.length > 255 || INVALID_BRANCH.test(name)) {
    throw new GitApiError(`informe uma branch válida em ${option}`, { usage: true });
  }
  return name;
}

/** Primeira linha: título. O restante, sem as linhas em branco do começo: descrição. */
export function parseText(text) {
  const [first = '', ...rest] = String(text).replace(/\r\n/g, '\n').split('\n');
  const title = first.trim();
  if (title === '') throw new GitApiError('a primeira linha do stdin é o título e não pode ser vazia', { usage: true });
  if (title.length > MAX_TITLE_LENGTH) throw new GitApiError(`o título excede ${MAX_TITLE_LENGTH} caracteres`, { usage: true });
  return { title, body: rest.join('\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd() };
}

/** PR ou MR aberto de `head` para `base`, ou `{ found: false }`. */
export async function findRequest(config, branches, options) {
  const provider = PROVIDERS[config.provider];
  const list = await apiRequest(config, { path: provider.findPath(config, branches) }, options);
  if (!Array.isArray(list)) throw new GitApiError('resposta inesperada; confira provider e url');
  return list.length > 0 ? { found: true, ...provider.summarize(list[0]) } : { found: false };
}

/** Cria o PR ou MR, a menos que já exista um aberto: repetir o comando não duplica (ARQ-005). */
export async function createRequest(config, request, options) {
  const { found, ...existing } = await findRequest(config, request, options);
  if (found) return { created: false, ...existing };
  const provider = PROVIDERS[config.provider];
  const created = await apiRequest(config, { method: 'POST', path: provider.createPath(config), body: provider.createBody(request) }, options);
  return { created: true, ...provider.summarize(created) };
}

async function readStdin(stream) {
  if (stream.isTTY) throw new GitApiError('envie o título e a descrição pelo stdin', { usage: true });
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > MAX_INPUT_BYTES) throw new GitApiError(`o texto excede ${MAX_INPUT_BYTES / 1024} KiB`, { usage: true });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const USAGE = 'uso: zn-git.mjs find|create --head <branch> --base <branch> [--draft] (no create, título e descrição no stdin)';

function parseCommand(argv) {
  const [command, ...args] = argv;
  if (command !== 'find' && command !== 'create') throw new GitApiError(USAGE, { usage: true });
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: { head: { type: 'string' }, base: { type: 'string' }, ...(command === 'create' ? { draft: { type: 'boolean' } } : {}) },
      strict: true,
    }));
  } catch {
    throw new GitApiError(USAGE, { usage: true });
  }
  return { command, head: assertBranch(values.head, '--head'), base: assertBranch(values.base, '--base'), draft: Boolean(values.draft) };
}

/** Executa um comando. Devolve o código de saída; todo erro vira uma linha no stderr. */
export async function main(argv, { root, env = process.env, stdin = process.stdin, stdout = process.stdout, stderr = process.stderr, read, remoteUrl, fetchFn, timeoutMs } = {}) {
  try {
    const { command, ...request } = parseCommand(argv);
    // O texto é lido antes da rede: um stdin inválido falha sem enviar nada.
    const text = command === 'create' ? parseText(await readStdin(stdin)) : {};
    const config = await loadConfig({ root, env, read, remoteUrl });
    const run = command === 'create' ? createRequest : findRequest;
    stdout.write(`${JSON.stringify(await run(config, { ...request, ...text }, { fetchFn, timeoutMs }), null, 2)}\n`);
    return 0;
  } catch (error) {
    // Só mensagens próprias: o texto de erros inesperados poderia citar a requisição.
    const safe = error instanceof GitApiError ? error.message : 'erro inesperado';
    stderr.write(`erro: ${safe}\n`);
    return error instanceof GitApiError && error.usage ? 2 : 1;
  }
}

// `realpathSync`: o projeto pode ser acessado por um link simbólico.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  // A raiz do projeto é a de `.claude/scripts/..`, não o diretório de onde o comando foi chamado.
  const root = fileURLToPath(new URL('../../', import.meta.url));
  process.exitCode = await main(process.argv.slice(2), { root });
}
