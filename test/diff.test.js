import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setup } from './support/ciclo.js';

const README = '.zhinan/docs/standards/README.md';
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

test('diff: o bloco do CLAUDE.md é comparado sem a fonte', async (t) => {
  const kit = setup(t);
  kit.write({ 'CLAUDE.md': '# meu\n' });
  await kit.install('docs', 'claude-md');
  const original = kit.read('CLAUDE.md');
  writeFileSync(join(kit.project, 'CLAUDE.md'), original.replace('## Padrões', '## Meus padrões'));
  rmSync(kit.repo.dir, { recursive: true });

  const offline = await diff(kit, 'claude-md');

  assert.equal(offline.code, 0, offline.stderr);
  assert.match(offline.stdout, /^-## Meus padrões$/m);
  assert.match(offline.stdout, /^\+## Padrões$/m);
  assert.doesNotMatch(offline.stdout, /# meu/);
});

test('diff: fonte indisponível quando necessária é erro', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.edit(README);
  rmSync(kit.repo.dir, { recursive: true });
  const result = await diff(kit);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /não foi possível obter/);
  assert.equal(result.stdout, '');
});

test('diff: fonte adulterada no lock é recusada sem executá-la', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.edit(README);
  for (const source of ['ext::sh -c "touch invadido"', '--upload-pack=touch', 'http://example.invalid/k.git']) {
    const lock = kit.lock();
    lock.scopes.docs.source = source;
    kit.write({ '.zhinan/lock.json': JSON.stringify(lock) });
    const before = kit.snapshot();

    const result = await diff(kit);

    assert.equal(result.code, 1, source);
    assert.match(result.stderr, /fonte não permitida/);
    assert.deepEqual(kit.snapshot(), before);
  }
});

test('diff: sequências de controle do projeto e do kit são removidas', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.edit(README, 'meu \u001b[2J\u001b]0;x\u0007\u202e fim\n');
  kit.releaseV2({ changes: { [README]: '# kit \u001b[31mvermelho\n' } });
  assert.equal((await kit.update(['--yes'])).code, 0);

  const result = await diff(kit);

  assert.equal(result.code, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /[\u001b\u0007\u202e]/);
  assert.match(result.stdout, /vermelho/);
});

test('diff: scope não instalado e mais de um scope são erros', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  assert.match((await diff(kit, 'agents')).stderr, /zhinan install agents/);
  assert.match((await diff(kit, 'docs', 'agents')).stderr, /no máximo um/);
});
