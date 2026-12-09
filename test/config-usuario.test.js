import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ACTIONS } from '../src/domain/plan.js';
import { warnPermissions } from '../src/app/user-config.js';
import { baseFiles, baseManifest, setup } from './support/ciclo.js';

const CONFIG = '.zhinan/jira.json';
const SCRIPT = '.claude/scripts/zn-jira.mjs';
// Dados fictícios (COD-026): nenhum valor real.
const TEMPLATE = JSON.stringify({ url: '<https://exemplo.invalid>', auth: 'basic', email: '<voce@exemplo.invalid>', token: '<token>' }, null, 2);
const FILLED = JSON.stringify({ url: 'https://exemplo.invalid', auth: 'basic', email: 'a@exemplo.invalid', token: 'preenchido-pelo-usuario' });

function kitWithJira({ template = TEMPLATE, version = '1.0.0' } = {}) {
  const manifest = baseManifest();
  manifest.version = version;
  manifest.scopes.jira = {
    description: 'Jira por API',
    paths: [SCRIPT],
    userConfig: { from: 'claude/jira.template.json', to: CONFIG },
  };
  return { ...baseFiles(), 'kit.json': JSON.stringify(manifest), [SCRIPT]: '// script v1\n', 'claude/jira.template.json': template };
}

const manifestV2 = () => JSON.parse(kitWithJira({ version: '2.0.0' })['kit.json']);
const releaseV2 = (kit, changes = {}) => kit.repo.release({ 'kit.json': JSON.stringify(manifestV2()), [SCRIPT]: '// script v2\n', ...changes }, 'v2');

test('config do usuário: criado com o modelo, modo 0600 e fora do lock', async (t) => {
  const kit = setup(t, kitWithJira());
  await kit.install('jira');

  assert.equal(kit.read(CONFIG), TEMPLATE);
  if (process.platform !== 'win32') assert.equal(statSync(join(kit.project, CONFIG)).mode & 0o777, 0o600);
  assert.deepEqual(Object.keys(kit.lock().scopes.jira.files), [SCRIPT]);
});

test('config do usuário: existente é mantido byte a byte, mesmo com --on-conflict=backup', async (t) => {
  const kit = setup(t, kitWithJira());
  kit.write({ [CONFIG]: FILLED });

  const result = await kit.run(['install', 'jira', '--yes', '--on-conflict=backup']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read(CONFIG), FILLED);
  assert.equal(Object.keys(kit.snapshot()).some((path) => path.startsWith('.zhinan/backup/') && path.endsWith('jira.json')), false);
  assert.equal(Object.keys(kit.snapshot()).some((path) => path.startsWith('.zhinan/incoming/')), false);
});

test('config do usuário: --plan não cria o arquivo', async (t) => {
  const kit = setup(t, kitWithJira());
  const result = await kit.run(['install', 'jira', '--plan']);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(kit.snapshot(), {});
});

test('config do usuário: modelo com valor real no kit falha sem gravar nada', async (t) => {
  const real = JSON.stringify({ url: 'https://exemplo.invalid', token: 'ATATT3xFfGF0abcdefghijkl' });
  const kit = setup(t, kitWithJira({ template: real }));

  const result = await kit.run(['install', 'jira', '--yes']);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /valor real em "token"/);
  assert.doesNotMatch(result.stderr, /ATATT3x/);
  assert.deepEqual(kit.snapshot(), {});
});

test('config do usuário: modelo que não é JSON falha sem gravar nada', async (t) => {
  const kit = setup(t, kitWithJira({ template: 'token=abc' }));
  const result = await kit.run(['install', 'jira', '--yes']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /não é JSON/);
  assert.deepEqual(kit.snapshot(), {});
});

test('config do usuário: modelo ausente no kit falha sem gravar nada', async (t) => {
  const files = kitWithJira();
  delete files['claude/jira.template.json'];
  const kit = setup(t, files);
  const result = await kit.run(['install', 'jira', '--yes']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /modelo de configuração não encontrado/);
  assert.deepEqual(kit.snapshot(), {});
});

test('config do usuário: campo secreto vazio no modelo é aceito', async (t) => {
  const kit = setup(t, kitWithJira({ template: JSON.stringify({ url: '<https://exemplo.invalid>', token: '' }) }));
  assert.equal((await kit.run(['install', 'jira', '--yes'])).code, 0);
});

test('config do usuário: update preserva o config preenchido e não deixa backup nem incoming dele', async (t) => {
  const kit = setup(t, kitWithJira());
  await kit.install('jira');
  kit.write({ [CONFIG]: FILLED });
  releaseV2(kit, { 'claude/jira.template.json': JSON.stringify({ url: '<https://novo.invalid>', token: '<token>' }) });

  const result = await kit.update(['jira', '--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read(SCRIPT), '// script v2\n');
  assert.equal(kit.read(CONFIG), FILLED);
  const paths = Object.keys(kit.snapshot());
  assert.equal(paths.some((path) => path.includes('jira.json') && path !== CONFIG), false);
});

test('config do usuário: remove jira apaga o script e mantém o config', async (t) => {
  const kit = setup(t, kitWithJira());
  await kit.install('jira');
  kit.write({ [CONFIG]: FILLED });

  const result = await kit.run(['remove', 'jira', '--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read(SCRIPT), undefined);
  assert.equal(kit.read(CONFIG), FILLED);
  assert.equal(kit.lock().scopes.jira, undefined);
});

test('config do usuário: apagado pelo usuário volta como novo no install e no update', async (t) => {
  const kit = setup(t, kitWithJira());
  await kit.install('jira');
  rmSync(join(kit.project, CONFIG));
  await kit.install('jira');
  assert.equal(kit.read(CONFIG), TEMPLATE);

  rmSync(join(kit.project, CONFIG));
  releaseV2(kit);
  assert.equal((await kit.update(['jira', '--yes'])).code, 0);
  assert.equal(kit.read(CONFIG), TEMPLATE);
});

test('config do usuário: editar o config não faz o scope parecer editado nem aparecer no diff', async (t) => {
  const kit = setup(t, kitWithJira());
  await kit.install('jira');
  kit.write({ [CONFIG]: FILLED });

  const status = await kit.run(['status']);
  assert.doesNotMatch(status.stdout + status.stderr, /editado/);
  const diff = await kit.run(['diff', 'jira']);
  assert.equal(diff.code, 0, diff.stderr);
  assert.doesNotMatch(diff.stdout, /jira\.json/);
});

test('config do usuário: o plano mostra o arquivo como novo ou preservado, sem gravar', async (t) => {
  const kit = setup(t, kitWithJira());
  const created = await kit.run(['install', 'jira', '--plan']);
  assert.match(created.stderr, /novo, não gerenciado\s+instalar\s+\.zhinan\/jira\.json/);

  kit.write({ [CONFIG]: FILLED });
  const kept = await kit.run(['install', 'jira', '--plan']);
  assert.match(kept.stderr, /preservado, não gerenciado\s+manter\s+\.zhinan\/jira\.json/);
});

test('config do usuário: a saída diz o que preencher e o --json traz o aviso', async (t) => {
  const kit = setup(t, kitWithJira());
  const first = await kit.run(['install', 'jira', '--yes', '--json']);
  const json = JSON.parse(first.stdout);
  assert.equal(json.notes.length, 1);
  assert.match(json.notes[0], /preencha \.zhinan\/jira\.json.*JIRA_API_TOKEN/);
  const file = json.files.find((item) => item.path === CONFIG);
  assert.deepEqual([file.state, file.action], ['novo, não gerenciado', 'instalar']);
  assert.doesNotMatch(first.stdout, /<token>/);

  const again = JSON.parse((await kit.run(['install', 'jira', '--yes', '--json'])).stdout);
  assert.deepEqual(again.notes, []);
});

test('config do usuário: a saída em texto traz o que preencher', async (t) => {
  const kit = setup(t, kitWithJira());
  const result = await kit.run(['install', 'jira', '--yes']);
  assert.match(result.stderr, /preencha \.zhinan\/jira\.json/);
});

test('config do usuário: sem permissões POSIX avisa que o acesso não foi restrito', () => {
  const warnings = [];
  const items = [{ path: CONFIG, action: ACTIONS.INSTALL }, { path: 'x', action: ACTIONS.KEEP }];
  warnPermissions(items, (message) => warnings.push(message), 'win32');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /\.zhinan\/jira\.json.*0600/);
  warnPermissions(items, (message) => warnings.push(message), 'linux');
  assert.equal(warnings.length, 1);
});
