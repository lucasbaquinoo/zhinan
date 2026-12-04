import { test } from 'node:test';
import assert from 'node:assert/strict';
import { composeScopes, removeBlock, writeBlock } from '../src/domain/claude-block.js';
import { findDependents, installedTargets, planRemoval, resolveScopes } from '../src/domain/dependencies.js';
import { DependencyError, UsageError } from '../src/domain/errors.js';
import { hashOf } from '../src/domain/hash.js';
import { ACTIONS, ORIGINS, STATES, changesProject, classifyRemoval, findRetired } from '../src/domain/plan.js';

const graph = new Map(
  Object.entries({
    docs: { requires: [] },
    agents: { requires: ['docs'] },
    commands: { requires: ['agents'] },
    'claude-md': { requires: [] },
  }),
);
const lock = { scopes: { docs: { files: { 'docs/a.md': {}, 'docs/b.md': {} } }, agents: { files: { 'docs/b.md': {} } } } };
const record = (origin, content = 'kit') => ({ origin, hash: hashOf(content) });

test('planejador: só o instalado e intacto é removido', () => {
  const cases = [
    [null, ORIGINS.INSTALLED, STATES.MISSING, ACTIONS.RELEASE],
    ['kit', ORIGINS.INSTALLED, STATES.MANAGED_INTACT, ACTIONS.REMOVE],
    ['meu', ORIGINS.INSTALLED, STATES.MANAGED_EDITED, ACTIONS.RELEASE],
    ['kit', ORIGINS.PREEXISTING, STATES.PROJECT, ACTIONS.RELEASE],
    ['kit', ORIGINS.KEPT, STATES.PROJECT, ACTIONS.RELEASE],
  ];
  for (const [local, origin, state, action] of cases) {
    const localHash = local === null ? null : hashOf(local);
    assert.deepEqual(classifyRemoval({ localHash, record: record(origin) }), { state, action });
  }
  assert.equal(changesProject(ACTIONS.REMOVE), true);
  assert.equal(changesProject(ACTIONS.RELEASE), false);
});

test('planejador: retirados são os registrados que o kit não tem mais, sem repetição', () => {
  const retired = findRetired(lock, ['docs', 'agents', 'inexistente'], new Set(['docs/a.md']));
  assert.deepEqual(retired.map(({ scope, path }) => [scope, path]), [['docs', 'docs/b.md']]);
});

test('atualização: alvos são os pedidos ou todos os instalados, com erro que sugere install', () => {
  assert.deepEqual(installedTargets(lock, []), ['docs', 'agents']);
  assert.deepEqual(installedTargets(lock, ['agents']), ['agents']);
  assert.throws(() => installedTargets(lock, ['commands']), (error) => error instanceof UsageError && /zhinan install commands/.test(error.message));
  assert.throws(() => installedTargets(lock, ['constructor']), UsageError);
});

test('atualização: a resolução inclui dependência nova ainda não instalada', () => {
  assert.deepEqual(resolveScopes(graph, ['commands']), ['docs', 'agents', 'commands']);
});

test('remoção: dependentes diretos e transitivos', () => {
  assert.deepEqual(findDependents(graph, 'docs').sort(), ['agents', 'commands']);
  assert.deepEqual(findDependents(graph, 'commands'), []);
});

test('remoção: scope exigido é recusado listando dependentes; cascata remove dependentes primeiro', () => {
  assert.throws(() => planRemoval(graph, 'docs', false), (error) => error instanceof DependencyError && /agents, commands.*--cascade/.test(error.message));
  assert.deepEqual(planRemoval(graph, 'docs', true), ['commands', 'agents', 'docs']);
  assert.deepEqual(planRemoval(graph, 'commands', false), ['commands']);
});

test('bloco: composição segue as dependências e a remoção preserva os demais bytes', () => {
  const entries = new Map([
    ['commands', { requires: ['docs'], fragment: 'C' }],
    ['docs', { requires: [], fragment: 'D' }],
  ]);
  assert.equal(composeScopes(entries, ['commands']), 'D\n\nC');

  const original = Buffer.from('﻿antes\r\n\xff\r\n', 'utf8');
  const withBlock = Buffer.concat([writeBlock(original, 'X'), Buffer.from('depois\r\n')]);
  assert.deepEqual(removeBlock(withBlock), Buffer.concat([original, Buffer.from('\r\ndepois\r\n')]));
  assert.deepEqual(removeBlock(original), original);
  assert.equal(removeBlock(writeBlock(null, 'X')).length, 0);
});
