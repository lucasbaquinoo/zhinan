import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DestinationError } from '../src/domain/errors.js';
import { hashOf } from '../src/domain/hash.js';
import { applyChanges } from '../src/infra/apply.js';
import { gitState, inspectPath, readOptional } from '../src/infra/destination.js';
import { initGit, snapshot, tempDir, writeFiles } from './support/fixtures.js';

const NOW = new Date('2030-01-02T03:04:05.000Z');
const lock = Buffer.from('{}\n');
const write = (path, content, extra = {}) => ({ path, content: Buffer.from(content), ...extra });

for (const [label, link, path] of [
  ['arquivo', 'docs/a.md', 'docs/a.md'],
  ['diretório intermediário', 'docs', 'docs/a.md'],
  ['.zhinan', '.zhinan', '.zhinan/lock.json'],
  ['CLAUDE.md', 'CLAUDE.md', 'CLAUDE.md'],
]) {
  test(`link simbólico no destino é recusado: ${label}`, async (t) => {
    const dir = tempDir(t);
    const outside = tempDir(t);
    if (link.includes('/')) writeFiles(dir, { 'docs/outro.md': 'x' });
    symlinkSync(outside, join(dir, link));
    await assert.rejects(inspectPath(dir, path), /link simbólico/);
    await assert.rejects(applyChanges(dir, { writes: [write(path, 'x')], lock }), DestinationError);
    assert.deepEqual(snapshot(outside), {});
  });
}

test('estado do git: sem repositório, limpo e sujo', async (t) => {
  const dir = tempDir(t);
  assert.equal(await gitState(dir), 'none');
  initGit(dir);
  assert.equal(await gitState(dir), 'clean');
  writeFiles(dir, { 'novo.txt': 'x' });
  assert.equal(await gitState(dir), 'dirty');
});

test('aplica com backup, incoming, .gitignore e lock, preservando permissões', async (t) => {
  const dir = tempDir(t);
  writeFiles(dir, { 'docs/a.md': 'antigo' });
  chmodSync(join(dir, 'docs/a.md'), 0o600);
  const writes = [
    write('docs/a.md', 'novo', { backup: true, expected: hashOf('antigo') }),
    write('docs/b.md', 'criado', { backup: true, expected: null }),
    write('.zhinan/incoming/docs/c.md', 'kit'),
  ];
  const { backupDir } = await applyChanges(dir, { writes, lock }, { now: NOW });
  assert.equal(backupDir, '.zhinan/backup/2030-01-02T03-04-05-000Z');
  assert.equal((await readOptional(dir, `${backupDir}/docs/a.md`)).toString(), 'antigo');
  assert.equal(statSync(join(dir, 'docs/a.md')).mode & 0o777, 0o600);
  const files = snapshot(dir);
  assert.equal(files['docs/a.md'], 'novo');
  assert.equal(files['.zhinan/incoming/docs/c.md'], 'kit');
  assert.equal(files['.zhinan/.gitignore'], 'backup/\nbase/\nincoming/\ntmp-*/\n');
  assert.equal(files['.zhinan/lock.json'], '{}\n');
  assert.ok(!Object.keys(files).some((path) => path.startsWith('.zhinan/tmp-')));
});

test('segundo backup no mesmo instante não sobrescreve o primeiro', async (t) => {
  const dir = tempDir(t);
  writeFiles(dir, { 'docs/a.md': '1' });
  const first = await applyChanges(dir, { writes: [write('docs/a.md', '2', { backup: true })], lock }, { now: NOW });
  const second = await applyChanges(dir, { writes: [write('docs/a.md', '3', { backup: true })], lock }, { now: NOW });
  assert.notEqual(first.backupDir, second.backupDir);
  assert.equal((await readOptional(dir, `${first.backupDir}/docs/a.md`)).toString(), '1');
});

test('nada a mudar: nada é gravado', async (t) => {
  const dir = tempDir(t);
  writeFiles(dir, { '.zhinan/lock.json': '{}\n' });
  const before = snapshot(dir);
  await applyChanges(dir, { writes: [], lock });
  assert.deepEqual(snapshot(dir), before);
});

for (const failAt of ['docs/novo/b.md', '.zhinan/lock.json']) {
  test(`falha em ${failAt} restaura o estado anterior`, async (t) => {
    const dir = tempDir(t);
    writeFiles(dir, { 'docs/a.md': 'antigo', '.zhinan/lock.json': 'lock anterior', '.zhinan/.gitignore': 'meu\n' });
    const before = snapshot(dir);
    const writes = [write('docs/a.md', 'novo', { backup: true }), write('docs/novo/b.md', 'criado')];
    const beforeWrite = (path) => {
      if (path === failAt) throw Object.assign(new Error('disco cheio'), { code: 'ENOSPC' });
    };
    await assert.rejects(applyChanges(dir, { writes, lock }, { beforeWrite }), /ENOSPC.*restaurado/);
    assert.deepEqual(snapshot(dir), before);
  });
}

test('arquivo alterado depois do plano aborta sem escrever', async (t) => {
  const dir = tempDir(t);
  writeFiles(dir, { 'docs/a.md': 'v1' });
  const writes = [write('docs/a.md', 'kit', { expected: hashOf('v1'), backup: true })];
  writeFileSync(join(dir, 'docs/a.md'), 'editado agora');
  const before = snapshot(dir);
  await assert.rejects(applyChanges(dir, { writes, lock }), /mudou depois do plano/);
  assert.deepEqual(snapshot(dir), before);
});
