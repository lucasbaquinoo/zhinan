import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, renameSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readBlock } from '../src/domain/claude-block.js';
import { hashOf } from '../src/domain/hash.js';
import { setup } from './support/ciclo.js';

const NEW = '.zhinan/docs/standards';
const OLD = 'docs/standards';
const FILES = ['README.md', 'codigo.md'];
const backups = (files) => Object.keys(files).filter((path) => path.startsWith('.zhinan/backup/') && !path.endsWith('/'));

/** Reproduz o estado deixado por uma versão anterior: docs em `docs/standards`, lock e bloco apontando para lá. */
function toLegacy(kit) {
  const { project } = kit;
  mkdirSync(join(project, OLD), { recursive: true });
  for (const name of FILES) renameSync(join(project, NEW, name), join(project, OLD, name));
  rmSync(join(project, '.zhinan/docs'), { recursive: true, force: true });

  const lock = kit.lock();
  const files = Object.fromEntries(FILES.map((name) => [`${OLD}/${name}`, lock.scopes.docs.files[`${NEW}/${name}`]]));
  lock.scopes.docs.files = files;
  lock.scopes.docs.fragment = lock.scopes.docs.fragment.replaceAll(NEW, OLD);

  const claudePath = join(project, 'CLAUDE.md');
  const claude = readFileSync(claudePath).toString().replaceAll(NEW, OLD);
  writeFileSync(claudePath, claude);
  lock.scopes['claude-md'].fragment = null;
  lock.scopes['claude-md'].files['CLAUDE.md'].hash = hashOf(readBlock(Buffer.from(claude)));
  writeFileSync(join(project, '.zhinan/lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
}

async function legacyProject(t) {
  const kit = setup(t);
  await kit.install('docs', 'claude-md');
  toLegacy(kit);
  return kit;
}

const release = (kit, changes = {}) => kit.releaseV2({ changes: { '.claude/agents/zn-dev.md': undefined, ...changes }, remove: [] });

test('migração: o lock de uma versão anterior, com docs em docs/, é aceito', async (t) => {
  const kit = await legacyProject(t);
  const status = await kit.run(['status']);
  assert.equal(status.code, 0, status.stderr);
  assert.match(status.stdout, /docs\s+1\.0\.0/);
});

test('migração: docs antigos intactos vão para o backup e os novos entram em .zhinan/docs', async (t) => {
  const kit = await legacyProject(t);
  release(kit);

  const plan = JSON.parse((await kit.update(['--plan', '--json'])).stdout);
  // Nada é gravado em docs/: o que há ali só é retirado.
  for (const file of plan.files.filter((item) => item.path.startsWith('docs/'))) {
    assert.ok(['remover com backup', 'deixar de gerenciar'].includes(file.action), `${file.path}: ${file.action}`);
  }

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  const files = kit.snapshot();
  assert.equal(files[`${NEW}/README.md`], '# Padrões v2\n');
  assert.equal(files[`${NEW}/codigo.md`], '# Código v1\n');
  assert.equal(files[`${OLD}/README.md`], undefined);
  assert.equal(files[`${OLD}/codigo.md`], undefined);
  assert.equal(files['docs/'], undefined, 'as pastas antigas vazias saem');
  assert.ok(backups(files).some((path) => path.endsWith(`${OLD}/README.md`)));
  assert.deepEqual(Object.keys(kit.lock().scopes.docs.files).sort(), [`${NEW}/README.md`, `${NEW}/codigo.md`]);
});

test('migração: docs antigos editados permanecem, são listados e deixam de ser gerenciados', async (t) => {
  const kit = await legacyProject(t);
  kit.edit(`${OLD}/codigo.md`);
  release(kit);

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read(`${OLD}/codigo.md`), '# Código v1\nminha edição\n');
  assert.match(result.stderr, /mantido no projeto, sem gerenciamento: docs\/standards\/codigo\.md/);
  assert.equal(kit.read(`${NEW}/codigo.md`), '# Código v1\n');
  assert.equal(kit.lock().scopes.docs.files[`${OLD}/codigo.md`], undefined);
  assert.equal(kit.read(`${OLD}/README.md`), undefined);
});

test('migração: outros arquivos em docs/ não são tocados', async (t) => {
  const kit = await legacyProject(t);
  kit.write({ 'docs/guia.md': 'do projeto\n' });
  release(kit);

  assert.equal((await kit.update(['--yes'])).code, 0);

  assert.equal(kit.read('docs/guia.md'), 'do projeto\n');
  assert.equal(kit.read(`${OLD}/README.md`), undefined);
});

test('migração: o bloco do CLAUDE.md intacto passa a apontar para .zhinan/docs', async (t) => {
  const kit = await legacyProject(t);
  assert.match(kit.read('CLAUDE.md'), /@docs\/standards\/README\.md/);
  release(kit, { 'claude/docs.md': '## Padrões\n@.zhinan/docs/standards/README.md\n' });

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.match(kit.read('CLAUDE.md'), /@\.zhinan\/docs\/standards\/README\.md/);
  assert.doesNotMatch(kit.read('CLAUDE.md'), /@docs\/standards/);
});

test('migração: o bloco editado é preservado e a nova composição vai para incoming', async (t) => {
  const kit = await legacyProject(t);
  const edited = kit.read('CLAUDE.md').replace('## Padrões', '## Meus padrões');
  kit.write({ 'CLAUDE.md': edited });
  release(kit, { 'claude/docs.md': '## Padrões\n@.zhinan/docs/standards/README.md\n' });

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read('CLAUDE.md'), edited);
  assert.match(kit.read('.zhinan/incoming/CLAUDE.md'), /@\.zhinan\/docs\/standards\/README\.md/);
});

test('migração: sem terminal e com --yes segue as mesmas regras sem perguntar', async (t) => {
  const kit = await legacyProject(t);
  release(kit);
  const result = await kit.update(['--yes']);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(result.questions, []);
});

test('migração: o diff de arquivo editado usa o kit da versão antiga, com docs em docs/', async (t) => {
  const kit = await legacyProject(t);
  // O kit de origem do commit instalado declara os docs em `docs/standards`.
  const old = JSON.parse(readFileSync(join(kit.repo.dir, 'kit.json')));
  old.scopes.docs.paths = [OLD];
  kit.repo.release(
    { 'kit.json': JSON.stringify(old), [`${OLD}/README.md`]: '# Padrões v1\n', [`${OLD}/codigo.md`]: '# Código v1\n' },
    'legado',
  );
  const lock = kit.lock();
  lock.scopes.docs.commit = kit.repo.git('rev-parse', 'HEAD');
  mkdirSync(dirname(join(kit.project, '.zhinan/lock.json')), { recursive: true });
  writeFileSync(join(kit.project, '.zhinan/lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
  kit.edit(`${OLD}/codigo.md`);

  const result = await kit.run(['diff', 'docs']);

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /^-minha edição$/m);
});
