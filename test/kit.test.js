import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const kit = JSON.parse(read('kit.json'));

const filesOf = (path) =>
  statSync(join(root, path)).isDirectory()
    ? readdirSync(join(root, path)).flatMap((name) => filesOf(`${path}/${name}`))
    : [path];

test('todo agente citado pelo comando existe com o mesmo nome', () => {
  const command = read('.claude/commands/zn-ticket.md');
  const cited = new Set([...command.matchAll(/`(zn-[a-z]+)`/g)].map((match) => match[1]));
  assert.equal(cited.size, 6);
  for (const name of cited) {
    assert.match(read(`.claude/agents/${name}.md`), new RegExp(`^name: ${name}$`, 'm'));
  }
});

test('nenhum conteúdo distribuído cita um agente sem o prefixo', () => {
  const distributed = [...filesOf('.claude/agents'), '.claude/commands/zn-ticket.md', 'claude/commands.md'];
  for (const path of distributed) {
    assert.doesNotMatch(read(path), /`\/?(analista|arquiteto|dev|qa|revisor|release|ticket)[` ]/, path);
  }
});

test('todo caminho e fragmento declarado no kit.json existe', () => {
  for (const scope of Object.values(kit.scopes)) {
    const sources = (scope.paths ?? []).map((entry) => entry.from ?? entry);
    for (const path of [...sources, ...(scope.claude ? [scope.claude] : []), ...(scope.userConfig ? [scope.userConfig.from] : [])]) {
      assert.ok(existsSync(join(root, path)), path);
    }
  }
});

test('nada gerado pelo OpenSpec nem interno ao projeto é distribuído', () => {
  const sources = Object.values(kit.scopes).flatMap((scope) => (scope.paths ?? []).map((entry) => entry.from ?? entry));
  for (const path of sources.flatMap(filesOf)) {
    assert.match(path, /^(docs\/standards\/|\.claude\/agents\/zn-|\.claude\/commands\/zn-ticket\.md$|\.claude\/scripts\/zn-(jira|git|bash-guard)\.mjs$)/);
  }
});

test('o kit.json instala os docs em .zhinan/docs e declara o scope jira', async () => {
  const { parseManifest } = await import('../src/domain/manifest.js');
  const manifest = parseManifest(read('kit.json'));

  assert.deepEqual(manifest.scopes.get('docs').entries, [{ from: 'docs/standards', to: '.zhinan/docs/standards' }]);
  assert.deepEqual(manifest.scopes.get('jira').paths, ['.claude/scripts/zn-jira.mjs']);
  assert.deepEqual(manifest.scopes.get('jira').userConfig, { from: 'claude/jira.template.json', to: '.zhinan/jira.json' });
  assert.deepEqual(manifest.scopes.get('jira').requires, []);
});

test('o kit.json declara o scope git, sem dependências', async () => {
  const { parseManifest } = await import('../src/domain/manifest.js');
  const git = parseManifest(read('kit.json')).scopes.get('git');

  assert.deepEqual(git.paths, ['.claude/scripts/zn-git.mjs']);
  assert.deepEqual(git.userConfig, { from: 'claude/git.template.json', to: '.zhinan/git.json' });
  assert.deepEqual(git.requires, []);
});

test('o modelo do config do git só tem valores fictícios', async () => {
  const { assertPlaceholderTemplate, isPlaceholder } = await import('../src/domain/user-config.js');
  assertPlaceholderTemplate(read('claude/git.template.json'), 'claude/git.template.json');
  const template = JSON.parse(read('claude/git.template.json'));
  for (const field of ['provider', 'url', 'token']) assert.ok(isPlaceholder(template[field]), field);
});

test('o fluxo abre o PR pelo MCP ou pelo script, nunca pelo gh', () => {
  const release = read('.claude/agents/zn-release.md');
  for (const path of ['.claude/agents/zn-release.md', '.claude/commands/zn-ticket.md']) {
    assert.match(read(path), /^(allowed-)?tools:.*mcp__github__\*, mcp__gitlab__\*/m, path);
    assert.match(read(path), /zn-git\.mjs/, path);
    assert.doesNotMatch(read(path), /gh pr/, path);
  }
  assert.match(release, /nunca crie o PR sem a aprovação/);
});

test('o fragmento do CLAUDE.md aponta para os docs em .zhinan/docs', () => {
  assert.match(read('claude/docs.md'), /^@\.zhinan\/docs\/standards\/README\.md$/m);
  assert.doesNotMatch(read('claude/docs.md'), /@docs\/standards/);
});

test('o modelo do config do Jira só tem valores fictícios e é recusado como não preenchido', async () => {
  const { assertPlaceholderTemplate, isPlaceholder } = await import('../src/domain/user-config.js');
  assertPlaceholderTemplate(read('claude/jira.template.json'), 'claude/jira.template.json');
  const template = JSON.parse(read('claude/jira.template.json'));
  for (const field of ['url', 'email', 'token', 'project']) assert.ok(isPlaceholder(template[field]), field);
  assert.ok(['basic', 'bearer'].includes(template.auth));
});
