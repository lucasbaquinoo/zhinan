import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isAllowed } from '../.claude/scripts/zn-bash-guard.mjs';

const GUARD = fileURLToPath(new URL('../.claude/scripts/zn-bash-guard.mjs', import.meta.url));
const SCRIPT = 'node .claude/scripts/zn-jira.mjs';
const call = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const run = (input) => spawnSync(process.execPath, [GUARD], { input, encoding: 'utf8' });

test('guard: libera somente as leituras do Jira', () => {
  assert.equal(isAllowed(call(`${SCRIPT} get PROJ-123`)), true);
  assert.equal(isAllowed(call(`${SCRIPT} transitions AB_2-1`)), true);
});

test('guard: bloqueia escrita, outros comandos e qualquer acréscimo', () => {
  const blocked = [
    `${SCRIPT} comment PROJ-1`,
    `${SCRIPT} transition PROJ-1 Done`,
    'cat .zhinan/jira.json',
    `${SCRIPT} get PROJ-1 && touch x`,
    `${SCRIPT} get PROJ-1; env`,
    `${SCRIPT} get PROJ-1 | sh`,
    `${SCRIPT} get PROJ-1 > x`,
    `${SCRIPT} get PROJ-1\nenv`,
    `${SCRIPT} get PROJ-1\n`,
    `${SCRIPT} get $(env)`,
    `JIRA_API_TOKEN=x ${SCRIPT} get PROJ-1`,
    'node /tmp/.claude/scripts/zn-jira.mjs get PROJ-1',
  ];
  for (const command of blocked) assert.equal(isAllowed(call(command)), false, command);
});

test('guard: como processo, sai com 0 quando libera e 2 quando bloqueia ou não entende', () => {
  assert.equal(run(JSON.stringify(call(`${SCRIPT} get PROJ-1`))).status, 0);
  for (const input of [JSON.stringify(call('env')), '{}', 'null', 'não é json', '']) assert.equal(run(input).status, 2, input);
});

test('guard: o zn-analista o chama e o scope agents o instala', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.match(read('.claude/agents/zn-analista.md'), /zn-bash-guard\.mjs" \|\| exit 2/);
  assert.ok(JSON.parse(read('kit.json')).scopes.agents.paths.includes('.claude/scripts/zn-bash-guard.mjs'));
});

test('guard e script do Jira: continuam valendo quando chamados por um link simbólico', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'zhinan-link-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  symlinkSync(fileURLToPath(new URL('../.claude/scripts', import.meta.url)), join(dir, 'scripts'));
  const via = (file, input) => spawnSync(process.execPath, [join(dir, 'scripts', file)], { input, encoding: 'utf8' });

  assert.equal(via('zn-bash-guard.mjs', JSON.stringify(call('rm -rf x'))).status, 2);
  assert.equal(via('zn-jira.mjs', '').status, 2); // sem argumentos: mostra o uso
});
