import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symlinkSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { hashOf } from '../src/domain/hash.js';
import { baseFiles, setup } from './support/ciclo.js';
import { tempDir, snapshot as snapshotOf, writeFiles } from './support/fixtures.js';

const README = '.zhinan/docs/standards/README.md';
const CODE = '.zhinan/docs/standards/codigo.md';
const AGENT = '.claude/agents/zn-dev.md';
const TICKET = '.claude/commands/zn-ticket.md';
const BLOCK = '<!-- zhinan:begin -->';
const remove = (kit, ...args) => kit.run(['remove', ...args]);

test('remove: apaga os intactos com backup, mantém o editado e funciona sem a fonte', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.edit(CODE);
  rmSync(kit.repo.dir, { recursive: true });

  const result = await remove(kit, 'docs', '--yes');

  assert.equal(result.code, 0, result.stderr);
  const files = kit.snapshot();
  assert.equal(files[README], undefined);
  assert.equal(files[CODE], '# Código v1\nminha edição\n');
  assert.match(result.stderr, /permanecem no projeto[\s\S]*codigo\.md \(gerenciado editado\)/);
  assert.ok(Object.keys(files).some((path) => path.startsWith('.zhinan/backup/') && path.endsWith(README)));
  assert.deepEqual(kit.lock().scopes, {});
  assert.match((await kit.run(['status'])).stdout, /docs\s+-\s+não instalado/);
});

test('remove: diretórios vazios saem, mas nunca o destino permitido', async (t) => {
  const kit = setup(t, { ...baseFiles(), '.zhinan/docs/standards/sub/a.md': 'a\n' });
  await kit.install('docs');
  await remove(kit, 'docs', '--yes');
  const files = kit.snapshot();
  assert.equal(files['.zhinan/docs/standards/'], undefined);
  assert.equal(files['.zhinan/docs/'], '');
});

test('remove: arquivo preexistente ou mantido não é removido', async (t) => {
  const kit = setup(t);
  kit.write({ [README]: '# Padrões v1\n', [CODE]: 'do projeto\n' });
  await kit.run(['install', 'docs', '--yes', '--on-conflict=skip']);

  const result = await remove(kit, 'docs', '--yes');

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read(README), '# Padrões v1\n');
  assert.equal(kit.read(CODE), 'do projeto\n');
  assert.match(result.stderr, /0 item\(ns\) apagado/);
});

test('remove: o plano é exibido e recusar ou --plan não altera nada', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  const before = kit.snapshot();

  const planned = await remove(kit, 'docs', '--plan');
  assert.equal(planned.code, 0, planned.stderr);
  assert.match(planned.stderr, /remover com backup\s+\.zhinan\/docs\/standards\/README\.md/);
  assert.equal((await remove(kit, 'docs')).code, 1);
  const refused = await kit.run(['remove', 'docs'], { answers: ['n'] });
  assert.equal(refused.code, 1);
  assert.deepEqual(kit.snapshot(), before);
  assert.equal((await kit.run(['remove', 'docs'], { answers: ['s'] })).code, 0);
  assert.equal(kit.read(README), undefined);
});

test('remove: scope exigido lista dependentes e sugere --cascade; cascata remove todos', async (t) => {
  const kit = setup(t);
  await kit.install('commands');
  const before = kit.snapshot();

  const refused = await remove(kit, 'docs', '--yes');
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /docs é exigido por: .*agents.*--cascade/);
  assert.match(refused.stderr, /commands/);
  assert.deepEqual(kit.snapshot(), before);

  const result = await remove(kit, 'docs', '--cascade', '--yes');
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /remover: commands, agents, docs/);
  for (const path of [README, AGENT, TICKET]) assert.equal(kit.read(path), undefined);
});

test('remove claude-md: com o bloco intacto saem somente o bloco e os marcadores', async (t) => {
  const kit = setup(t);
  kit.write({ 'CLAUDE.md': '# meu\n' });
  await kit.install('docs', 'claude-md');
  writeFileSync(join(kit.project, 'CLAUDE.md'), `${kit.read('CLAUDE.md')}depois\n`);

  const result = await remove(kit, 'claude-md', '--yes');

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read('CLAUDE.md'), '# meu\n\ndepois\n');
  assert.equal(kit.read(README), '# Padrões v1\n');
  assert.equal(kit.lock().scopes['claude-md'], undefined);
});

test('remove claude-md: bloco editado permanece e é listado', async (t) => {
  const kit = setup(t);
  await kit.install('docs', 'claude-md');
  const edited = kit.read('CLAUDE.md').replace('## Padrões', '## Meus');
  writeFileSync(join(kit.project, 'CLAUDE.md'), edited);

  const result = await remove(kit, 'claude-md', '--yes');

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read('CLAUDE.md'), edited);
  assert.match(result.stderr, /CLAUDE\.md \(gerenciado editado\)/);
});

test('remove: o bloco intacto é recomposto sem o fragmento do scope removido', async (t) => {
  const kit = setup(t);
  await kit.install('commands', 'claude-md');

  const result = await remove(kit, 'commands', '--yes');

  assert.equal(result.code, 0, result.stderr);
  assert.match(kit.read('CLAUDE.md'), /## Padrões/);
  assert.doesNotMatch(kit.read('CLAUDE.md'), /Fluxo/);
  assert.match((await kit.run(['status'])).stdout, /claude-md\s+1\.0\.0\s+intacto/);
});

test('remove: bloco editado é preservado e a nova composição vai para incoming', async (t) => {
  const kit = setup(t);
  await kit.install('commands', 'claude-md');
  const edited = kit.read('CLAUDE.md').replace('## Fluxo', '## Meu fluxo');
  writeFileSync(join(kit.project, 'CLAUDE.md'), edited);

  const result = await remove(kit, 'commands', '--yes');

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read('CLAUDE.md'), edited);
  assert.equal(kit.read('.zhinan/incoming/CLAUDE.md'), `${BLOCK}\n## Padrões\n@.zhinan/docs/standards/README.md\n<!-- zhinan:end -->\n`);
});

test('remove: pendências em incoming do scope removido são apagadas', async (t) => {
  const kit = setup(t);
  kit.write({ [README]: 'do projeto\n' });
  await kit.run(['install', 'docs', '--yes', '--on-conflict=new']);
  assert.ok(kit.read(`.zhinan/incoming/${README}`));

  await remove(kit, 'docs', '--yes');

  assert.equal(kit.read('.zhinan/incoming/'), undefined);
});

test('remove: scope não instalado, sem scope ou com dois scopes é erro', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  assert.match((await remove(kit, 'agents', '--yes')).stderr, /não instalado/);
  assert.match((await remove(kit, '--yes')).stderr, /informe um scope/);
  assert.match((await remove(kit, 'docs', 'agents', '--yes')).stderr, /informe um scope/);
});

test('remove: falha no meio restaura os arquivos já apagados', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  const before = kit.snapshot();
  const result = await kit.run(['remove', 'docs', '--yes'], {
    beforeWrite: (path) => {
      if (path === '.zhinan/lock.json') throw new Error('disco cheio');
    },
  });
  assert.equal(result.code, 1);
  assert.deepEqual(kit.snapshot(), before);
});

test('lock adulterado não apaga nada fora dos destinos permitidos', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  const outside = tempDir(t);
  writeFiles(outside, { 'alvo.md': 'fora\n' });
  kit.write({ 'src/app.js': 'codigo\n', 'CLAUDE.md': 'meu\n' });
  const original = kit.lock();
  const forged = (path, content) => {
    const lock = structuredClone(original);
    lock.scopes.docs.files = { [path]: { hash: hashOf(Buffer.from(content)), origin: 'installed' } };
    kit.write({ '.zhinan/lock.json': JSON.stringify(lock) });
  };

  for (const [path, content] of [
    ['src/app.js', 'codigo\n'],
    ['CLAUDE.md', 'meu\n'],
    ['.zhinan/docs/../src/app.js', 'codigo\n'],
    [join(outside, 'alvo.md'), 'fora\n'],
    ['.git/config', 'x'],
    ['.zhinan/lock.json', 'x'],
  ]) {
    forged(path, content);
    const before = kit.snapshot();
    const result = await remove(kit, 'docs', '--yes');
    assert.equal(result.code, 1, path);
    assert.match(result.stderr, /lock\.json inválido/);
    assert.deepEqual(kit.snapshot(), before);
  }

  symlinkSync(outside, join(kit.project, '.zhinan/docs/fora'));
  forged('.zhinan/docs/fora/alvo.md', 'fora\n');
  const linked = await remove(kit, 'docs', '--yes');
  assert.equal(linked.code, 1);
  assert.match(linked.stderr, /link simbólico/);
  assert.deepEqual(snapshotOf(outside), { 'alvo.md': 'fora\n' });
});
