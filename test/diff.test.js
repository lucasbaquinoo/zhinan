import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setup } from './support/ciclo.js';

const README = 'docs/standards/README.md';
const diff = (kit, ...args) => kit.run(['diff', ...args]);

test('diff: sem diferenças informa e termina com zero, sem precisar da fonte', async (t) => {
  const kit = setup(t);
  await kit.install('agents', 'claude-md');
  rmSync(kit.repo.dir, { recursive: true });
  const result = await diff(kit);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /sem diferenças/);
  assert.equal(result.stdout, '');
});

test('diff: com versão pendente compara o arquivo com a de incoming, sem a fonte', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.edit(README);
  kit.releaseV2();
  await kit.update(['--yes']);
  rmSync(kit.repo.dir, { recursive: true });
  const before = kit.snapshot();

  const result = await diff(kit, 'docs');

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /README\.md \(comparado com versão em incoming\)/);
  assert.match(result.stdout, /^-# Padrões v1$/m);
  assert.match(result.stdout, /^\+# Padrões v2$/m);
  assert.deepEqual(kit.snapshot(), before);
});

test('diff: sem pendência compara com a versão instalada, mesmo com tag nova disponível', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.releaseV2();
  kit.edit(README);

  const result = await diff(kit);

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /versão instalada 1\.0\.0/);
  assert.match(result.stdout, /^-minha edição$/m);
  assert.doesNotMatch(result.stdout, /v2|codigo\.md/);
});

test('diff: arquivo apagado do projeto aparece como ausente', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  rmSync(join(kit.project, README));
  const result = await diff(kit);
  assert.match(result.stdout, /ausente no projeto/);
  assert.match(result.stdout, /^\+# Padrões v1$/m);
});

test('diff --ref: compara com a versão pedida, incluindo arquivos novos e retirados', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.releaseV2({ changes: { 'docs/standards/novo.md': 'novo\n' } });
  const before = kit.snapshot();

  const result = await diff(kit, 'docs', '--ref', 'v2');

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /^\+# Padrões v2$/m);
  assert.match(result.stdout, /codigo\.md \(comparado com versão v2 · retirado do kit nesta versão\)/);
  assert.match(result.stdout, /novo\.md \(comparado com versão v2 · ausente no projeto\)/);
  assert.deepEqual(kit.snapshot(), before);

  const same = await diff(kit, '--ref', 'v1');
  assert.match(same.stderr, /sem diferenças/);
});

test('diff: o bloco do CLAUDE.md é comparado sem a fonte e com --ref', async (t) => {
  const kit = setup(t);
  kit.write({ 'CLAUDE.md': '# meu\n' });
  await kit.install('docs', 'claude-md');
  const original = kit.read('CLAUDE.md');
  writeFileSync(join(kit.project, 'CLAUDE.md'), original.replace('## Padrões', '## Meus padrões'));
  kit.releaseV2({ changes: { 'claude/docs.md': '## Padrões novos\n' } });

  const byRef = await diff(kit, 'claude-md', '--ref', 'v2');
  assert.match(byRef.stdout, /^\+## Padrões novos$/m);
  assert.doesNotMatch(byRef.stdout, /# meu/);

  rmSync(kit.repo.dir, { recursive: true });
  const offline = await diff(kit, 'claude-md');
  assert.equal(offline.code, 0, offline.stderr);
  assert.match(offline.stdout, /^-## Meus padrões$/m);
  assert.match(offline.stdout, /^\+## Padrões$/m);
});

test('diff: fonte indisponível quando necessária é erro', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.edit(README);
  rmSync(kit.repo.dir, { recursive: true });
  for (const args of [[], ['--ref', 'v1']]) {
    const result = await diff(kit, ...args);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /não foi possível obter/);
    assert.equal(result.stdout, '');
  }
});

test('diff: sequências de controle do projeto e do kit são removidas', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.edit(README, 'meu \u001b[2J\u001b]0;x\u0007‮ fim\n');
  kit.releaseV2({ changes: { [README]: '# kit \u001b[31mvermelho\n' } });

  for (const args of [[], ['--ref', 'v2']]) {
    const result = await diff(kit, ...args);
    assert.equal(result.code, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /[\u001b\u0007‮]/);
    assert.match(result.stdout, /fim/);
  }
});

test('diff: scope não instalado e mais de um scope são erros', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  assert.match((await diff(kit, 'agents')).stderr, /zhinan install agents/);
  assert.match((await diff(kit, 'docs', 'agents')).stderr, /no máximo um/);
});
