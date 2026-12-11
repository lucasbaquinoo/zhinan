import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { setup } from './support/ciclo.js';
import { tempDir } from './support/fixtures.js';

const README = '.zhinan/docs/standards/README.md';
const copyOf = (record) => `.zhinan/base/${record.hash.slice('sha256-'.length)}`;
const copies = (kit) => Object.keys(kit.snapshot()).filter((path) => path.startsWith('.zhinan/base/') && !path.endsWith('/')).sort();
const referenced = (kit) =>
  [...new Set(Object.entries(kit.lock().scopes).flatMap(([name, scope]) => (name === 'claude-md' ? [] : Object.values(scope.files).map(copyOf))))].sort();
const shared = (content) => ({
  'kit.json': JSON.stringify({
    schema: 1,
    version: '1.0.0',
    scopes: { a: { description: 'a', paths: ['.zhinan/docs/x.md'] }, b: { description: 'b', paths: ['.zhinan/docs/x.md'] } },
  }),
  '.zhinan/docs/x.md': content,
});

test('instalação guarda o original de cada arquivo, menos o bloco', async (t) => {
  const kit = setup(t);
  await kit.install('agents', 'claude-md');
  assert.deepEqual(copies(kit), referenced(kit));
  assert.equal(kit.read(copyOf(kit.lock().scopes.docs.files[README])), '# Padrões v1\n');
});

test('arquivo do projeto mantido também ganha a cópia do original do kit', async (t) => {
  const kit = setup(t);
  kit.write({ [README]: 'meu\n' });
  assert.equal((await kit.run(['install', 'docs', '--yes', '--on-conflict=skip'])).code, 0);
  assert.equal(kit.read(copyOf(kit.lock().scopes.docs.files[README])), '# Padrões v1\n');
  assert.match((await kit.run(['diff'])).stdout, /^\+# Padrões v1$/m);
});

test('update troca as cópias e apaga as que ficaram sem uso', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  const old = copyOf(kit.lock().scopes.docs.files[README]);
  kit.releaseV2();

  assert.equal((await kit.update(['--yes'])).code, 0);

  assert.equal(kit.read(old), undefined);
  assert.deepEqual(copies(kit), referenced(kit));
});

test('falha na aplicação mantém o lock e as cópias anteriores', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  kit.releaseV2();
  const before = kit.snapshot();

  const result = await kit.update(['--yes'], {
    beforeWrite: (path) => {
      if (path === '.zhinan/lock.json') throw new Error('falha simulada');
    },
  });

  assert.equal(result.code, 1);
  assert.deepEqual(kit.snapshot(), before);
});

for (const argv of [['install', 'docs', '--yes'], ['remove', 'docs', '--yes']]) {
  test(`link no lugar de .zhinan/base impede o ${argv[0]}`, async (t) => {
    const kit = setup(t);
    if (argv[0] === 'remove') await kit.install('docs');
    const outside = tempDir(t);
    rmSync(join(kit.project, '.zhinan/base'), { recursive: true, force: true });
    mkdirSync(join(kit.project, '.zhinan'), { recursive: true });
    symlinkSync(outside, join(kit.project, '.zhinan/base'));
    const before = kit.snapshot();

    const result = await kit.run(argv);

    assert.equal(result.code, 1);
    assert.match(result.stderr, /link simbólico/);
    assert.deepEqual(kit.snapshot(), before);
  });
}

test('remove apaga as cópias do scope removido e a pasta vazia', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  assert.equal((await kit.run(['remove', 'agents', '--yes'])).code, 0);
  assert.deepEqual(copies(kit), referenced(kit));

  assert.equal((await kit.run(['remove', 'docs', '--yes'])).code, 0);
  assert.equal(kit.snapshot()['.zhinan/base/'], undefined);
});

test('cópia compartilhada permanece enquanto outro scope a registra', async (t) => {
  const kit = setup(t, shared('x\n'));
  await kit.install('a', 'b');
  assert.equal(copies(kit).length, 1);

  assert.equal((await kit.run(['remove', 'a', '--yes'])).code, 0);

  assert.deepEqual(copies(kit), referenced(kit));
});

test('a limpeza não apaga o que não é uma cópia', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.write({ '.zhinan/base/anotacao.txt': 'minha\n' });
  assert.equal((await kit.run(['remove', 'docs', '--yes'])).code, 0);
  assert.equal(kit.read('.zhinan/base/anotacao.txt'), 'minha\n');
});
