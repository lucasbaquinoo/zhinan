import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseFiles, baseManifest, setup } from './support/ciclo.js';

const README = '.zhinan/docs/standards/README.md';
const MAPPED = [{ from: 'docs/standards', to: '.zhinan/docs/standards' }];

/** Kit cujos docs ficam em `docs/standards` e são instalados em `.zhinan/docs/standards`. */
const mapped = (overrides = {}) => {
  const manifest = baseManifest();
  manifest.scopes.docs.paths = MAPPED;
  const files = Object.fromEntries(
    Object.entries(baseFiles()).map(([path, content]) => [path.replace(/^\.zhinan\/docs\//, 'docs/'), content]),
  );
  return { ...files, 'kit.json': JSON.stringify({ ...manifest, ...overrides }) };
};

test('origem e destino distintos: instala no destino e o lock registra o destino', async (t) => {
  const kit = setup(t, mapped());
  await kit.install('docs');

  assert.equal(kit.read(README), '# Padrões v1\n');
  assert.equal(kit.read('docs/standards/README.md'), undefined);
  assert.deepEqual(Object.keys(kit.lock().scopes.docs.files).sort(), ['.zhinan/docs/standards/README.md', '.zhinan/docs/standards/codigo.md']);
});

test('origem e destino distintos: --plan lista o destino e nada é gravado', async (t) => {
  const kit = setup(t, mapped());
  const result = await kit.run(['install', 'docs', '--plan']);

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /\.zhinan\/docs\/standards\/README\.md/);
  assert.doesNotMatch(result.stderr, /[^/]docs\/standards\/README\.md/);
  assert.deepEqual(kit.snapshot(), {});
});

test('origem e destino distintos: update leva a versão nova ao destino', async (t) => {
  const kit = setup(t, mapped());
  await kit.install('docs');
  kit.repo.release({ 'docs/standards/README.md': '# Padrões v2\n', 'kit.json': mapped()['kit.json'].replace('1.0.0', '2.0.0') }, 'v2');

  const result = await kit.update(['docs', '--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read(README), '# Padrões v2\n');
  assert.equal(kit.read('docs/standards/README.md'), undefined);
});

test('origem e destino distintos: diff compara o destino com a versão instalada da origem', async (t) => {
  const kit = setup(t, mapped());
  await kit.install('docs');
  kit.repo.release({ 'docs/standards/README.md': '# Padrões v2\n' }, 'v2');
  kit.edit(README);

  const result = await kit.run(['diff', 'docs']);

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /versão instalada/);
  assert.match(result.stdout, /^-minha edição$/m);
  assert.doesNotMatch(result.stdout, /v2/);
});

test('origem inexistente no kit termina com erro e não grava nada', async (t) => {
  const manifest = baseManifest();
  manifest.scopes.docs.paths = [{ from: 'docs/nao-existe', to: '.zhinan/docs/standards' }];
  const kit = setup(t, { ...mapped(), 'kit.json': JSON.stringify(manifest) });

  const result = await kit.run(['install', 'docs', '--yes']);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /não existe no kit/);
  assert.deepEqual(kit.snapshot(), {});
});

test('origem e destino distintos: um arquivo único também é mapeado', async (t) => {
  const manifest = baseManifest();
  manifest.scopes.docs.paths = [{ from: 'docs/standards/README.md', to: '.zhinan/docs/leia-me.md' }];
  const kit = setup(t, { ...mapped(), 'kit.json': JSON.stringify(manifest) });
  await kit.install('docs');
  assert.equal(kit.read('.zhinan/docs/leia-me.md'), '# Padrões v1\n');
});
