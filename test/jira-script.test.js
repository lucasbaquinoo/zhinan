import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import {
  JiraError,
  addComment,
  assertTicket,
  authorization,
  getIssue,
  jiraRequest,
  listTransitions,
  loadConfig,
  main,
  moveIssue,
  parseBaseUrl,
  summarizeIssue,
} from '../.claude/scripts/zn-jira.mjs';
import { tempDir } from './support/fixtures.js';

// Dados fictícios (COD-026): domínio .invalid nunca resolve e o token não vale em lugar algum.
const TOKEN = 'token-ficticio-0123456789';
const BASE = 'https://jira.exemplo.invalid';
const SCRIPT = fileURLToPath(new URL('../.claude/scripts/zn-jira.mjs', import.meta.url));
const TEMPLATE = fileURLToPath(new URL('../claude/jira.template.json', import.meta.url));

const basic = { url: BASE, auth: 'basic', email: 'dev@exemplo.invalid', token: TOKEN, project: 'PROJ' };
const bearer = { url: BASE, auth: 'bearer', token: TOKEN };

function project(t, config) {
  const root = tempDir(t, 'zhinan-jira-');
  mkdirSync(join(root, '.zhinan'), { recursive: true });
  if (config !== undefined) writeFileSync(join(root, '.zhinan/jira.json'), typeof config === 'string' ? config : JSON.stringify(config));
  return root;
}

const load = (t, config, env = {}) => loadConfig({ root: project(t, config), env });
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

const config = (overrides = {}) => ({ base: parseBaseUrl(BASE), auth: 'basic', email: 'dev@exemplo.invalid', token: TOKEN, ...overrides });

// ---- 6.1: config, token, URL e ticket -------------------------------------------------

test('jira: config completo no modo basic e no modo bearer', async (t) => {
  assert.deepEqual(await load(t, basic), { base: { origin: BASE, path: '' }, auth: 'basic', email: 'dev@exemplo.invalid', token: TOKEN });
  const cloud = await load(t, bearer);
  assert.deepEqual([cloud.auth, cloud.email], ['bearer', null]);
});

test('jira: config ausente indica o caminho esperado e o comando de instalação', async (t) => {
  const error = await failure(load(t, undefined, { JIRA_API_TOKEN: TOKEN }));
  assert.ok(error instanceof JiraError);
  assert.match(error.message, /\.zhinan\/jira\.json não existe.*zhinan install jira/);
});

test('jira: JIRA_API_TOKEN tem precedência sobre o token do arquivo', async (t) => {
  assert.equal((await load(t, basic, { JIRA_API_TOKEN: ' do-ambiente \n' })).token, 'do-ambiente');
  assert.equal((await load(t, basic, { JIRA_API_TOKEN: '   ' })).token, TOKEN);
  assert.equal((await load(t, basic, {})).token, TOKEN);
});

test('jira: sem token no arquivo nem no ambiente o erro cita as duas fontes', async (t) => {
  for (const config of [{ ...basic, token: '' }, { ...basic, token: undefined }]) {
    const error = await failure(load(t, config));
    assert.match(error.message, /token.*JIRA_API_TOKEN/);
  }
  assert.equal((await load(t, { ...basic, token: '' }, { JIRA_API_TOKEN: 'x' })).token, 'x');
});

for (const [label, patch, field] of [
  ['url ausente', { url: undefined }, 'url'],
  ['url vazia', { url: ' ' }, 'url'],
  ['email ausente no basic', { email: undefined }, 'email'],
  ['email vazio no basic', { email: '' }, 'email'],
]) {
  test(`jira: campo obrigatório (${label}) nomeia o campo e não mostra o token`, async (t) => {
    const error = await failure(load(t, { ...basic, ...patch }));
    assert.match(error.message, new RegExp(`obrigatório ausente ou vazio: ${field}`));
    assert.doesNotMatch(error.message, new RegExp(TOKEN));
  });
}

test('jira: no modo bearer o email não é exigido', async (t) => {
  assert.equal((await load(t, { ...bearer, email: undefined })).auth, 'bearer');
});

for (const auth of [undefined, 'oauth', 'Basic', 1]) {
  test(`jira: modo de autenticação desconhecido (${JSON.stringify(auth)}) é recusado`, async (t) => {
    const error = await failure(load(t, { ...basic, auth }));
    assert.match(error.message, /auth deve ser "basic".*"bearer"/);
  });
}

test('jira: JSON inválido não repete o conteúdo do arquivo', async (t) => {
  const error = await failure(load(t, `{"token": "${TOKEN}", `));
  assert.match(error.message, /não é um JSON válido/);
  assert.doesNotMatch(error.message, new RegExp(TOKEN));
  assert.match((await failure(load(t, '[]'))).message, /deve ser um objeto/);
  assert.match((await failure(load(t, 'null'))).message, /deve ser um objeto/);
});

test('jira: o modelo do kit, sem preencher, é recusado e nomeia o que falta', async (t) => {
  const root = project(t);
  copyFileSync(TEMPLATE, join(root, '.zhinan/jira.json'));
  const error = await failure(loadConfig({ root, env: {} }));
  assert.match(error.message, /valores do modelo \(url, email, token, project\)/);
});

test('jira: com o token no ambiente, o token do modelo não conta como não preenchido', async (t) => {
  const root = project(t);
  const template = JSON.parse(readFileSync(TEMPLATE, 'utf8'));
  writeFileSync(join(root, '.zhinan/jira.json'), JSON.stringify({ ...template, url: BASE, email: 'dev@exemplo.invalid', project: 'PROJ' }));
  assert.equal((await loadConfig({ root, env: { JIRA_API_TOKEN: TOKEN } })).token, TOKEN);
  const error = await failure(loadConfig({ root, env: {} }));
  assert.match(error.message, /\(token\)/);
});

test('jira: chave de projeto inválida ou do modelo é recusada', async (t) => {
  assert.match((await failure(load(t, { ...basic, project: 'proj 1' }))).message, /project deve ser a chave/);
  assert.match((await failure(load(t, { ...basic, project: '<CHAVE>' }))).message, /\(project\)/);
});

for (const [label, url, message] of [
  ['http', 'http://jira.exemplo.invalid', /HTTPS/],
  ['ftp', 'ftp://jira.exemplo.invalid', /HTTPS/],
  ['sem protocolo', 'jira.exemplo.invalid', /inválida/],
  ['com credenciais', 'https://usuario:senha@jira.exemplo.invalid', /usuário nem senha/],
  ['file', 'file:///etc/passwd', /HTTPS/],
]) {
  test(`jira: url ${label} é recusada antes de qualquer requisição`, async (t) => {
    const error = await failure(load(t, { ...basic, url }));
    assert.match(error.message, message);
    assert.doesNotMatch(error.message, /senha@/);
  });
}

test('jira: url com caminho de contexto (Server) é preservada, sem barra final', () => {
  assert.deepEqual(parseBaseUrl('https://exemplo.invalid/jira/'), { origin: 'https://exemplo.invalid', path: '/jira' });
});

for (const id of ['proj-1', 'PROJ', 'PROJ-', '1-2', 'PROJ-1/../x', 'PROJ-1?x=1', 'PROJ-1\n', '', undefined, 'PROJ-1 ']) {
  test(`jira: identificador inválido ${JSON.stringify(id)} é recusado`, () => {
    assert.throws(() => assertTicket(id), (error) => error instanceof JiraError && error.usage);
  });
}

test('jira: identificadores válidos', () => {
  for (const id of ['PROJ-1', 'AB_C2-123456', 'X1-9']) assert.equal(assertTicket(id), id);
});

// ---- 6.2: operações pela API ----------------------------------------------------------

test('jira: basic envia e-mail:token em Base64 e bearer envia o token', () => {
  assert.equal(authorization({ auth: 'basic', email: 'a@x.invalid', token: 't' }), `Basic ${Buffer.from('a@x.invalid:t').toString('base64')}`);
  assert.equal(authorization({ auth: 'bearer', token: 't' }), 'Bearer t');
});

test('jira: a requisição usa a REST v2, o modo configurado e não segue redirecionamento sozinha', async () => {
  const { fetchFn, calls } = fakeFetch(json({ key: 'PROJ-1', fields: {} }));
  await getIssue(config(), 'PROJ-1', { fetchFn });
  const [call] = calls;
  assert.match(call.url, /^https:\/\/jira\.exemplo\.invalid\/rest\/api\/2\/issue\/PROJ-1\?fields=/);
  assert.equal(call.method, 'GET');
  assert.equal(call.redirect, 'manual');
  assert.equal(call.headers.Authorization, authorization(config()));
  assert.equal(call.headers.Accept, 'application/json');
  assert.ok(call.signal instanceof AbortSignal);
});

test('jira: bearer usa o cabeçalho Bearer na chamada', async () => {
  const { fetchFn, calls } = fakeFetch(json({ transitions: [] }));
  await listTransitions(config({ auth: 'bearer', email: null }), 'PROJ-1', { fetchFn });
  assert.equal(calls[0].headers.Authorization, `Bearer ${TOKEN}`);
});

test('jira: o caminho de contexto do Server entra na URL', async () => {
  const { fetchFn, calls } = fakeFetch(json({ transitions: [] }));
  await listTransitions(config({ base: parseBaseUrl('https://exemplo.invalid/jira') }), 'PROJ-1', { fetchFn });
  assert.equal(calls[0].url, 'https://exemplo.invalid/jira/rest/api/2/issue/PROJ-1/transitions');
});

test('jira: get resume o ticket sem e-mails nem ids de conta', async () => {
  const issue = {
    key: 'PROJ-7',
    fields: {
      summary: 'Título',
      description: 'Descrição\n- [ ] critério',
      status: { name: 'Em andamento' },
      issuetype: { name: 'Story' },
      priority: { name: 'Alta' },
      labels: ['api'],
      assignee: { displayName: 'Pessoa A', emailAddress: 'a@exemplo.invalid', accountId: 'abc' },
      reporter: null,
      parent: { key: 'PROJ-1', fields: { summary: 'Épico' } },
      subtasks: [{ key: 'PROJ-8', fields: { summary: 'Sub', status: { name: 'A fazer' } } }],
      issuelinks: [
        { type: { outward: 'bloqueia', inward: 'é bloqueado por' }, outwardIssue: { key: 'PROJ-9', fields: { summary: 'Outro', status: { name: 'A fazer' } } } },
        { type: { outward: 'bloqueia', inward: 'é bloqueado por' }, inwardIssue: { key: 'PROJ-3', fields: { summary: 'Antes' } } },
      ],
      comment: { comments: [{ author: { displayName: 'Pessoa B', emailAddress: 'b@exemplo.invalid' }, created: '2026-01-01T10:00:00.000+0000', body: 'ok' }] },
    },
  };
  const { fetchFn } = fakeFetch(json(issue));
  const result = await getIssue(config(), 'PROJ-7', { fetchFn });

  assert.equal(result.key, 'PROJ-7');
  assert.equal(result.status, 'Em andamento');
  assert.deepEqual(result.assignee, { name: 'Pessoa A' });
  assert.equal(result.reporter, null);
  assert.deepEqual(result.parent, { key: 'PROJ-1', summary: 'Épico' });
  assert.deepEqual(result.subtasks, [{ key: 'PROJ-8', summary: 'Sub', status: 'A fazer' }]);
  assert.deepEqual(result.links.map((link) => [link.type, link.key]), [['bloqueia', 'PROJ-9'], ['é bloqueado por', 'PROJ-3']]);
  assert.deepEqual(result.comments, [{ author: 'Pessoa B', created: '2026-01-01T10:00:00.000+0000', body: 'ok' }]);
  assert.doesNotMatch(JSON.stringify(result), /exemplo\.invalid|accountId|abc/);
});

test('jira: get de um ticket sem campos opcionais devolve valores vazios', () => {
  const result = summarizeIssue({ key: 'PROJ-1' });
  assert.deepEqual([result.summary, result.labels, result.subtasks, result.links, result.comments, result.parent], [null, [], [], [], [], null]);
});

test('jira: comment envia o texto como corpo JSON', async () => {
  const { fetchFn, calls } = fakeFetch(json({ id: '10001', created: '2026-01-01' }, 201));
  const result = await addComment(config(), 'PROJ-1', 'PR aberto: https://exemplo.invalid/pr/1', { fetchFn });

  assert.deepEqual(result, { ok: true, id: '10001', created: '2026-01-01' });
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url, `${BASE}/rest/api/2/issue/PROJ-1/comment`);
  assert.equal(calls[0].headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].body), { body: 'PR aberto: https://exemplo.invalid/pr/1' });
});

test('jira: comentário vazio ou grande demais não gera requisição', async () => {
  const { fetchFn, calls } = fakeFetch(json({}));
  for (const text of ['', '  \n', undefined, 'x'.repeat(33 * 1024)]) {
    const error = await failure(addComment(config(), 'PROJ-1', text, { fetchFn }));
    assert.ok(error instanceof JiraError && error.usage);
  }
  assert.equal(calls.length, 0);
});

test('jira: transitions lista id, nome e destino', async () => {
  const { fetchFn } = fakeFetch(json({ transitions: [{ id: '31', name: 'Em revisão', to: { name: 'In Review' } }] }));
  assert.deepEqual(await listTransitions(config(), 'PROJ-1', { fetchFn }), [{ id: '31', name: 'Em revisão', to: 'In Review' }]);
});

const TRANSITIONS = { transitions: [{ id: '31', name: 'Em revisão', to: { name: 'In Review' } }, { id: '41', name: 'Concluir', to: { name: 'Done' } }] };

test('jira: transition move pelo nome, sem distinguir maiúsculas, ou pelo id', async () => {
  for (const wanted of ['em revisão', ' EM REVISÃO ', '31']) {
    const { fetchFn, calls } = fakeFetch(json(TRANSITIONS), new Response(null, { status: 204 }));
    const result = await moveIssue(config(), 'PROJ-1', wanted, { fetchFn });
    assert.deepEqual(result, { ok: true, key: 'PROJ-1', transition: 'Em revisão', to: 'In Review' });
    assert.equal(calls[1].method, 'POST');
    assert.equal(calls[1].url, `${BASE}/rest/api/2/issue/PROJ-1/transitions`);
    assert.deepEqual(JSON.parse(calls[1].body), { transition: { id: '31' } });
  }
});

test('jira: transição inexistente lista as disponíveis e não altera o ticket', async () => {
  const { fetchFn, calls } = fakeFetch(json(TRANSITIONS));
  const error = await failure(moveIssue(config(), 'PROJ-1', 'Cancelar', { fetchFn }));
  assert.match(error.message, /transição inexistente para PROJ-1; disponíveis: Em revisão, Concluir/);
  assert.deepEqual(calls.map((call) => call.method), ['GET']);
});

test('jira: transição sem nome é erro de uso', async () => {
  const { fetchFn, calls } = fakeFetch(json(TRANSITIONS));
  const error = await failure(moveIssue(config(), 'PROJ-1', ' ', { fetchFn }));
  assert.ok(error.usage);
  assert.equal(calls.length, 0);
});

test('jira: redirecionamento para outro host é recusado e a credencial não é reenviada', async () => {
  const { fetchFn, calls } = fakeFetch(new Response(null, { status: 302, headers: { location: 'https://outro-host.invalid/rest/api/2/issue/PROJ-1' } }));
  const error = await failure(getIssue(config(), 'PROJ-1', { fetchFn }));
  assert.match(error.message, /redirecionou para outro host.*credencial não foi enviada/);
  assert.equal(calls.length, 1);
});

test('jira: redirecionamento para HTTP no mesmo host é recusado', async () => {
  const { fetchFn, calls } = fakeFetch(new Response(null, { status: 301, headers: { location: 'http://jira.exemplo.invalid/x' } }));
  await failure(getIssue(config(), 'PROJ-1', { fetchFn }));
  assert.equal(calls.length, 1);
});

test('jira: redirecionamento de GET no mesmo host é seguido, com o limite de três', async () => {
  const hop = (to) => new Response(null, { status: 302, headers: { location: to } });
  const ok = fakeFetch(hop('/rest/api/2/issue/PROJ-1/novo'), json({ key: 'PROJ-1', fields: {} }));
  assert.equal((await getIssue(config(), 'PROJ-1', { fetchFn: ok.fetchFn })).key, 'PROJ-1');
  assert.equal(ok.calls[1].url, `${BASE}/rest/api/2/issue/PROJ-1/novo`);
  assert.equal(ok.calls[1].headers.Authorization, authorization(config()));

  const loop = fakeFetch(hop('/de-novo'));
  assert.match((await failure(getIssue(config(), 'PROJ-1', { fetchFn: loop.fetchFn }))).message, /redirecionamentos demais/);
  assert.equal(loop.calls.length, 4);
});

test('jira: redirecionamento de uma escrita não é seguido', async () => {
  const { fetchFn, calls } = fakeFetch(new Response(null, { status: 307, headers: { location: '/rest/api/2/issue/PROJ-1/comment' } }));
  const error = await failure(addComment(config(), 'PROJ-1', 'texto', { fetchFn }));
  assert.match(error.message, /redirecionou uma escrita/);
  assert.equal(calls.length, 1);
});

test('jira: redirecionamento sem destino válido é erro', async () => {
  for (const headers of [{}, { location: 'http://[' }]) {
    const { fetchFn } = fakeFetch(new Response(null, { status: 302, headers }));
    assert.match((await failure(getIssue(config(), 'PROJ-1', { fetchFn }))).message, /redirecionamento inválido/);
  }
});

for (const [status, message] of [
  [400, /recusada pelo Jira \(400\)/],
  [401, /autenticação recusada \(401\): verifique auth, email e token/],
  [403, /acesso negado \(403\)/],
  [404, /não encontrado \(404\)/],
  [429, /limite de requisições do Jira atingido \(429\)/],
  [500, /erro do servidor Jira \(500\)/],
  [503, /erro do servidor Jira \(503\)/],
  [418, /respondeu 418/],
]) {
  test(`jira: HTTP ${status} vira mensagem genérica, sem o corpo da resposta nem o token`, async () => {
    const leaky = new Response(JSON.stringify({ errorMessages: [`segredo-do-corpo ${TOKEN}`] }), { status });
    const { fetchFn } = fakeFetch(leaky);
    const error = await failure(getIssue(config(), 'PROJ-1', { fetchFn }));
    assert.ok(error instanceof JiraError);
    assert.match(error.message, message);
    assert.doesNotMatch(error.message, new RegExp(`segredo-do-corpo|${TOKEN}`));
  });
}

test('jira: tempo esgotado e falha de rede viram mensagens próprias', async () => {
  const hang = (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  const slow = await failure(getIssue(config(), 'PROJ-1', { fetchFn: hang, timeoutMs: 20 }));
  assert.match(slow.message, /o Jira não respondeu em \d+s/);

  const down = async () => {
    throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  };
  const error = await failure(getIssue(config(), 'PROJ-1', { fetchFn: down }));
  assert.match(error.message, /falha de rede.*ENOTFOUND/);
  assert.doesNotMatch(error.message, /TypeError|fetch failed/);
});

test('jira: resposta que não é JSON e 204 sem corpo', async () => {
  const text = fakeFetch(new Response('<html>', { status: 200 }));
  assert.match((await failure(getIssue(config(), 'PROJ-1', { fetchFn: text.fetchFn }))).message, /não é um JSON válido/);
  const empty = fakeFetch(new Response(null, { status: 204 }));
  assert.equal(await jiraRequest(config(), { path: 'issue/PROJ-1' }, { fetchFn: empty.fetchFn }), null);
});

// ---- main(): argumentos, stdin e códigos de saída -------------------------------------

async function run(t, argv, { config: content = basic, env = {}, stdin = Readable.from([]), fetchFn } = {}) {
  const out = [];
  const err = [];
  const code = await main(argv, {
    root: project(t, content),
    env,
    stdin: Object.assign(stdin, { isTTY: false }),
    stdout: { write: (text) => out.push(text) },
    stderr: { write: (text) => err.push(text) },
    fetchFn,
  });
  return { code, stdout: out.join(''), stderr: err.join('') };
}

test('jira: main imprime um único JSON no stdout', async (t) => {
  const { fetchFn } = fakeFetch(json({ key: 'PROJ-1', fields: { summary: 'x' } }));
  const result = await run(t, ['get', 'PROJ-1'], { fetchFn });
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).key, 'PROJ-1');
  assert.equal(result.stderr, '');
});

test('jira: main lê o comentário do stdin e valida os argumentos', async (t) => {
  const { fetchFn, calls } = fakeFetch(json({ id: '1' }, 201));
  const ok = await run(t, ['comment', 'PROJ-1'], { stdin: Readable.from([Buffer.from('linha 1\n'), Buffer.from('linha 2')]), fetchFn });
  assert.equal(ok.code, 0, ok.stderr);
  assert.equal(JSON.parse(calls[0].body).body, 'linha 1\nlinha 2');

  const before = calls.length;
  for (const argv of [[], ['get'], ['get', 'PROJ-1', 'extra'], ['apagar', 'PROJ-1'], ['get', 'proj-1'], ['transition', 'PROJ-1'], ['transition', 'PROJ-1', 'a', 'b'], ['comment', 'PROJ-1', 'texto']]) {
    const result = await run(t, argv, { fetchFn });
    assert.equal(result.code, 2, argv.join(' '));
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^erro: /);
  }
  assert.equal(calls.length, before, 'argumentos inválidos não geram requisições');
});

test('jira: comentário vazio no stdin termina com erro de uso', async (t) => {
  const { fetchFn, calls } = fakeFetch(json({}));
  const result = await run(t, ['comment', 'PROJ-1'], { stdin: Readable.from([]), fetchFn });
  assert.equal(result.code, 2);
  assert.equal(calls.length, 0);
});

test('jira: stdin interativo é recusado em vez de ficar esperando', async (t) => {
  const { fetchFn } = fakeFetch(json({}));
  const stdin = Object.assign(Readable.from([]), { isTTY: true });
  const out = [];
  const code = await main(['comment', 'PROJ-1'], { root: project(t, basic), env: {}, stdin, stdout: { write() {} }, stderr: { write: (text) => out.push(text) }, fetchFn });
  assert.equal(code, 2);
  assert.match(out.join(''), /stdin/);
});

test('jira: stdin acima do limite é recusado', async (t) => {
  const { fetchFn, calls } = fakeFetch(json({}));
  const result = await run(t, ['comment', 'PROJ-1'], { stdin: Readable.from([Buffer.alloc(40 * 1024, 97)]), fetchFn });
  assert.equal(result.code, 2);
  assert.match(result.stderr, /excede 32 KiB/);
  assert.equal(calls.length, 0);
});

test('jira: erro inesperado não vaza a mensagem original', async (t) => {
  const fetchFn = async () => {
    throw new RangeError(`quebrou com ${TOKEN}`);
  };
  const result = await run(t, ['get', 'PROJ-1'], { fetchFn });
  assert.equal(result.code, 1);
  assert.doesNotMatch(result.stderr, new RegExp(TOKEN));
  assert.match(result.stderr, /falha de rede|erro inesperado/);
});

// ---- 6.3: nenhum caminho de falha imprime o token --------------------------------------

/** Projeto com uma cópia do script e um `fetch` simulado carregado antes dele, em outro processo. */
function sandbox(t, { stub, config: content = basic }) {
  const root = project(t, content);
  mkdirSync(join(root, '.claude/scripts'), { recursive: true });
  copyFileSync(SCRIPT, join(root, '.claude/scripts/zn-jira.mjs'));
  writeFileSync(join(root, 'stub.mjs'), stub);
  return root;
}

const child = (root, args, { env = {}, input = '' } = {}) =>
  spawnSync(process.execPath, ['--import', join(root, 'stub.mjs'), join(root, '.claude/scripts/zn-jira.mjs'), ...args], {
    cwd: root,
    env: { PATH: process.env.PATH, ...env },
    input,
    encoding: 'utf8',
  });

const STUB_LEAKY = `
globalThis.fetch = async (url, init) => new Response(JSON.stringify({ errorMessages: [process.env.JIRA_API_TOKEN, init.headers.Authorization] }), { status: Number(process.env.STUB_STATUS) });
`;

for (const status of [400, 401, 403, 404, 429, 500]) {
  test(`jira: em um processo real, HTTP ${status} não imprime token nem cabeçalho `, (t) => {
    const root = sandbox(t, { stub: STUB_LEAKY });
    const env = { JIRA_API_TOKEN: TOKEN, STUB_STATUS: String(status) };
    const result = child(root, ['get', 'PROJ-1'], { env });

    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    const everything = result.stdout + result.stderr;
    assert.doesNotMatch(everything, new RegExp(TOKEN));
    assert.doesNotMatch(everything, new RegExp(Buffer.from(`dev@exemplo.invalid:${TOKEN}`).toString('base64')));
    assert.doesNotMatch(everything, /Basic |Bearer /);
  });
}

test('jira: em um processo real, o token do arquivo também não aparece em falhas', (t) => {
  for (const config of [basic, bearer]) {
    const root = sandbox(t, { stub: STUB_LEAKY, config });
    const result = child(root, ['transition', 'PROJ-1', 'Concluir'], { env: { STUB_STATUS: '401' } });
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(TOKEN));
  }
});

test('jira: em um processo real, config inválido e URL insegura não imprimem o token', (t) => {
  const cases = [
    `{"token": "${TOKEN}", `,
    { ...basic, url: `http://${TOKEN}.exemplo.invalid` },
    { ...basic, url: 'https://u:' + TOKEN + '@exemplo.invalid' },
    { ...basic, auth: TOKEN },
    { ...basic, email: '' },
  ];
  for (const config of cases) {
    const root = sandbox(t, { stub: STUB_LEAKY, config });
    const result = child(root, ['get', 'PROJ-1']);
    assert.equal(result.status, 1, JSON.stringify(config));
    assert.doesNotMatch(result.stdout + result.stderr, new RegExp(TOKEN));
  }
});

test('jira: em um processo real, a rede indisponível e o tempo esgotado não imprimem o token', (t) => {
  const down = `globalThis.fetch = async () => { throw Object.assign(new TypeError('fetch failed ' + process.env.JIRA_API_TOKEN), { cause: { code: 'ECONNREFUSED' } }); };`;
  const root = sandbox(t, { stub: down });
  const result = child(root, ['get', 'PROJ-1'], { env: { JIRA_API_TOKEN: TOKEN } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ECONNREFUSED/);
  assert.doesNotMatch(result.stdout + result.stderr, new RegExp(TOKEN));
});

test('jira: em um processo real, o sucesso imprime só o resumo, o comentário sai do stdin e a raiz é a do script', (t) => {
  const stub = `
globalThis.fetch = async (url, init) => {
  globalThis.process.stderr.write('');
  if (init.method === 'POST') return new Response(JSON.stringify({ id: '7', echo: init.body }), { status: 201 });
  return new Response(JSON.stringify({ key: 'PROJ-1', fields: { summary: 'Título' } }), { status: 200 });
};`;
  const root = sandbox(t, { stub });
  const read = child(root, ['get', 'PROJ-1']);
  assert.equal(read.status, 0, read.stderr);
  assert.equal(JSON.parse(read.stdout).summary, 'Título');
  assert.doesNotMatch(read.stdout + read.stderr, new RegExp(TOKEN));

  const write = child(root, ['comment', 'PROJ-1'], { input: 'olá\n' });
  assert.equal(write.status, 0, write.stderr);
  assert.deepEqual(JSON.parse(write.stdout), { ok: true, id: '7', created: null });
});

test('jira: em um processo real, sem arquivo de config indica o caminho esperado', (t) => {
  const root = sandbox(t, { stub: STUB_LEAKY });
  writeFileSync(join(root, '.zhinan/jira.json'), '');
  const result = child(root, ['get', 'PROJ-1'], { env: { JIRA_API_TOKEN: TOKEN } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /não é um JSON válido/);

  const empty = tempDir(t, 'zhinan-jira-');
  mkdirSync(join(empty, '.claude/scripts'), { recursive: true });
  copyFileSync(SCRIPT, join(empty, '.claude/scripts/zn-jira.mjs'));
  writeFileSync(join(empty, 'stub.mjs'), STUB_LEAKY);
  const missing = child(empty, ['get', 'PROJ-1'], { env: { JIRA_API_TOKEN: TOKEN } });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /\.zhinan\/jira\.json não existe/);
  assert.doesNotMatch(missing.stderr, new RegExp(TOKEN));
});

// ---- 6.4: modelo ---------------------------------------------------------------------

test('jira: o modelo do kit é recusado pelo script, mesmo com JIRA_API_TOKEN definido', async (t) => {
  const root = project(t);
  copyFileSync(TEMPLATE, join(root, '.zhinan/jira.json'));
  for (const env of [{}, { JIRA_API_TOKEN: TOKEN }]) {
    const error = await failure(loadConfig({ root, env }));
    assert.match(error.message, /valores do modelo/);
    assert.doesNotMatch(error.message, new RegExp(TOKEN));
  }
});
