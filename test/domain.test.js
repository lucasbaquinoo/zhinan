import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BEGIN_MARKER, END_MARKER, composeFragments, readBlock, writeBlock } from '../src/domain/claude-block.js';
import { resolveScopes } from '../src/domain/dependencies.js';
import { ClaudeBlockError, LockError, ManifestError, PathError, UsageError } from '../src/domain/errors.js';
import { hashOf } from '../src/domain/hash.js';
import { emptyLock, parseLock, serializeLock } from '../src/domain/lock.js';
import { parseManifest } from '../src/domain/manifest.js';
import { assertAllowedFile, assertNoCaseCollisions, assertUserConfigDestination } from '../src/domain/paths.js';
import { ACTIONS, ORIGINS, STATES, classify, conflictPolicy, decideForeign } from '../src/domain/plan.js';
import { redactCredentials, sanitizeText } from '../src/domain/text.js';
import { baseManifest } from './support/fixtures.js';

const withScope = (name, patch) => {
  const manifest = baseManifest();
  manifest.scopes[name] = { ...manifest.scopes[name], ...patch };
  return JSON.stringify(manifest);
};

test('manifesto válido é aceito', () => {
  const manifest = parseManifest(JSON.stringify(baseManifest()));
  assert.equal(manifest.version, '1.0.0');
  assert.deepEqual([...manifest.scopes.keys()], ['docs', 'agents', 'commands', 'claude-md']);
});

test('o kit.json deste repositório é válido', async () => {
  const { readFileSync } = await import('node:fs');
  parseManifest(readFileSync(new URL('../kit.json', import.meta.url), 'utf8'));
});

for (const [label, content] of [
  ['JSON malformado', '{'],
  ['schema desconhecido', JSON.stringify({ ...baseManifest(), schema: 2 })],
  ['version ausente', JSON.stringify({ ...baseManifest(), version: undefined })],
  ['version fora do semver', JSON.stringify({ ...baseManifest(), version: 'v1' })],
  ['onConflict backup', withScope('docs', { onConflict: 'backup' })],
  ['onConflict new', withScope('docs', { onConflict: 'new' })],
  ['type desconhecido', withScope('docs', { type: 'script' })],
  ['claude-block fora do claude-md', withScope('docs', { type: 'claude-block' })],
  ['campo desconhecido', withScope('docs', { run: 'rm -rf /' })],
  ['requires inexistente', withScope('docs', { requires: ['nada'] })],
  ['nome reservado', JSON.stringify({ ...baseManifest(), scopes: { constructor: { description: 'x', paths: ['docs'] } } })],
  ['nome claude', JSON.stringify({ ...baseManifest(), scopes: { claude: { description: 'x', paths: ['docs'] } } })],
  ['dependência circular', withScope('docs', { requires: ['commands'] })],
  ['travessia em paths', withScope('docs', { paths: ['docs/../..'] })],
  ['caminho absoluto em paths', withScope('docs', { paths: ['/etc/passwd'] })],
  ['travessia no fragmento', withScope('docs', { claude: '../segredo' })],
]) {
  test(`manifesto rejeitado: ${label}`, () => {
    assert.throws(() => parseManifest(content), ManifestError);
  });
}

test('paths aceita origem e destino distintos e normaliza as entradas', () => {
  const { scopes } = parseManifest(withScope('docs', { paths: [{ from: 'docs/standards', to: '.zhinan/docs/standards' }] }));
  const docs = scopes.get('docs');
  assert.deepEqual(docs.entries, [{ from: 'docs/standards', to: '.zhinan/docs/standards' }]);
  assert.deepEqual(docs.paths, ['.zhinan/docs/standards']);
  assert.deepEqual(scopes.get('agents').entries, [{ from: '.claude/agents', to: '.claude/agents' }]);
});

test('userConfig válido é lido e o destino é fixo', () => {
  const userConfig = { from: 'claude/jira.template.json', to: '.zhinan/jira.json' };
  const manifest = parseManifest(withScope('agents', { userConfig }));
  assert.deepEqual(manifest.scopes.get('agents').userConfig, userConfig);
  assert.equal(manifest.scopes.get('docs').userConfig, null);
});

test('destinos de versões anteriores no manifesto só valem com legacy', () => {
  const content = withScope('docs', { paths: ['docs/standards'] });
  assert.throws(() => parseManifest(content), ManifestError);
  assert.deepEqual(parseManifest(content, { legacy: true }).scopes.get('docs').paths, ['docs/standards']);
});

for (const [label, patch] of [
  ['entrada sem to', { paths: [{ from: 'docs/standards' }] }],
  ['entrada com campo extra', { paths: [{ from: 'docs/standards', to: '.zhinan/docs/standards', modo: '0777' }] }],
  ['entrada com tipo errado', { paths: [{ from: 1, to: '.zhinan/docs/standards' }] }],
  ['destino fora da lista', { paths: [{ from: 'docs/standards', to: 'src/app' }] }],
  ['destino em docs/', { paths: [{ from: 'docs/standards', to: 'docs/standards' }] }],
  ['destino no estado da CLI', { paths: [{ from: 'docs/standards', to: '.zhinan/backup' }] }],
  ['destino com travessia', { paths: [{ from: 'docs/standards', to: '.zhinan/docs/../../x' }] }],
  ['origem com travessia', { paths: [{ from: '../fora', to: '.zhinan/docs/x' }] }],
  ['origem absoluta', { paths: [{ from: '/etc', to: '.zhinan/docs/x' }] }],
  ['userConfig em outro destino', { userConfig: { from: 'a.json', to: '.zhinan/outro.json' } }],
  ['userConfig fora de .zhinan', { userConfig: { from: 'a.json', to: 'jira.json' } }],
  ['userConfig com campo extra', { userConfig: { from: 'a.json', to: '.zhinan/jira.json', modo: 1 } }],
  ['userConfig sem from', { userConfig: { to: '.zhinan/jira.json' } }],
  ['userConfig com origem insegura', { userConfig: { from: '../a.json', to: '.zhinan/jira.json' } }],
  ['userConfig que não é objeto', { userConfig: '.zhinan/jira.json' }],
]) {
  test(`manifesto rejeitado: ${label}`, () => {
    assert.throws(() => parseManifest(withScope('docs', patch)), ManifestError);
  });
}

test('claude-md não aceita userConfig', () => {
  const content = withScope('claude-md', { userConfig: { from: 'a.json', to: '.zhinan/jira.json' } });
  assert.throws(() => parseManifest(content), ManifestError);
});

for (const path of [
  '../fora.md',
  '/tmp/x.md',
  '.zhinan/docs/../.claude/settings.json',
  '.claude/settings.json',
  '.claude/settings.local.json',
  '.git/hooks/pre-commit',
  '.zhinan/docs/.git/config',
  '.zhinan/docs/.GIT/config',
  '.zhinan/docs/claude.md',
  '.zhinan/lock.json',
  '.zhinan/backup/2026/x.md',
  '.zhinan/incoming/x.md',
  '.zhinan/jira.json',
  '.zhinan/tmp-1/x.md',
  '.ZHINAN/docs/x.md',
  '.Zhinan/docs/standards/README.md',
  'CLAUDE.md',
  '.github/workflows/ci.yml',
  '.zhinan/docs',
  '.zhinan/docs\\x.md',
  '.zhinan/docs/\u001b[31m.md',
  // `docs/` era o destino de versões anteriores do kit.
  'docs/standards/README.md',
  'docs/x.md',
  'docs',
]) {
  test(`destino rejeitado: ${JSON.stringify(path)}`, () => {
    assert.throws(() => assertAllowedFile(path), PathError);
  });
}

test('destinos permitidos são aceitos', () => {
  for (const path of [
    '.zhinan/docs/standards/README.md',
    '.claude/agents/zn-dev.md',
    '.claude/commands/zn-ticket.md',
    '.claude/scripts/zn-jira.mjs',
  ]) {
    assert.equal(assertAllowedFile(path), path);
  }
});

test('destinos de versões anteriores só valem com legacy, e continuam sujeitos às proibições', () => {
  assert.equal(assertAllowedFile('docs/standards/README.md', { legacy: true }), 'docs/standards/README.md');
  for (const path of ['docs', 'docs/CLAUDE.md', 'docs/.git/config', 'docs/../src/app.js', '.zhinan/lock.json', 'src/app.js']) {
    assert.throws(() => assertAllowedFile(path, { legacy: true }), PathError, path);
  }
});

test('o destino da configuração do usuário é um só', () => {
  assert.equal(assertUserConfigDestination('.zhinan/jira.json'), '.zhinan/jira.json');
  for (const path of ['.zhinan/outro.json', '.zhinan/docs/jira.json', 'jira.json', '../.zhinan/jira.json', '.ZHINAN/jira.json']) {
    assert.throws(() => assertUserConfigDestination(path), PathError, path);
  }
});

test('colisão por maiúsculas é rejeitada', () => {
  assert.throws(() => assertNoCaseCollisions(['docs/A.md', 'docs/a.md']), PathError);
});

test('dependências transitivas vêm primeiro e sem repetição', () => {
  const { scopes } = parseManifest(JSON.stringify(baseManifest()));
  assert.deepEqual(resolveScopes(scopes, ['commands', 'docs', 'commands']), ['docs', 'agents', 'commands']);
});

test('scope inexistente lista os disponíveis', () => {
  const { scopes } = parseManifest(JSON.stringify(baseManifest()));
  assert.throws(() => resolveScopes(scopes, ['nada']), (error) => {
    assert.ok(error instanceof UsageError);
    assert.match(error.message, /Disponíveis: docs, agents/);
    return true;
  });
});

test('ciclo é detectado', () => {
  const graph = new Map([['a', { requires: ['b'] }], ['b', { requires: ['a'] }]]);
  assert.throws(() => resolveScopes(graph, ['a']), ManifestError);
});

const kit = hashOf('kit');
const old = hashOf('antigo');
const mine = hashOf('meu');
const installed = (hash) => ({ hash, origin: ORIGINS.INSTALLED });

for (const [label, input, expected] of [
  ['novo', { localHash: null }, [STATES.NEW, ACTIONS.INSTALL, ORIGINS.INSTALLED]],
  ['apagado depois de instalado', { localHash: null, record: installed(old) }, [STATES.NEW, ACTIONS.INSTALL, ORIGINS.INSTALLED]],
  ['idêntico preexistente', { localHash: kit }, [STATES.IDENTICAL, ACTIONS.KEEP, ORIGINS.PREEXISTING]],
  ['idêntico instalado', { localHash: kit, record: installed(kit) }, [STATES.IDENTICAL, ACTIONS.KEEP, ORIGINS.INSTALLED]],
  ['gerenciado intacto', { localHash: old, record: installed(old) }, [STATES.MANAGED_INTACT, ACTIONS.UPDATE, ORIGINS.INSTALLED]],
  ['editado com versão nova', { localHash: mine, record: installed(old) }, [STATES.MANAGED_EDITED, ACTIONS.INCOMING, ORIGINS.INSTALLED]],
  ['editado sem versão nova', { localHash: mine, record: installed(kit) }, [STATES.MANAGED_EDITED, ACTIONS.KEEP, ORIGINS.INSTALLED]],
  ['editado com flag backup', { localHash: mine, record: installed(old), flag: 'backup' }, [STATES.MANAGED_EDITED, ACTIONS.REPLACE, ORIGINS.INSTALLED]],
  ['editado com flag skip', { localHash: mine, record: installed(old), flag: 'skip' }, [STATES.MANAGED_EDITED, ACTIONS.INCOMING, ORIGINS.INSTALLED]],
  ['estranho', { localHash: mine }, [STATES.FOREIGN, ACTIONS.ASK, ORIGINS.KEPT]],
  ['preexistente que o kit mudou', { localHash: old, record: { hash: old, origin: ORIGINS.PREEXISTING } }, [STATES.FOREIGN, ACTIONS.ASK, ORIGINS.KEPT]],
]) {
  test(`estado: ${label}`, () => {
    const result = classify({ kitHash: kit, ...input });
    assert.deepEqual([result.state, result.action, result.origin], expected);
  });
}

test('precedência da política: flag, scope, ask', () => {
  assert.equal(conflictPolicy('backup', 'skip'), 'backup');
  assert.equal(conflictPolicy(undefined, 'skip'), 'skip');
  assert.equal(conflictPolicy(undefined, undefined), 'ask');
  assert.equal(classify({ localHash: mine, kitHash: kit, flag: 'new', scopePolicy: 'skip' }).action, ACTIONS.INCOMING);
  assert.equal(classify({ localHash: mine, kitHash: kit, scopePolicy: 'skip' }).action, ACTIONS.KEEP);
});

test('decisões sobre estranho', () => {
  assert.equal(decideForeign({}, 'skip').origin, ORIGINS.KEPT);
  assert.equal(decideForeign({}, 'new').action, ACTIONS.INCOMING);
  assert.equal(decideForeign({}, 'backup').origin, ORIGINS.INSTALLED);
});

test('bloco: arquivo inexistente é criado', () => {
  assert.equal(writeBlock(null, 'a').toString(), `${BEGIN_MARKER}\na\n${END_MARKER}\n`);
  assert.equal(readBlock(null), null);
});

test('bloco: é acrescentado ao final sem alterar o restante', () => {
  for (const original of ['# meu\n', '# meu', '# meu\r\nlinha\r\n', '']) {
    const bytes = Buffer.from(original);
    const result = writeBlock(bytes, 'um\ndois');
    assert.ok(result.subarray(0, bytes.length).equals(bytes), JSON.stringify(original));
    assert.equal(readBlock(result), 'um\ndois');
  }
});

test('bloco: recomposição preserva byte a byte o que está fora', () => {
  const before = Buffer.concat([Buffer.from('﻿antes é\r\n'), Buffer.from([0xff, 0xfe]), Buffer.from('\r\n')]);
  const after = Buffer.from('\r\ndepois\r\n\r\n');
  const original = Buffer.concat([before, Buffer.from(`${BEGIN_MARKER}\r\nvelho\r\n${END_MARKER}`), after]);
  const result = writeBlock(original, 'novo ç');
  assert.ok(result.equals(Buffer.concat([before, Buffer.from(`${BEGIN_MARKER}\r\nnovo ç\r\n${END_MARKER}`), after])));
});

test('bloco: edição é percebida', () => {
  const written = writeBlock(null, 'original');
  const edited = Buffer.from(written.toString().replace('original', 'editado'));
  assert.notEqual(hashOf(readBlock(edited)), hashOf('original'));
});

for (const [label, content] of [
  ['sem fim', `${BEGIN_MARKER}\n`],
  ['sem início', `${END_MARKER}\n`],
  ['duplicado', `${BEGIN_MARKER}\n${END_MARKER}\n${BEGIN_MARKER}\n${END_MARKER}\n`],
  ['invertido', `${END_MARKER}\n${BEGIN_MARKER}\n`],
]) {
  test(`bloco: marcadores inconsistentes (${label})`, () => {
    assert.throws(() => readBlock(Buffer.from(content)), ClaudeBlockError);
  });
}

test('bloco: marcador citado no meio de uma linha é ignorado', () => {
  assert.equal(readBlock(Buffer.from(`use \`${BEGIN_MARKER}\` assim\n`)), null);
});

test('fragmentos são compostos na ordem recebida, ignorando vazios', () => {
  assert.equal(composeFragments(['a\n', null, 'b\r\n']), 'a\n\nb');
  assert.equal(composeFragments([null]), '');
});

const lockWith = (path, scope = 'docs') => ({
  ...emptyLock(),
  scopes: {
    [scope]: {
      source: 's', ref: 'v1', commit: 'a'.repeat(40), version: '1.0.0', requires: [], fragment: null,
      files: { [path]: installed(kit) },
    },
  },
});

test('lock: gravação e leitura', () => {
  const lock = lockWith('.zhinan/docs/a.md');
  assert.deepEqual(parseLock(serializeLock(lock)), lock);
  assert.ok(parseLock(serializeLock(lockWith('CLAUDE.md', 'claude-md'))));
});

test('lock de versão anterior, com docs em docs/, é aceito para retirada', () => {
  const lock = lockWith('docs/standards/README.md');
  assert.deepEqual(parseLock(serializeLock(lock)), lock);
});

for (const [label, content] of [
  ['corrompido', '{"schema":'],
  ['schema desconhecido', '{"schema":9}'],
  ['travessia', serializeLock(lockWith('docs/../../x'))],
  ['destino sensível', serializeLock(lockWith('.git/config'))],
  ['CLAUDE.md fora do claude-md', serializeLock(lockWith('CLAUDE.md'))],
  ['hash malformado', serializeLock(lockWith('.zhinan/docs/a.md')).replace(kit, 'x')],
  ['estado da CLI', serializeLock(lockWith('.zhinan/backup/a.md'))],
  ['configuração do usuário', serializeLock(lockWith('.zhinan/jira.json'))],
  ['legado com proibido', serializeLock(lockWith('docs/CLAUDE.md'))],
]) {
  test(`lock rejeitado: ${label}`, () => {
    assert.throws(() => parseLock(content), LockError);
  });
}

test('credenciais são removidas e controles saem do texto', () => {
  assert.equal(redactCredentials('https://user:senha@host/r.git'), 'https://host/r.git');
  assert.equal(redactCredentials('https://token@host/r.git'), 'https://host/r.git');
  assert.equal(redactCredentials('ssh://git:senha@host/r.git'), 'ssh://git@host/r.git');
  assert.equal(redactCredentials('ssh://git@host/r.git'), 'ssh://git@host/r.git');
  assert.equal(sanitizeText('a\u001b[2Jb\u0007c‮'), 'abc');
});
