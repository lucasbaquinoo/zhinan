import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { baseFiles, baseManifest, setup } from './support/ciclo.js';

const README = 'docs/standards/README.md';
const CODE = 'docs/standards/codigo.md';
const AGENT = '.claude/agents/zn-dev.md';
const incoming = (path) => `.zhinan/incoming/${path}`;
const backups = (files) => Object.keys(files).filter((path) => path.startsWith('.zhinan/backup/') && !path.endsWith('/'));

test('update: arquivos intactos são atualizados e o lock registra a nova versão', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  const commit = kit.releaseV2();

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read(README), '# Padrões v2\n');
  assert.match(kit.read(AGENT), /v2/);
  assert.match(result.stderr, /docs: 1\.0\.0 -> 2\.0\.0/);
  assert.ok(result.stderr.includes(kit.repo.dir), 'o plano exibe a fonte');
  for (const name of ['docs', 'agents']) {
    assert.deepEqual([kit.lock().scopes[name].version, kit.lock().scopes[name].commit], ['2.0.0', commit]);
  }
  assert.ok(backups(kit.snapshot()).some((path) => path.endsWith(README)));
});

test('update: arquivo editado permanece e a versão nova vai para incoming', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  kit.edit(README);
  kit.releaseV2();

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read(README), '# Padrões v1\nminha edição\n');
  assert.equal(kit.read(incoming(README)), '# Padrões v2\n');
  assert.match(result.stderr, /nova versão em \.zhinan\/incoming\/: docs\/standards\/README\.md/);
});

test('update: pendência continua enquanto vale, é substituída por versão nova e sai quando resolvida', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.edit(README);
  kit.releaseV2();
  await kit.update(['--yes']);

  await kit.update(['--yes']);
  assert.equal(kit.read(incoming(README)), '# Padrões v2\n', 'mesma versão do kit: segue pendente');

  kit.repo.release({ [README]: '# Padrões v3\n' }, 'v3');
  await kit.update(['--yes'], undefined, 'v3');
  assert.equal(kit.read(incoming(README)), '# Padrões v3\n');

  writeFileSync(join(kit.project, README), '# Padrões v3\n');
  await kit.update(['--yes'], undefined, 'v3');
  assert.equal(kit.read(incoming(README)), undefined);
  assert.equal(kit.read('.zhinan/incoming/'), undefined);
});

test('update: dependência nova entra no plano e é instalada', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  const manifest = baseManifest();
  manifest.scopes.extra = { description: 'Extra', paths: ['docs/extra'] };
  manifest.scopes.agents.requires = ['docs', 'extra'];
  kit.releaseV2({ manifest, changes: { 'docs/extra/novo.md': 'novo\n' } });

  const result = await kit.update(['agents', '--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /adicionados por dependência: .*extra/);
  assert.match(result.stderr, /extra: não instalado -> 2\.0\.0/);
  assert.equal(kit.read('docs/extra/novo.md'), 'novo\n');
  assert.equal(kit.lock().scopes.extra.version, '2.0.0');
});

test('update: somente os scopes indicados e suas dependências são levados à versão nova', async (t) => {
  const kit = setup(t);
  await kit.install('commands');
  kit.releaseV2({ changes: { '.claude/commands/zn-ticket.md': '# ticket v2\n' } });

  await kit.update(['agents', '--yes']);

  assert.equal(kit.lock().scopes.agents.version, '2.0.0');
  assert.equal(kit.lock().scopes.commands.version, '1.0.0');
  assert.equal(kit.read('.claude/commands/zn-ticket.md'), '# ticket\n');
});

test('update: scope não instalado e projeto sem instalação sugerem install', async (t) => {
  const kit = setup(t);
  const empty = await kit.run(['update', '--ref', 'v1', '--yes']);
  assert.equal(empty.code, 1);
  assert.match(empty.stderr, /zhinan install/);

  await kit.install('docs');
  const before = kit.snapshot();
  const result = await kit.update(['agents', '--yes'], undefined, 'v1');
  assert.equal(result.code, 1);
  assert.match(result.stderr, /scope não instalado: agents.*zhinan install agents/);
  assert.deepEqual(kit.snapshot(), before);
});

test('update: --ref é obrigatório e a fonte vem do lock', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  const result = await kit.run(['update', '--yes']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /--ref/);
});

test('update --plan não altera nada, nem com árvore suja', async (t) => {
  const kit = setup(t);
  const git = kit.initGit();
  await kit.install('docs');
  git('add', '-A');
  git('commit', '--quiet', '-m', 'instalado');
  kit.edit(README);
  kit.releaseV2();
  const before = kit.snapshot();

  const result = await kit.update(['--plan']);

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /salvar em incoming/);
  assert.match(result.stderr, /retirado do kit\s+remover com backup\s+docs\/standards\/codigo\.md/);
  assert.deepEqual(kit.snapshot(), before);
});

test('update: conflito sem decisão e sem terminal falha sem escrita; com política resolve', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.write({ 'docs/standards/novo.md': 'do projeto\n' });
  kit.releaseV2({ changes: { 'docs/standards/novo.md': 'do kit\n' } });
  const before = kit.snapshot();

  const failed = await kit.update(['--yes']);
  assert.equal(failed.code, 1);
  assert.match(failed.stderr, /conflitos sem decisão.*\n.*novo\.md/);
  assert.deepEqual(kit.snapshot(), before);

  const applied = await kit.update(['--yes', '--on-conflict=new']);
  assert.equal(applied.code, 0, applied.stderr);
  assert.equal(kit.read('docs/standards/novo.md'), 'do projeto\n');
  assert.equal(kit.read(incoming('docs/standards/novo.md')), 'do kit\n');
});

test('update: sem terminal exige --yes ou --plan; recusar a confirmação não altera nada', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.releaseV2();
  const before = kit.snapshot();

  const noTty = await kit.update();
  assert.equal(noTty.code, 1);
  assert.match(noTty.stderr, /--yes/);
  const refused = await kit.update([], { answers: ['n'] });
  assert.equal(refused.code, 1);
  assert.equal(refused.questions.length, 1);
  assert.deepEqual(kit.snapshot(), before);
});

test('update: arquivo retirado e intacto vai para o backup e é removido', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.releaseV2();

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  const files = kit.snapshot();
  assert.equal(files[CODE], undefined);
  const copy = backups(files).find((path) => path.endsWith(CODE));
  assert.equal(files[copy], '# Código v1\n');
  assert.deepEqual(Object.keys(kit.lock().scopes.docs.files), [README]);
});

test('update: diretório esvaziado por retirada é apagado, nunca o destino permitido', async (t) => {
  const kit = setup(t, { ...baseFiles(), 'docs/standards/sub/a.md': 'a\n' });
  await kit.install('agents');
  const manifest = baseManifest();
  manifest.scopes.agents.paths = ['.claude/commands/zn-ticket.md'];
  kit.releaseV2({ manifest, remove: ['docs/standards/sub/a.md', AGENT], changes: { [AGENT]: undefined } });

  await kit.update(['--yes']);

  const files = kit.snapshot();
  assert.equal(files['docs/standards/sub/'], undefined);
  assert.equal(files['.claude/agents/'], '');
});

test('update: retirado e editado, ou nunca instalado pela CLI, permanece e deixa de ser gerenciado', async (t) => {
  const kit = setup(t);
  kit.write({ [README]: '# Padrões v1\n' });
  await kit.install('docs');
  kit.edit(CODE);
  kit.releaseV2({ remove: [CODE, README], changes: { [README]: undefined, 'docs/standards/x.md': 'x\n' } });

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read(CODE), '# Código v1\nminha edição\n');
  assert.equal(kit.read(README), '# Padrões v1\n');
  assert.match(result.stderr, /retirado do kit e mantido no projeto.*codigo\.md/);
  assert.deepEqual(Object.keys(kit.lock().scopes.docs.files), ['docs/standards/x.md']);
});

test('update: arquivo que muda de scope não é tratado como retirado', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  const manifest = baseManifest();
  manifest.scopes.docs.paths = ['docs/standards', '.claude/agents/zn-dev.md'];
  manifest.scopes.agents.paths = ['.claude/commands/zn-ticket.md'];
  kit.releaseV2({ manifest, remove: [] });

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.match(kit.read(AGENT), /v2/);
  assert.ok(kit.lock().scopes.docs.files[AGENT]);
  assert.equal(kit.lock().scopes.agents.files[AGENT], undefined);
});

test('update: scope retirado do kit tem os arquivos intactos removidos e sai do lock', async (t) => {
  const kit = setup(t);
  await kit.install('commands', 'claude-md');
  const manifest = baseManifest();
  delete manifest.scopes.commands;
  kit.releaseV2({ manifest, remove: ['.claude/commands/zn-ticket.md'] });

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /commands: 1\.0\.0 -> retirado do kit/);
  assert.equal(kit.read('.claude/commands/zn-ticket.md'), undefined);
  assert.equal(kit.lock().scopes.commands, undefined);
  assert.doesNotMatch(kit.read('CLAUDE.md'), /Fluxo/);
});

test('update: o bloco do CLAUDE.md intacto é recomposto', async (t) => {
  const kit = setup(t);
  kit.write({ 'CLAUDE.md': '# meu\n' });
  await kit.install('docs', 'claude-md');
  kit.releaseV2({ changes: { 'claude/docs.md': '## Padrões v2\n' } });

  await kit.update(['--yes']);

  assert.equal(kit.read('CLAUDE.md'), '# meu\n\n<!-- zhinan:begin -->\n## Padrões v2\n<!-- zhinan:end -->\n');
});

test('update --json descreve versões, arquivos e backup', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.releaseV2();

  const result = await kit.update(['--yes', '--json']);

  const output = JSON.parse(result.stdout);
  assert.deepEqual(output.scopes, [{ name: 'docs', dependency: false, previous: '1.0.0' }]);
  assert.ok(output.files.some((file) => file.path === CODE && file.state === 'retirado do kit'));
  assert.match(output.backup, /^\.zhinan\/backup\//);
});

test('update: fonte adulterada no lock é recusada antes de qualquer escrita', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.releaseV2();
  for (const source of ['ext::sh -c "touch invadido"', '--upload-pack=touch', 'http://example.invalid/k.git']) {
    const lock = kit.lock();
    lock.scopes.docs.source = source;
    kit.write({ '.zhinan/lock.json': JSON.stringify(lock) });
    const before = kit.snapshot();

    const result = await kit.update(['--yes']);

    assert.equal(result.code, 1, source);
    assert.match(result.stderr, /--source não permitido/);
    assert.deepEqual(kit.snapshot(), before);
  }
});

test('update: fontes diferentes no lock exigem --source', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  const lock = kit.lock();
  lock.scopes.docs.source = '/outra/fonte';
  kit.write({ '.zhinan/lock.json': JSON.stringify(lock) });
  kit.releaseV2();

  const failed = await kit.update(['--yes']);
  assert.equal(failed.code, 1);
  assert.match(failed.stderr, /fontes diferentes/);
  const applied = await kit.update(['--source', kit.repo.dir, '--yes']);
  assert.equal(applied.code, 0, applied.stderr);
});

test('update: árvore suja exige --allow-dirty', async (t) => {
  const kit = setup(t);
  const git = kit.initGit();
  await kit.install('docs');
  git('add', '-A');
  git('commit', '--quiet', '-m', 'instalado');
  kit.write({ 'rascunho.txt': 'x\n' });
  kit.releaseV2();
  const before = kit.snapshot();

  const failed = await kit.update(['--yes']);
  assert.equal(failed.code, 1);
  assert.match(failed.stderr, /--allow-dirty/);
  assert.deepEqual(kit.snapshot(), before);
  assert.equal((await kit.update(['--yes', '--allow-dirty'])).code, 0);
});

test('update: falha no meio restaura atualizações e remoções', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  kit.edit(AGENT);
  kit.releaseV2();
  const before = kit.snapshot();

  const result = await kit.update(['--yes'], {
    beforeWrite: (path) => {
      if (path === '.zhinan/lock.json') throw new Error('disco cheio');
    },
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /estado anterior foi restaurado/);
  assert.deepEqual(kit.snapshot(), before);
});

test('update parcial: não altera os registros dos scopes que ficaram de fora', async (t) => {
  const kit = setup(t);
  await kit.install('commands');
  const before = kit.lock().scopes.commands;
  const manifest = baseManifest();
  manifest.scopes.commands.paths = ['.claude/commands'];
  kit.releaseV2({ manifest, remove: ['.claude/commands/zn-ticket.md'], changes: { '.claude/commands/outro.md': 'x\n' } });

  const result = await kit.update(['agents', '--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(kit.lock().scopes.commands, before);
  assert.equal(kit.read('.claude/commands/zn-ticket.md'), '# ticket\n');
});
