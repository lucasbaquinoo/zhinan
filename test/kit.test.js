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
    for (const path of [...(scope.paths ?? []), ...(scope.claude ? [scope.claude] : [])]) {
      assert.ok(existsSync(join(root, path)), path);
    }
  }
});

test('nada gerado pelo OpenSpec nem interno ao projeto é distribuído', () => {
  const distributed = Object.values(kit.scopes).flatMap((scope) => (scope.paths ?? []).flatMap(filesOf));
  for (const path of distributed) {
    assert.match(path, /^(docs\/standards\/|\.claude\/agents\/zn-|\.claude\/commands\/zn-ticket\.md$)/);
  }
});
