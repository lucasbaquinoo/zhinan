import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { PathError, SourceError } from '../src/domain/errors.js';
import { MAX_FILES, MAX_FILE_BYTES } from '../src/domain/limits.js';
import { createKitReader } from '../src/infra/kit-dir.js';
import { tempDir, writeFiles } from './support/fixtures.js';

function kit(t, files = { 'kit.json': '{}', 'docs/a.md': 'a\n', 'docs/sub/b.md': 'b\n' }) {
  const root = tempDir(t);
  writeFiles(root, files);
  return { root, reader: createKitReader(root) };
}

test('leitor: lê um arquivo e percorre os diretórios declarados', async (t) => {
  const { reader } = kit(t);
  assert.equal((await reader.readFile('kit.json')).toString(), '{}');
  const files = await reader.readTree(['docs', 'docs/a.md']);
  assert.deepEqual(files.map((file) => [file.path, file.content.toString()]), [['docs/a.md', 'a\n'], ['docs/sub/b.md', 'b\n']]);
});

test('leitor: arquivo ausente é null; caminho declarado ausente ou vazio é erro', async (t) => {
  const { root, reader } = kit(t);
  mkdirSync(join(root, 'vazio'));
  assert.equal(await reader.readFile('nada.md'), null);
  assert.equal(await reader.readFile('kit.json/x'), null);
  assert.equal(await reader.readFile('docs'), null);
  for (const path of ['nada', 'vazio']) {
    await assert.rejects(reader.readTree([path]), { name: 'SourceError', message: `caminho declarado não existe no kit: ${path}` });
  }
});

test('leitor: nada fora da raiz é lido', async (t) => {
  const { reader } = kit(t);
  for (const path of ['../fora', '/etc/hosts', 'docs/../../x']) {
    await assert.rejects(reader.readFile(path), PathError, path);
    await assert.rejects(reader.readTree([path]), PathError, path);
  }
});

for (const [label, link, target] of [
  ['arquivo', 'docs/link.md', 'a.md'],
  ['diretório', 'docs/atalho', 'sub'],
]) {
  test(`leitor: link simbólico de ${label} é recusado`, async (t) => {
    const { root, reader } = kit(t);
    symlinkSync(target, join(root, link));
    await assert.rejects(reader.readTree(['docs']), /link simbólico/);
    await assert.rejects(reader.readTree([link]), /link simbólico/);
  });
}

test('leitor: link no meio do caminho é recusado', async (t) => {
  const { root, reader } = kit(t);
  rmSync(join(root, 'docs/sub'), { recursive: true });
  symlinkSync(tempDir(t), join(root, 'docs/sub'));
  await assert.rejects(reader.readFile('docs/sub/b.md'), /link simbólico/);
});

test('leitor: limites de tamanho e de quantidade', async (t) => {
  const big = kit(t, { 'docs/grande.md': 'x'.repeat(MAX_FILE_BYTES + 1) });
  await assert.rejects(big.reader.readTree(['docs']), /acima do limite/);
  await assert.rejects(big.reader.readFile('docs/grande.md'), SourceError);
  const many = kit(t, Object.fromEntries(Array.from({ length: MAX_FILES + 1 }, (_, index) => [`docs/${index}.md`, 'x'])));
  await assert.rejects(many.reader.readTree(['docs']), /limite de \d+ arquivos/);
});
