import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadKit } from '../src/app/kit.js';
import { createKitReader } from '../src/infra/kit-dir.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

/** Caminhos que o npm publicaria. */
const packed = () => {
  const output = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8' });
  return JSON.parse(output)[0].files.map((file) => file.path);
};

test('o pacote contém o manifesto e tudo que ele declara, e nada mais de .claude/', { skip: process.platform === 'win32' }, async () => {
  const published = new Set(packed());
  const { scopes } = json('kit.json');
  const reader = createKitReader(ROOT);
  const entries = Object.values(scopes).flatMap((scope) => scope.paths ?? []);
  const declared = (await reader.readTree(entries.map((entry) => (typeof entry === 'string' ? entry : entry.from)))).map((file) => file.path);
  const extra = Object.values(scopes).flatMap((scope) => [scope.claude, scope.userConfig?.from].filter(Boolean));

  const missing = ['kit.json', ...declared, ...extra].filter((path) => !published.has(path));
  assert.deepEqual(missing, []);
  const leaked = [...published].filter((path) => path.startsWith('.claude/') && !declared.includes(path) && !/^\.claude\/(agents|commands|scripts)\//.test(path));
  assert.deepEqual(leaked, []);
});

test('o kit do próprio pacote é válido e tem a versão da CLI', async () => {
  const kit = await loadKit(ROOT, { withFiles: true, withCatalog: true });
  assert.equal(kit.version, json('package.json').version);
});
