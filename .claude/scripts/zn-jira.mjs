#!/usr/bin/env node
// Acesso ao Jira pela REST API, para quando o MCP `atlassian` não está habilitado.
//
//   node .claude/scripts/zn-jira.mjs get PROJ-123
//   node .claude/scripts/zn-jira.mjs comment PROJ-123 < texto.txt
//   node .claude/scripts/zn-jira.mjs transitions PROJ-123
//   node .claude/scripts/zn-jira.mjs transition PROJ-123 "Em revisão"
//
// Lê `.zhinan/jira.json` na raiz do projeto. O token vem de JIRA_API_TOKEN, se definido,
// ou do campo `token`. Saída: um JSON no stdout; erros em uma linha no stderr, sem token
// nem corpo de resposta (SEC-020, SEC-024, SEC-025). Sem dependências: Node >= 20.

import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CONFIG_PATH = '.zhinan/jira.json';
export const TOKEN_VARIABLE = 'JIRA_API_TOKEN';
export const TIMEOUT_MS = 15_000;
export const MAX_REDIRECTS = 3;
const MAX_COMMENT_BYTES = 32 * 1024;
const TICKET = /^[A-Z][A-Z0-9_]+-\d+$/;
const PROJECT = /^[A-Z][A-Z0-9_]+$/;
const FIELDS = 'summary,description,status,issuetype,priority,labels,comment,issuelinks,subtasks,parent,assignee,reporter';

/** Erro com mensagem segura para exibir: nunca contém token, cabeçalhos nem corpo de resposta. */
export class JiraError extends Error {
  constructor(message, { usage = false } = {}) {
    super(message);
    this.name = 'JiraError';
    this.usage = usage;
  }
}

const isPlaceholder = (value) => typeof value === 'string' && /^<[^<>\n]+>$/.test(value.trim());
const isText = (value) => typeof value === 'string' && value.trim() !== '';

/** Lê e valida o config. Devolve a configuração pronta e o token, sem tocar na rede. */
export async function loadConfig({ root, env = process.env, read = readFile }) {
  const path = `${root.replace(/\/$/, '')}/${CONFIG_PATH}`;
  let raw = null;
  try {
    raw = await read(path, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw new JiraError(`não foi possível ler ${CONFIG_PATH} (${error.code ?? 'erro'})`);
  }

  // Mesmo com o token em JIRA_API_TOKEN, a url e o modo de autenticação vêm do arquivo.
  if (raw === null) throw new JiraError(`${CONFIG_PATH} não existe; crie-o com \`zhinan install jira\``);
  const fromEnv = (env[TOKEN_VARIABLE] ?? '').trim();

  let config;
  try {
    config = JSON.parse(raw);
  } catch {
    // A mensagem do parser pode citar um trecho do arquivo, e o arquivo pode ter o token.
    throw new JiraError(`${CONFIG_PATH} não é um JSON válido`);
  }
  if (config === null || typeof config !== 'object' || Array.isArray(config)) {
    throw new JiraError(`${CONFIG_PATH} deve ser um objeto JSON`);
  }

  const auth = config.auth;
  if (auth !== 'basic' && auth !== 'bearer') throw new JiraError(`${CONFIG_PATH}: auth deve ser "basic" (Jira Cloud) ou "bearer" (Server/Data Center)`);
  const token = fromEnv !== '' ? fromEnv : (config.token ?? '');

  const required = { url: config.url, ...(auth === 'basic' ? { email: config.email } : {}), ...(fromEnv === '' ? { token } : {}) };
  const unfilled = Object.entries(required).filter(([, value]) => isPlaceholder(value)).map(([name]) => name);
  if (config.project !== undefined && isPlaceholder(config.project)) unfilled.push('project');
  if (unfilled.length > 0) {
    throw new JiraError(`${CONFIG_PATH} ainda tem os valores do modelo (${unfilled.join(', ')}); preencha-os ou remova project se não usar`);
  }
  const missing = Object.entries(required).filter(([, value]) => !isText(value)).map(([name]) => name);
  if (missing.length > 0) {
    const hint = missing.includes('token') ? ` (o token também pode vir de ${TOKEN_VARIABLE})` : '';
    throw new JiraError(`${CONFIG_PATH}: campo obrigatório ausente ou vazio: ${missing.join(', ')}${hint}`);
  }
  if (config.project !== undefined && !PROJECT.test(String(config.project))) {
    throw new JiraError(`${CONFIG_PATH}: project deve ser a chave do projeto, como PROJ`);
  }

  return { base: parseBaseUrl(config.url), auth, email: auth === 'basic' ? config.email.trim() : null, token: String(token).trim() };
}

/** Somente HTTPS, sem credenciais embutidas na URL. */
export function parseBaseUrl(value) {
  let url;
  try {
    url = new URL(String(value).trim());
  } catch {
    throw new JiraError('url do Jira inválida');
  }
  if (url.protocol !== 'https:') throw new JiraError('url do Jira deve usar HTTPS');
  if (url.username !== '' || url.password !== '') throw new JiraError('url do Jira não pode conter usuário nem senha');
  return { origin: url.origin, path: url.pathname.replace(/\/+$/, '') };
}

export function authorization({ auth, email, token }) {
  if (auth === 'bearer') return `Bearer ${token}`;
  return `Basic ${Buffer.from(`${email}:${token}`, 'utf8').toString('base64')}`;
}

export function assertTicket(id) {
  if (typeof id !== 'string' || !TICKET.test(id)) throw new JiraError('identificador do ticket inválido (esperado algo como PROJ-123)', { usage: true });
  return id;
}

const STATUS_MESSAGES = new Map([
  [400, 'requisição recusada pelo Jira (400)'],
  [401, 'autenticação recusada (401): verifique auth, email e token'],
  [403, 'acesso negado (403): verifique as permissões do usuário no Jira'],
  [404, 'ticket ou recurso não encontrado (404)'],
  [429, 'limite de requisições do Jira atingido (429)'],
]);

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

/**
 * Chama a API. A credencial só vai ao host configurado: redirecionamento para outro host
 * é recusado e redirecionamento de escrita não é seguido.
 */
export async function jiraRequest(config, { method = 'GET', path, body }, { fetchFn = globalThis.fetch, timeoutMs = TIMEOUT_MS } = {}) {
  let url = new URL(`${config.base.origin}${config.base.path}/rest/api/2/${path}`);
  const headers = { Authorization: authorization(config), Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) };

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
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new JiraError(`o Jira não respondeu em ${Math.round(timeoutMs / 1000)}s`);
      throw new JiraError(`falha de rede ao acessar o Jira (${error?.cause?.code ?? error?.code ?? 'erro'})`);
    }

    if (REDIRECTS.has(response.status)) {
      const location = response.headers.get('location');
      let next = null;
      try {
        next = location === null ? null : new URL(location, url);
      } catch {
        next = null;
      }
      if (next === null) throw new JiraError(`redirecionamento inválido do Jira (${response.status})`);
      if (next.origin !== config.base.origin) throw new JiraError('o Jira redirecionou para outro host; a credencial não foi enviada');
      if (method !== 'GET') throw new JiraError(`o Jira redirecionou uma escrita (${response.status}); confira a url configurada`);
      if (hops >= MAX_REDIRECTS) throw new JiraError('redirecionamentos demais');
      url = next;
      continue;
    }

    if (!response.ok) {
      const known = STATUS_MESSAGES.get(response.status);
      if (known) throw new JiraError(known);
      throw new JiraError(response.status >= 500 ? `erro do servidor Jira (${response.status})` : `o Jira respondeu ${response.status}`);
    }
    if (response.status === 204) return null;
    try {
      return await response.json();
    } catch (error) {
      // O tempo limite também vale para a leitura do corpo.
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new JiraError(`o Jira não respondeu em ${Math.round(timeoutMs / 1000)}s`);
      throw new JiraError('resposta do Jira não é um JSON válido');
    }
  }
}

const person = (user) => (user ? { name: user.displayName ?? null } : null);

/** Só o que a análise do ticket precisa: sem e-mail, id de conta nem URLs internas. */
export function summarizeIssue(issue) {
  const fields = issue.fields ?? {};
  return {
    key: issue.key,
    summary: fields.summary ?? null,
    description: fields.description ?? null,
    status: fields.status?.name ?? null,
    type: fields.issuetype?.name ?? null,
    priority: fields.priority?.name ?? null,
    labels: fields.labels ?? [],
    assignee: person(fields.assignee),
    reporter: person(fields.reporter),
    parent: fields.parent ? { key: fields.parent.key, summary: fields.parent.fields?.summary ?? null } : null,
    subtasks: (fields.subtasks ?? []).map((task) => ({ key: task.key, summary: task.fields?.summary ?? null, status: task.fields?.status?.name ?? null })),
    links: (fields.issuelinks ?? []).map((link) => {
      const outward = link.outwardIssue !== undefined;
      const other = outward ? link.outwardIssue : link.inwardIssue;
      return {
        type: outward ? link.type?.outward : link.type?.inward,
        key: other?.key ?? null,
        summary: other?.fields?.summary ?? null,
        status: other?.fields?.status?.name ?? null,
      };
    }),
    comments: (fields.comment?.comments ?? []).map((item) => ({ author: item.author?.displayName ?? null, created: item.created ?? null, body: item.body ?? '' })),
  };
}

export const getIssue = async (config, id, options) =>
  summarizeIssue(await jiraRequest(config, { path: `issue/${assertTicket(id)}?fields=${FIELDS}` }, options));

export async function listTransitions(config, id, options) {
  const result = await jiraRequest(config, { path: `issue/${assertTicket(id)}/transitions` }, options);
  return (result?.transitions ?? []).map((item) => ({ id: item.id, name: item.name, to: item.to?.name ?? null }));
}

export async function addComment(config, id, text, options) {
  assertTicket(id);
  if (typeof text !== 'string' || text.trim() === '') throw new JiraError('o texto do comentário vem do stdin e não pode ser vazio', { usage: true });
  if (Buffer.byteLength(text, 'utf8') > MAX_COMMENT_BYTES) throw new JiraError(`o comentário excede ${MAX_COMMENT_BYTES / 1024} KiB`, { usage: true });
  const created = await jiraRequest(config, { method: 'POST', path: `issue/${id}/comment`, body: { body: text } }, options);
  return { ok: true, id: created?.id ?? null, created: created?.created ?? null };
}

export async function moveIssue(config, id, wanted, options) {
  assertTicket(id);
  if (!isText(wanted)) throw new JiraError('informe o nome da transição', { usage: true });
  const available = await listTransitions(config, id, options);
  const key = wanted.trim().toLowerCase();
  const found = available.find((item) => item.name.toLowerCase() === key || item.id === wanted.trim());
  if (!found) {
    const names = available.map((item) => item.name).join(', ') || 'nenhuma';
    throw new JiraError(`transição inexistente para ${id}; disponíveis: ${names}`);
  }
  await jiraRequest(config, { method: 'POST', path: `issue/${id}/transitions`, body: { transition: { id: found.id } } }, options);
  return { ok: true, key: id, transition: found.name, to: found.to };
}

async function readStdin(stream) {
  if (stream.isTTY) throw new JiraError('envie o texto do comentário pelo stdin (ex.: ... comment PROJ-123 < texto.txt)', { usage: true });
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > MAX_COMMENT_BYTES) throw new JiraError(`o comentário excede ${MAX_COMMENT_BYTES / 1024} KiB`, { usage: true });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const USAGE = 'uso: zn-jira.mjs get|transitions <ID> | comment <ID> (texto no stdin) | transition <ID> <nome>';

/** Executa um comando. Devolve o código de saída; todo erro vira uma linha no stderr. */
export async function main(argv, { root, env = process.env, stdin = process.stdin, stdout = process.stdout, stderr = process.stderr, read, fetchFn, timeoutMs } = {}) {
  try {
    const [command, id, ...rest] = argv;
    const commands = ['get', 'comment', 'transitions', 'transition'];
    if (!commands.includes(command)) throw new JiraError(USAGE, { usage: true });
    if (id === undefined) throw new JiraError(USAGE, { usage: true });
    assertTicket(id);
    if ((command !== 'transition' && rest.length > 0) || (command === 'transition' && rest.length !== 1)) throw new JiraError(USAGE, { usage: true });

    // O texto é lido antes da rede: um stdin ausente falha sem enviar nada.
    const text = command === 'comment' ? await readStdin(stdin) : null;
    const config = await loadConfig({ root, env, read });
    const options = { fetchFn, timeoutMs };

    const actions = {
      get: () => getIssue(config, id, options),
      transitions: () => listTransitions(config, id, options),
      comment: () => addComment(config, id, text, options),
      transition: () => moveIssue(config, id, rest[0], options),
    };
    stdout.write(`${JSON.stringify(await actions[command](), null, 2)}\n`);
    return 0;
  } catch (error) {
    // Só mensagens próprias: o texto de erros inesperados poderia citar a requisição.
    const safe = error instanceof JiraError ? error.message : 'erro inesperado';
    stderr.write(`erro: ${safe}\n`);
    return error instanceof JiraError && error.usage ? 2 : 1;
  }
}

// `realpathSync`: o projeto pode ser acessado por um link simbólico.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  // A raiz do projeto é a de `.claude/scripts/..`, não o diretório de onde o comando foi chamado.
  const root = fileURLToPath(new URL('../../', import.meta.url));
  process.exitCode = await main(process.argv.slice(2), { root });
}
