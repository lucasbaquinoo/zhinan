import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { runTool } from '../src/infra/tools.js';
import { snapshot, tempDir, writeFiles, zhinan } from './support/fixtures.js';

const TOKEN = 'ghp_tokenFicticio1234567890';

const GIT = 'echo "git version 2.47.1"';
const OPENSPEC = 'echo "1.3.0"';
// Imprime um token fictício nos dois fluxos para provar que nada é repassado.
const gh = (authCode) => `if [ "$1" = "--version" ]; then echo "gh version 2.60.0 ${TOKEN}"; exit 0; fi
echo "Token: ${TOKEN}"; echo "Token: ${TOKEN}" >&2; exit ${authCode}`;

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

test('doctor: tudo presente mostra versões e autenticação', async (t) => {
  const result = await run(t, { git: GIT, gh: gh(0), openspec: OPENSPEC });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /ok\s+git\s+2\.47\.1/);
  assert.match(result.stdout, /ok\s+gh\s+2\.60\.0, autenticado/);
  assert.match(result.stdout, /ok\s+openspec\s+1\.3\.0/);
});

test('doctor: ferramenta opcional ausente gera aviso e código zero', async (t) => {
  const result = await run(t, { git: GIT });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /aviso\s+gh\s+não encontrado/);
  assert.match(result.stdout, /aviso\s+openspec\s+não encontrado/);
});

test('doctor: gh não autenticado gera aviso', async (t) => {
  const result = await run(t, { git: GIT, gh: gh(1), openspec: OPENSPEC });
  assert.equal(result.code, 0);
  assert.match(result.stdout, /aviso\s+gh\s+2\.60\.0, não autenticado/);
});

test('doctor: sem git aponta a falta e termina com erro', async (t) => {
  const result = await run(t, { gh: gh(0), openspec: OPENSPEC });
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
