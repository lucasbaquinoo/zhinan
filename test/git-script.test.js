import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import {
  GitApiError,
  apiBase,
  apiRequest,
  assertBranch,
  createRequest,
  findRequest,
  loadConfig,
  main,
  originUrl,
  parseInstanceUrl,
  parseText,
  repositoryFromRemote,
} from '../.claude/scripts/zn-git.mjs';
import { tempDir } from './support/fixtures.js';

// Dados fictícios (COD-026): domínio .invalid nunca resolve e o token não vale em lugar algum.
const TOKEN = 'token-ficticio-0123456789';
const HOST = 'https://gitlab.exemplo.invalid';
const SCRIPT = fileURLToPath(new URL('../.claude/scripts/zn-git.mjs', import.meta.url));
const TEMPLATE = fileURLToPath(new URL('../claude/git.template.json', import.meta.url));

const github = { provider: 'github', url: 'https://github.com', token: TOKEN };
const gitlab = { provider: 'gitlab', url: HOST, token: TOKEN };

function project(t, config) {
  const root = tempDir(t, 'zhinan-git-');
  mkdirSync(join(root, '.zhinan'), { recursive: true });
  if (config !== undefined) writeFileSync(join(root, '.zhinan/git.json'), typeof config === 'string' ? config : JSON.stringify(config));
  return root;
}

const remoteUrl = async () => 'git@outro-host.invalid:grupo/projeto.git';
const load = (t, config, env = {}, remote = remoteUrl) => loadConfig({ root: project(t, config), env, remoteUrl: remote });
const failure = async (promise) => promise.then(() => assert.fail('deveria falhar'), (error) => error);
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

/** fetch simulado: registra as chamadas e responde na ordem dada. */
function fakeFetch(...responses) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url: String(url), ...init });
    const next = responses.length > 1 ? responses.shift() : responses[0];
    return typeof next === 'function' ? next(url, init) : next.clone();
  };
  return { fetchFn, calls };
}

// ---- config e token --------------------------------------------------------------------

test('git: config completo dos dois provedores', async (t) => {
  assert.deepEqual(await load(t, github), { provider: 'github', api: { origin: 'https://api.github.com', path: '' }, repository: 'grupo/projeto', token: TOKEN });
  assert.deepEqual(await load(t, gitlab), { provider: 'gitlab', api: { origin: HOST, path: '/api/v4' }, repository: 'grupo/projeto', token: TOKEN });
});

test('git: config ausente indica o caminho e o comando de instalação', async (t) => {
  const error = await failure(load(t, undefined));
  assert.ok(error instanceof GitApiError);
  assert.match(error.message, /\.zhinan\/git\.json não existe.*zhinan install git/);
});

test('git: JSON inválido não repete o conteúdo do arquivo', async (t) => {
  const error = await failure(load(t, `{"token": "${TOKEN}", `));
  assert.match(error.message, /não é um JSON válido/);
  assert.doesNotMatch(error.message, new RegExp(TOKEN));
  assert.match((await failure(load(t, '[]'))).message, /deve ser um objeto/);
});

for (const [label, patch, message] of [
  ['provider desconhecido', { provider: 'bitbucket' }, /provider deve ser "github" ou "gitlab"/],
  ['provider ausente', { provider: undefined }, /provider deve ser/],
  ['provider herdado do protótipo', { provider: 'toString' }, /provider deve ser/],
  ['url ausente', { url: undefined }, /ausente ou vazio: url/],
  ['token vazio', { token: '' }, /ausente ou vazio: token.*GITLAB_TOKEN/],
  ['url sem HTTPS', { url: 'http://gitlab.exemplo.invalid' }, /HTTPS/],
  ['url com senha', { url: `https://u:${TOKEN}@gitlab.exemplo.invalid` }, /usuário nem senha/],
  ['url com consulta', { url: `${HOST}?a=1` }, /só o endereço/],
  ['url inválida', { url: 'gitlab' }, /url inválida/],
  ['repository com travessia', { repository: 'a/../b' }, /repository deve ser/],
  ['repository sem grupo', { repository: 'projeto' }, /repository deve ser/],
]) {
  test(`git: ${label} é recusado sem mostrar o token`, async (t) => {
    const error = await failure(load(t, { ...gitlab, ...patch }));
    assert.match(error.message, message);
    assert.doesNotMatch(error.message, new RegExp(TOKEN));
  });
}

test('git: o modelo do kit, sem preencher, é recusado e nomeia o que falta', async (t) => {
  const root = project(t);
  copyFileSync(TEMPLATE, join(root, '.zhinan/git.json'));
  assert.match((await failure(loadConfig({ root, env: {}, remoteUrl }))).message, /valores do modelo \(provider\)/);
  writeFileSync(join(root, '.zhinan/git.json'), JSON.stringify({ provider: 'github', url: '<url>', token: '<token>' }));
  assert.match((await failure(loadConfig({ root, env: {}, remoteUrl }))).message, /valores do modelo \(url, token\)/);
});

test('git: a variável do provedor tem precedência, e a do outro é ignorada', async (t) => {
  assert.equal((await load(t, gitlab, { GITLAB_TOKEN: ' do-ambiente \n' })).token, 'do-ambiente');
  assert.equal((await load(t, gitlab, { GITLAB_TOKEN: '  ' })).token, TOKEN);
  assert.equal((await load(t, gitlab, { GITHUB_TOKEN: 'do-github' })).token, TOKEN);
  assert.equal((await load(t, github, { GITHUB_TOKEN: 'do-github' })).token, 'do-github');
  assert.equal((await load(t, { ...github, token: '<token>' }, { GITHUB_TOKEN: 'x' })).token, 'x');
});

// ---- URL da API e repositório ----------------------------------------------------------

for (const [provider, url, expected] of [
  ['github', 'https://github.com/', 'https://api.github.com'],
  ['github', 'https://api.github.com', 'https://api.github.com'],
  ['github', 'https://git.exemplo.invalid', 'https://git.exemplo.invalid/api/v3'],
  ['github', 'https://git.exemplo.invalid/api/v3/', 'https://git.exemplo.invalid/api/v3'],
  ['gitlab', 'https://gitlab.com', 'https://gitlab.com/api/v4'],
  ['gitlab', 'https://host.exemplo.invalid/gitlab/', 'https://host.exemplo.invalid/gitlab/api/v4'],
  ['gitlab', 'https://host.exemplo.invalid:8443', 'https://host.exemplo.invalid:8443/api/v4'],
]) {
  test(`git: API de ${provider} em ${url}`, () => {
    const api = apiBase(provider, parseInstanceUrl(url));
    assert.equal(`${api.origin}${api.path}`, expected);
  });
}

for (const [remote, provider, instancePath, expected] of [
  ['https://github.com/dono/projeto.git', 'github', '', 'dono/projeto'],
  ['git@github.com:dono/projeto.git', 'github', '', 'dono/projeto'],
  ['ssh://git@host.invalid:2222/grupo/sub/projeto.git', 'gitlab', '', 'grupo/sub/projeto'],
  ['git@host.invalid:grupo/sub/projeto.git', 'gitlab', '', 'grupo/sub/projeto'],
  ['https://usuario:senha@host.invalid/gitlab/grupo/projeto', 'gitlab', '/gitlab', 'grupo/projeto'],
  ['git@host.invalid:gitlab/projeto.git', 'gitlab', '/gitlab', 'gitlab/projeto'],
  ['https://github.com/dono/.github', 'github', '', 'dono/.github'],
  ['https://github.com/dono/sub/projeto', 'github', '', null],
  ['https://host.invalid/projeto', 'gitlab', '', null],
  ['git@host.invalid:../../etc', 'gitlab', '', null],
  ['/caminho/local/repo', 'gitlab', '', null],
  ['C:\\repos\\projeto', 'gitlab', '', null],
  ['file:///repos/grupo/projeto', 'gitlab', '', null],
  ['', 'gitlab', '', null],
  [null, 'gitlab', '', null],
]) {
  test(`git: repositório de ${JSON.stringify(remote)}`, () => {
    assert.equal(repositoryFromRemote(remote, { provider, instancePath }), expected);
  });
}

test('git: o campo repository tem precedência sobre o remote', async (t) => {
  assert.equal((await load(t, { ...gitlab, repository: 'a/b/c' })).repository, 'a/b/c');
});

test('git: sem remote utilizável o erro pede o campo repository', async (t) => {
  assert.match((await failure(load(t, gitlab, {}, async () => null))).message, /informe repository/);
});

test('git: o remote é lido do repositório do projeto', async (t) => {
  const root = tempDir(t);
  assert.equal(await originUrl(root), null);
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  execFileSync('git', ['remote', 'add', 'origin', 'git@host.invalid:grupo/projeto.git'], { cwd: root });
  assert.equal(await originUrl(root), 'git@host.invalid:grupo/projeto.git');
});

// ---- transporte ------------------------------------------------------------------------

const config = (provider = 'gitlab') => ({
  provider,
  api: provider === 'github' ? { origin: 'https://api.github.com', path: '' } : { origin: HOST, path: '/api/v4' },
  repository: 'grupo/projeto',
  token: TOKEN,
});

test('git: cada provedor usa o seu cabeçalho de autenticação', async () => {
  const forGitlab = fakeFetch(json([]));
  await apiRequest(config(), { path: 'x' }, forGitlab);
  assert.equal(forGitlab.calls[0].headers['PRIVATE-TOKEN'], TOKEN);
  assert.equal(forGitlab.calls[0].headers.Authorization, undefined);
  const forGithub = fakeFetch(json([]));
  await apiRequest(config('github'), { path: 'x' }, forGithub);
  assert.equal(forGithub.calls[0].headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(forGithub.calls[0].redirect, 'manual');
});

test('git: redirecionamento para outro host não recebe o token', async () => {
  const fake = fakeFetch(json({}, 302, { location: 'https://outro.invalid/x' }));
  await assert.rejects(apiRequest(config(), { path: 'x' }, fake), /outro host/);
  assert.equal(fake.calls.length, 1);
});

test('git: leitura segue redirecionamento no mesmo host; escrita não', async () => {
  const read = fakeFetch(json({}, 301, { location: '/api/v4/y' }), json([]));
  assert.deepEqual(await apiRequest(config(), { path: 'x' }, read), []);
  assert.equal(read.calls[1].url, `${HOST}/api/v4/y`);
  const write = fakeFetch(json({}, 307, { location: '/api/v4/y' }));
  await assert.rejects(apiRequest(config(), { method: 'POST', path: 'x', body: {} }, write), /redirecionou uma escrita/);
  assert.equal(write.calls.length, 1);
  await assert.rejects(apiRequest(config(), { path: 'x' }, fakeFetch(json({}, 302, { location: '/a' }))), /redirecionamentos demais/);
});

for (const [status, message] of [
  [401, /autenticação recusada \(401\): verifique o token/],
  [403, /permissões do token/],
  [404, /não encontrado/],
  [422, /sem --draft/],
  [503, /erro do servidor \(503\)/],
  [418, /respondeu 418/],
]) {
  test(`git: resposta ${status} não repete o corpo nem o token`, async () => {
    const error = await failure(apiRequest(config(), { path: 'x' }, fakeFetch(json({ message: `detalhe interno ${TOKEN}` }, status))));
    assert.match(error.message, message);
    assert.doesNotMatch(error.message, /detalhe interno|token-ficticio/);
  });
}

test('git: tempo limite', async () => {
  const hang = (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  // O temporizador do AbortSignal não segura o processo sozinho.
  const keep = setTimeout(() => {}, 1000);
  await assert.rejects(apiRequest(config(), { path: 'x' }, { fetchFn: hang, timeoutMs: 20 }), /não respondeu/);
  clearTimeout(keep);
});

test('git: certificado não reconhecido orienta NODE_EXTRA_CA_CERTS', async () => {
  const fetchFn = async () => {
    throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' } });
  };
  await assert.rejects(apiRequest(config(), { path: 'x' }, { fetchFn }), /NODE_EXTRA_CA_CERTS/);
});

test('git: resposta que não é JSON é erro claro', async () => {
  await assert.rejects(apiRequest(config(), { path: 'x' }, fakeFetch(new Response('<html>'))), /não é um JSON válido/);
});

// ---- find e create ---------------------------------------------------------------------

const branches = { head: 'feature/PROJ-1-x', base: 'main' };
const request = { ...branches, title: 'PROJ-1: resumo', body: 'descrição', draft: false };
const pull = { number: 7, html_url: 'https://github.com/grupo/projeto/pull/7', title: 'PROJ-1: resumo', draft: false };
const merge = { iid: 9, web_url: `${HOST}/grupo/projeto/-/merge_requests/9`, title: 'PROJ-1: resumo', draft: false };

test('github: create consulta e depois cria o Pull Request', async () => {
  const fake = fakeFetch(json([]), json(pull, 201));
  assert.deepEqual(await createRequest(config('github'), request, fake), { created: true, number: 7, url: pull.html_url, title: pull.title, draft: false });
  const query = new URL(fake.calls[0].url);
  assert.equal(query.pathname, '/repos/grupo/projeto/pulls');
  assert.deepEqual(Object.fromEntries(query.searchParams), { state: 'open', head: 'grupo:feature/PROJ-1-x', base: 'main', per_page: '1' });
  assert.equal(fake.calls[1].method, 'POST');
  assert.deepEqual(JSON.parse(fake.calls[1].body), { title: request.title, body: 'descrição', head: branches.head, base: 'main', draft: false });
});

test('gitlab: create consulta e depois cria o Merge Request, com o projeto codificado', async () => {
  const fake = fakeFetch(json([]), json(merge, 201));
  const nested = { ...config(), repository: 'grupo/sub/projeto' };
  assert.deepEqual(await createRequest(nested, request, fake), { created: true, number: 9, url: merge.web_url, title: merge.title, draft: false });
  assert.ok(fake.calls[0].url.startsWith(`${HOST}/api/v4/projects/grupo%2Fsub%2Fprojeto/merge_requests?`));
  assert.deepEqual(JSON.parse(fake.calls[1].body), { source_branch: branches.head, target_branch: 'main', title: request.title, description: 'descrição' });
});

test('rascunho: campo no GitHub, prefixo no título no GitLab', async () => {
  const onGithub = fakeFetch(json([]), json({ ...pull, draft: true }, 201));
  assert.equal((await createRequest(config('github'), { ...request, draft: true }, onGithub)).draft, true);
  assert.equal(JSON.parse(onGithub.calls[1].body).draft, true);
  const onGitlab = fakeFetch(json([]), json({ ...merge, draft: true }, 201));
  await createRequest(config(), { ...request, draft: true }, onGitlab);
  assert.equal(JSON.parse(onGitlab.calls[1].body).title, `Draft: ${request.title}`);
});

for (const [provider, existing] of [['github', pull], ['gitlab', merge]]) {
  test(`${provider}: já existindo, devolve sem criar outro`, async () => {
    const fake = fakeFetch(json([existing]));
    const result = await createRequest(config(provider), request, fake);
    assert.equal(result.created, false);
    assert.ok(result.url);
    assert.equal(fake.calls.length, 1);
    assert.equal((await findRequest(config(provider), branches, fakeFetch(json([existing])))).found, true);
  });
}

test('find sem resultado e resposta inesperada', async () => {
  assert.deepEqual(await findRequest(config(), branches, fakeFetch(json([]))), { found: false });
  await assert.rejects(findRequest(config(), branches, fakeFetch(json({}))), /resposta inesperada/);
});

// ---- entrada e linha de comando --------------------------------------------------------

test('texto: primeira linha é o título, o resto é a descrição', () => {
  assert.deepEqual(parseText('Título\r\n\r\n## Resumo\r\n- a\r\n'), { title: 'Título', body: '## Resumo\n- a' });
  assert.deepEqual(parseText('Só título'), { title: 'Só título', body: '' });
  assert.throws(() => parseText('\ncorpo'), /título/);
  assert.throws(() => parseText('x'.repeat(256)), /excede/);
});

test('branches inválidas são recusadas', () => {
  for (const name of [undefined, '', '-x', 'a b', 'a..b', 'a:b', '/a', 'a/', 'a.lock', 'a\n']) {
    assert.throws(() => assertBranch(name, '--head'), GitApiError, JSON.stringify(name));
  }
  assert.equal(assertBranch('feature/PROJ-1-ação', '--head'), 'feature/PROJ-1-ação');
});

async function run(t, argv, { input = 'Título\n\nDescrição\n', fake = fakeFetch(json([]), json(merge, 201)), file = gitlab } = {}) {
  const out = [];
  const err = [];
  const code = await main(argv, {
    root: project(t, file),
    env: {},
    remoteUrl,
    stdin: Readable.from([Buffer.from(input)]),
    stdout: { write: (text) => out.push(text) },
    stderr: { write: (text) => err.push(text) },
    fetchFn: fake.fetchFn,
  });
  return { code, stdout: out.join(''), stderr: err.join(''), calls: fake.calls };
}

test('linha de comando: create imprime JSON sem o token', async (t) => {
  const result = await run(t, ['create', '--head', 'feature/x', '--base', 'main', '--draft']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).created, true);
  assert.doesNotMatch(result.stdout + result.stderr, new RegExp(TOKEN));
});

for (const [label, argv, input] of [
  ['comando desconhecido', ['merge', '--head', 'a', '--base', 'b']],
  ['sem head', ['find', '--base', 'main']],
  ['sem base', ['create', '--head', 'a']],
  ['opção desconhecida', ['find', '--head', 'a', '--base', 'b', '--force']],
  ['draft no find', ['find', '--head', 'a', '--base', 'b', '--draft']],
  ['título vazio', ['create', '--head', 'a', '--base', 'b'], '\n'],
  ['texto grande demais', ['create', '--head', 'a', '--base', 'b'], 'x'.repeat(70 * 1024)],
]) {
  test(`linha de comando: ${label} falha antes de qualquer requisição`, async (t) => {
    const result = await run(t, argv, { input });
    assert.equal(result.code, 2, result.stderr);
    assert.equal(result.calls.length, 0);
  });
}

test('linha de comando: URL sem HTTPS falha antes de qualquer requisição', async (t) => {
  const result = await run(t, ['find', '--head', 'a', '--base', 'b'], { file: { ...gitlab, url: 'http://gitlab.exemplo.invalid' } });
  assert.equal(result.code, 1);
  assert.equal(result.calls.length, 0);
});

test('linha de comando: remote em outro host não muda o destino do token', async (t) => {
  const result = await run(t, ['find', '--head', 'a', '--base', 'b']);
  assert.equal(new URL(result.calls[0].url).origin, HOST);
});

test('executado como script, sem config, termina com erro em uma linha', (t) => {
  const root = tempDir(t);
  mkdirSync(join(root, '.claude/scripts'), { recursive: true });
  copyFileSync(SCRIPT, join(root, '.claude/scripts/zn-git.mjs'));
  const result = spawnSync(process.execPath, ['.claude/scripts/zn-git.mjs', 'find', '--head', 'a', '--base', 'b'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^erro: \.zhinan\/git\.json não existe.*\n$/);
});
