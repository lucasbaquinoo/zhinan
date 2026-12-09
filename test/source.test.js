import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SourceError } from '../src/domain/errors.js';
import { MAX_FILES, MAX_FILE_BYTES } from '../src/domain/limits.js';
import { parseRef, parseSource } from '../src/domain/source.js';
import { sanitizeText } from '../src/domain/text.js';
import { withKitSource } from '../src/infra/git-source.js';
import { baseFiles, createKitRepo, tempDir, writeFiles } from './support/fixtures.js';

for (const source of ['-x', '--upload-pack=touch x', 'ext::sh -c id', 'fd::3', 'git://host/r', 'http://host/r', 'file:///tmp/r', 'ssh://-oProxyCommand=id/r', '-oX@host:r', '']) {
  test(`fonte rejeitada: ${JSON.stringify(source)}`, () => {
    assert.throws(() => parseSource(source), SourceError);
  });
}

test('formatos de fonte aceitos', () => {
  for (const source of ['https://host/org/r.git', 'ssh://git@host:22/r.git', 'git@host:org/r.git']) {
    assert.equal(parseSource(source).kind, 'url');
  }
  for (const source of ['/tmp/r', './r', '../r', 'r', './dir:com-dois-pontos']) {
    assert.equal(parseSource(source).kind, 'path');
  }
});

test('refs inválidas são rejeitadas', () => {
  for (const ref of ['', '-x', 'refs/heads/main', 'a..b', 'v1:refs/heads/x', 'v*', 'a b']) {
    assert.throws(() => parseRef(ref), SourceError, ref);
  }
  assert.equal(parseRef('v1.2.0').refspec, 'refs/tags/v1.2.0');
  assert.equal(parseRef('a'.repeat(40)).kind, 'commit');
});

const readDocs = (kit) => kit.readTree(['.zhinan/docs/standards']);
const fetchFrom = (repo, ref, use = readDocs, options = {}) =>
  withKitSource({ source: repo.dir, ref, cwd: repo.dir, ...options }, use);

test('obtém o conteúdo da tag, leve ou anotada, e não o da versão seguinte', async (t) => {
  const repo = createKitRepo(t);
  repo.release({ '.zhinan/docs/standards/README.md': '# v2\n' }, 'v2', { annotated: true });
  const read = async (kit) => [kit.commit, (await kit.readFile('.zhinan/docs/standards/README.md')).toString()];
  assert.deepEqual(await fetchFrom(repo, 'v1', read), [repo.commit, '# Padrões v1\n']);
  assert.equal((await fetchFrom(repo, 'v2', read))[1], '# v2\n');
});

test('obtém pelo hash completo do commit', async (t) => {
  const repo = createKitRepo(t);
  repo.release({ '.zhinan/docs/standards/README.md': '# v2\n' }, 'v2');
  const files = await fetchFrom(repo, repo.commit);
  assert.equal(files.find((f) => f.path.endsWith('README.md')).content.toString(), '# Padrões v1\n');
});

test('branch não é aceita como ref e o temporário é removido', async (t) => {
  const repo = createKitRepo(t);
  const tmpRoot = tempDir(t);
  await assert.rejects(fetchFrom(repo, 'main', readDocs, { tmpRoot }), SourceError);
  await assert.rejects(fetchFrom(repo, 'v9', readDocs, { tmpRoot }), /tag v9/);
  await fetchFrom(repo, 'v1', readDocs, { tmpRoot });
  assert.deepEqual(readdirSync(tmpRoot), []);
});

test('fonte inexistente falha sem pedir entrada', async (t) => {
  const dir = tempDir(t);
  await assert.rejects(withKitSource({ source: join(dir, 'nada'), ref: 'v1', cwd: dir }, readDocs), SourceError);
});

test('git ausente é informado', async (t) => {
  const repo = createKitRepo(t);
  await assert.rejects(fetchFrom(repo, 'v1', readDocs, { gitBin: join(repo.dir, 'sem-git') }), /git não está instalado/);
});

test('timeout encerra o git travado', async (t) => {
  const repo = createKitRepo(t);
  const bin = join(tempDir(t), 'git-lento');
  writeFiles(join(bin, '..'), { 'git-lento': '#!/bin/sh\nexec sleep 30\n' });
  chmodSync(bin, 0o755);
  await assert.rejects(fetchFrom(repo, 'v1', readDocs, { gitBin: bin, timeoutMs: 200 }), /tempo limite/);
});

test('credencial da URL não aparece no erro', async (t) => {
  const dir = tempDir(t);
  const bin = join(dir, 'git-falho');
  writeFiles(dir, { 'git-falho': '#!/bin/sh\n[ "$1" = init ] && exit 0\necho "fatal: $*" >&2\nexit 128\n' });
  chmodSync(bin, 0o755);
  const options = { source: 'https://user:segredo-ficticio@example.invalid/r.git', ref: 'v1', cwd: dir, gitBin: bin };
  await assert.rejects(withKitSource(options, readDocs), (error) => {
    assert.doesNotMatch(error.message, /segredo-ficticio/);
    assert.match(error.message, /example\.invalid/);
    return true;
  });
});

test('link simbólico no scope é rejeitado', async (t) => {
  const repo = createKitRepo(t);
  repo.release({}, 'v2', { links: { '.zhinan/docs/standards/atalho.md': '/etc/hosts' } });
  await assert.rejects(fetchFrom(repo, 'v2'), /link simbólico/);
});

test('arquivo acima do limite é rejeitado', async (t) => {
  const repo = createKitRepo(t, { ...baseFiles(), '.zhinan/docs/standards/grande.md': 'x'.repeat(MAX_FILE_BYTES + 1) });
  await assert.rejects(fetchFrom(repo, 'v1'), /acima do limite/);
});

test('quantidade de arquivos acima do limite é rejeitada', async (t) => {
  const many = Object.fromEntries(Array.from({ length: MAX_FILES + 1 }, (_, i) => [`.zhinan/docs/standards/${i}.md`, 'x']));
  const repo = createKitRepo(t, { ...baseFiles(), ...many });
  await assert.rejects(fetchFrom(repo, 'v1'), /limite de 500 arquivos/);
});

test('caminho declarado ausente é erro e texto da fonte é sanitizado', async (t) => {
  const repo = createKitRepo(t);
  await assert.rejects(fetchFrom(repo, 'v1', (kit) => kit.readTree(['.zhinan/docs/nada'])), /não existe/);
  assert.equal(sanitizeText('\u001b]0;titulo\u0007ok'), 'ok');
});
