import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, readFileSync } from 'node:fs';
import { delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SourceError } from '../src/domain/errors.js';
import { officialOrigin } from '../src/domain/origin.js';
import { parseRef, parseSource } from '../src/domain/source.js';
import { packageOrigin } from '../src/infra/package-origin.js';
import { tempDir, writeFiles } from './support/fixtures.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const BIN = fileURLToPath(new URL('../bin/zhinan.js', import.meta.url));

test('origem: remove o prefixo git+ e usa a tag da versão', () => {
  const origin = officialOrigin({ version: '9.8.7', repository: { url: 'git+https://example.invalid/kit.git' } });
  assert.deepEqual(origin, { source: 'https://example.invalid/kit.git', ref: 'v9.8.7' });
  assert.equal(officialOrigin({ version: '1.0.0', repository: { url: 'https://example.invalid/k.git' } }).source, 'https://example.invalid/k.git');
});

test('origem: repository ou version ausentes são erro', () => {
  const repository = { url: 'https://example.invalid/kit.git' };
  for (const incomplete of [undefined, {}, { version: '1.0.0' }, { repository }, { version: '', repository }, { version: '1.0.0', repository: {} }]) {
    assert.throws(() => officialOrigin(incomplete), SourceError);
  }
});

test('origem do pacote publicado é válida', () => {
  const origin = packageOrigin();
  assert.equal(origin.ref, `v${pkg.version}`);
  assert.equal(parseSource(origin.source).kind, 'url');
  assert.equal(parseRef(origin.ref).kind, 'tag');
});

// Um git falso mantém o teste sem rede e revela de onde o binário tentaria obter o kit.
test('binário publicado busca a tag da versão no repositório oficial', { skip: process.platform === 'win32' }, (t) => {
  const dir = tempDir(t);
  writeFiles(dir, { git: '#!/bin/sh\n[ "$1" = init ] && exit 0\n[ "$1" = config ] && exit 1\necho "fatal: falso" >&2\nexit 128\n' });
  chmodSync(`${dir}/git`, 0o755);
  const env = { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, ZHINAN_TEST_SOURCE: '/desvio' };
  const result = spawnSync(process.execPath, [BIN, 'list'], { cwd: dir, encoding: 'utf8', env });
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes(`a tag v${pkg.version} de ${packageOrigin().source}`), result.stderr);
});
