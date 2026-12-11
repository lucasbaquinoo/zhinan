import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { runTool } from '../src/infra/tools.js';
import { snapshot, tempDir, writeFiles, zhinan } from './support/fixtures.js';

const TOKEN = 'token-ficticio-1234567890';

const GIT = 'echo "git version 2.47.1"';
// Imprime um token fictício nos dois fluxos para provar que só a versão é repassada.
const OPENSPEC = `echo "1.3.0 ${TOKEN}"; echo "${TOKEN}" >&2`;

/** Diretório com executáveis simulados, usado como único PATH. */
function tools(t, scripts) {
  const dir = tempDir(t, 'zhinan-bin-');
  for (const [name, body] of Object.entries(scripts)) {
    writeFiles(dir, { [name]: `#!/bin/sh\n${body}\n` });
    chmodSync(join(dir, name), 0o755);
  }
  return { PATH: dir };
}

async function run(t, scripts) {
  const cwd = tempDir(t);
  const result = await zhinan(cwd, ['doctor'], { env: tools(t, scripts) });
  assert.deepEqual(snapshot(cwd), {});
  assert.ok(!(result.stdout + result.stderr).includes(TOKEN), 'nenhum token na saída');
  return result;
}

test('doctor: tudo presente mostra as versões, sem checar o gh', async (t) => {
  const result = await run(t, { git: GIT, openspec: OPENSPEC });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /ok\s+git\s+2\.47\.1/);
  assert.match(result.stdout, /ok\s+openspec\s+1\.3\.0/);
  assert.doesNotMatch(result.stdout, /\bgh\b/);
});

test('doctor: ferramenta opcional ausente gera aviso e código zero', async (t) => {
  const result = await run(t, { git: GIT });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /aviso\s+openspec\s+não encontrado/);
});

test('doctor: sem git aponta a falta e termina com erro', async (t) => {
  const result = await run(t, { openspec: OPENSPEC });
  assert.equal(result.code, 1);
  assert.match(result.stdout, /erro\s+git\s+não encontrado/);
  assert.match(result.stderr, /git é obrigatório/);
});

test('doctor: ferramenta que falha em --version é sinalizada', async (t) => {
  const result = await run(t, { git: 'exit 3' });
  assert.equal(result.code, 1);
  assert.match(result.stdout, /erro\s+git\s+não respondeu/);
});

test('execução de ferramenta respeita o tempo limite', async (t) => {
  const env = tools(t, { lenta: 'exec /bin/sleep 10' });
  assert.deepEqual(await runTool('lenta', [], { env, timeoutMs: 200 }), { found: true, code: null, stdout: '' });
});
