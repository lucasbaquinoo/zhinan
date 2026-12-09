import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { gitEnvironment } from '../src/infra/git.js';
import { originAt, tempDir, writeFiles, zhinan } from './support/fixtures.js';
import { baseFiles, baseManifest, setup } from './support/ciclo.js';

const README = '.zhinan/docs/standards/README.md';
const OLD = '.zhinan/docs/standards/Foo.md';
const NEW = '.zhinan/docs/standards/foo.md';
const names = (kit) => readdirSync(join(kit.project, '.zhinan/docs/standards')).filter((name) => /^foo\.md$/i.test(name));

function renamed(t, content = 'foo v1\n') {
  const kit = setup(t, { ...baseFiles(), [OLD]: 'foo v1\n' });
  const release = () => {
    kit.repo.git('mv', '-f', OLD, NEW);
    kit.releaseV2({ changes: { [NEW]: content }, remove: [] });
  };
  return { kit, release };
}

for (const [label, content] of [['mesmo conteúdo', 'foo v1\n'], ['conteúdo novo', 'foo v2\n']]) {
  test(`renomeação só de maiúsculas, ${label}: o arquivo fica com o nome novo`, async (t) => {
    const { kit, release } = renamed(t, content);
    await kit.install('docs');
    release();

    const result = await kit.update(['--yes']);

    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual(names(kit), ['foo.md']);
    assert.equal(kit.read(NEW), content);
    const files = kit.lock().scopes.docs.files;
    assert.equal(files[OLD], undefined);
    assert.equal(files[NEW].origin, 'installed');
  });
}

test('renomeação só de maiúsculas: edição do usuário permanece sob o nome novo', async (t) => {
  const { kit, release } = renamed(t, 'foo v2\n');
  await kit.install('docs');
  kit.edit(OLD);
  release();

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(names(kit), ['foo.md']);
  assert.equal(kit.read(NEW), 'foo v1\nminha edição\n');
  assert.equal(kit.read(`.zhinan/incoming/${NEW}`), 'foo v2\n');
});

test('renomeação só de maiúsculas: install de versão nova não deixa dois registros', async (t) => {
  const { kit, release } = renamed(t, 'foo v2\n');
  await kit.install('docs');
  release();

  const result = await kit.run(['install', 'docs', '--yes'], kit.at('v2'));

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(names(kit), ['foo.md']);
  assert.equal(kit.read(NEW), 'foo v2\n');
  assert.equal(kit.lock().scopes.docs.files[OLD], undefined);
});

test('renomeação só de maiúsculas: falha restaura nome e conteúdo', async (t) => {
  const { kit, release } = renamed(t, 'foo v2\n');
  await kit.install('docs');
  release();
  const before = kit.snapshot();

  const result = await kit.update(['--yes'], {
    beforeWrite: (path) => {
      if (path === '.zhinan/lock.json') throw new Error('falha simulada');
    },
  });

  assert.equal(result.code, 1);
  assert.deepEqual(kit.snapshot(), before);
});

const shared = (scopes, extra = {}) => ({
  'kit.json': JSON.stringify({ schema: 1, version: '1.0.0', scopes }),
  '.zhinan/docs/x.md': 'x v1\n',
  ...extra,
});
const scope = (...paths) => ({ description: 's', paths });

test('compartilhado: registrado nos dois e preservado ao remover um', async (t) => {
  const kit = setup(t, shared({ a: scope('.zhinan/docs/x.md'), b: scope('.zhinan/docs/x.md') }));
  await kit.install('a', 'b');
  assert.ok(kit.lock().scopes.b.files['.zhinan/docs/x.md']);

  assert.equal((await kit.run(['remove', 'a', '--yes'])).code, 0);

  assert.equal(kit.read('.zhinan/docs/x.md'), 'x v1\n');
});

test('compartilhado: install de um não faz o outro parecer editado', async (t) => {
  const scopes = { a: scope('.zhinan/docs/x.md'), b: scope('.zhinan/docs/x.md') };
  const kit = setup(t, shared(scopes));
  await kit.install('b');
  kit.repo.release(shared(scopes, { '.zhinan/docs/x.md': 'x v2\n' }), 'v2');

  await kit.run(['install', 'a', '--yes'], kit.at('v2'));

  assert.equal(kit.lock().scopes.b.files['.zhinan/docs/x.md'].hash, kit.lock().scopes.a.files['.zhinan/docs/x.md'].hash);
  assert.doesNotMatch((await kit.run(['status'])).stdout, /editado/);
});

test('compartilhado: retirado de um scope atualizado permanece para o outro', async (t) => {
  const kit = setup(t, shared({ a: scope('.zhinan/docs/x.md'), b: scope('.zhinan/docs/x.md') }));
  await kit.install('a', 'b');
  kit.repo.release(shared({ a: scope('.zhinan/docs/y.md'), b: scope('.zhinan/docs/y.md') }, { '.zhinan/docs/y.md': 'y\n' }), 'v2', { remove: ['.zhinan/docs/x.md'] });
  rmSync(join(kit.repo.dir, '.zhinan/docs/x.md'), { force: true });

  const result = await kit.update(['a', '--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read('.zhinan/docs/x.md'), 'x v1\n');
  assert.equal(kit.lock().scopes.a.files['.zhinan/docs/x.md'], undefined);
  assert.ok(kit.lock().scopes.b.files['.zhinan/docs/x.md']);
});

test('scope renomeado: arquivos seguem registrados e passam ao novo dono', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  const { docs, 'claude-md': block } = baseManifest().scopes;
  kit.releaseV2({ manifest: { scopes: { standards: docs, 'claude-md': block } }, remove: [] });

  const updated = await kit.update(['--yes']);

  assert.equal(updated.code, 0, updated.stderr);
  assert.ok(kit.lock().scopes.docs.files[README]);
  assert.match(updated.stderr, /zhinan install standards/);

  const installed = await kit.run(['install', 'standards', '--yes'], kit.at('v2'));

  assert.equal(installed.code, 0, installed.stderr);
  assert.equal(kit.read(README), '# Padrões v2\n');
  assert.equal(kit.lock().scopes.docs, undefined);
  assert.equal(kit.lock().scopes.standards.files[README].origin, 'installed');
});

test('arquivo movido para scope não instalado: continua registrado e é avisado', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  const manifest = baseManifest().scopes;
  const scopes = { ...manifest, docs: { ...manifest.docs, paths: [README] }, extra: scope('.zhinan/docs/standards/codigo.md') };
  kit.releaseV2({ manifest: { scopes }, remove: [] });

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.ok(kit.lock().scopes.docs.files['.zhinan/docs/standards/codigo.md']);
  assert.match(result.stderr, /zhinan install extra/);
});

test('install repetido apaga a pendência que deixou de valer', async (t) => {
  const kit = setup(t);
  kit.write({ [README]: 'meu\n' });
  await kit.run(['install', 'docs', '--yes', '--on-conflict=new']);
  kit.releaseV2({ remove: [] });

  await kit.run(['install', 'docs', '--yes', '--on-conflict=backup'], kit.at('v2'));

  assert.equal(kit.read(`.zhinan/incoming/${README}`), undefined);
});

for (const fragment of ['a\n<!-- zhinan:end -->\nb', 'a\u001B[2Jb']) {
  test(`lock com fragmento adulterado é recusado: ${JSON.stringify(fragment)}`, async (t) => {
    const kit = setup(t);
    await kit.install('docs', 'claude-md');
    const lock = kit.lock();
    lock.scopes.docs.fragment = fragment;
    kit.write({ '.zhinan/lock.json': JSON.stringify(lock) });
    const before = kit.snapshot();

    const result = await kit.run(['install', 'claude-md', '--yes']);

    assert.equal(result.code, 1);
    assert.match(result.stderr, /lock\.json inválido/);
    assert.deepEqual(kit.snapshot(), before);
  });
}

/** Executa `list` por SSH com um programa falso que só registra os argumentos. */
async function sshCall(t, configure) {
  const dir = tempDir(t);
  const log = join(dir, 'args.txt');
  writeFiles(dir, { 'fake-ssh': `#!/bin/sh\necho "$@" > '${log}'\nexit 1\n`, 'gitconfig': '' });
  chmodSync(join(dir, 'fake-ssh'), 0o755);
  const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_GLOBAL: join(dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' };
  configure({ env, dir, program: join(dir, 'fake-ssh') });
  const result = await zhinan(dir, ['list'], { ...originAt('ssh://git@example.invalid/kit.git'), gitOptions: { env } });
  assert.equal(result.code, 1);
  return readFileSync(log, 'utf8');
}

test('ssh: core.sshCommand é usado, em modo não interativo', { skip: process.platform === 'win32' }, async (t) => {
  const args = await sshCall(t, ({ dir, program }) => writeFiles(dir, { gitconfig: `[core]\n\tsshCommand = ${program} -i chave\n` }));
  assert.match(args, /-i chave/);
  assert.match(args, /BatchMode=yes/);
});

test('ssh: GIT_SSH é usado sem opções extras', { skip: process.platform === 'win32' }, async (t) => {
  const args = await sshCall(t, ({ env, program }) => {
    env.GIT_SSH = program;
  });
  assert.doesNotMatch(args, /BatchMode/);
});

test('ssh: precedência do ambiente', () => {
  assert.equal(gitEnvironment({ GIT_SSH_COMMAND: 'a' }, { sshCommand: 'b' }).GIT_SSH_COMMAND, 'a -oBatchMode=yes');
  assert.equal(gitEnvironment({ GIT_SSH: 'c' }, { sshCommand: 'b' }).GIT_SSH_COMMAND, 'b -oBatchMode=yes');
  assert.equal(gitEnvironment({}).GIT_SSH_COMMAND, 'ssh -oBatchMode=yes');
});

test('retirado já apagado pelo usuário não é listado como mantido', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  rmSync(join(kit.project, '.zhinan/docs/standards/codigo.md'));
  kit.releaseV2();

  const result = await kit.update(['--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.doesNotMatch(result.stderr, /mantido no projeto/);
});

test('update parcial no terminal não mostra claude-md como novo', async (t) => {
  const kit = setup(t);
  await kit.install('docs', 'claude-md');
  kit.releaseV2({ changes: { 'claude/docs.md': '## Padrões v2\n' } });
  const terminal = { stderr: undefined };
  const out = [];
  terminal.stderr = { isTTY: true, columns: 100, write: (text) => out.push(text) };

  const result = await kit.run(['update', 'docs', '--yes'], { ...kit.at('v2'), stderr: terminal.stderr, env: { LANG: 'C.UTF-8', TERM: 'xterm' } });

  assert.equal(result.code, 0);
  const text = out.join('').replace(/\u001B\[[0-9;]*m/g, '');
  const row = text.split('\n').findLast((line) => /│\s*claude-md/.test(line));
  assert.ok(row, text);
  assert.doesNotMatch(row, /novo|2\.0\.0/);
});

test('diff informa diferença somente de fim de linha', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.write({ [README]: '# Padrões v1\r\n' });

  const result = await kit.run(['diff']);

  assert.match(result.stdout, /somente no fim de linha/);
});

test('scope renomeado instalado sem update: o bloco não duplica o fragmento', async (t) => {
  const kit = setup(t);
  await kit.install('docs', 'claude-md');
  const { docs, 'claude-md': block } = baseManifest().scopes;
  kit.releaseV2({ manifest: { scopes: { standards: docs, 'claude-md': block } }, changes: { '.zhinan/docs/standards/codigo.md': '# Código v2\n' }, remove: [] });

  const result = await kit.run(['install', 'standards', '--yes'], kit.at('v2'));

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read('CLAUDE.md').match(/^## Padrões/gm).length, 1);
  assert.equal(kit.lock().scopes.docs, undefined);
});

const renamedKit = (changes = {}, remove = []) => {
  const { docs, 'claude-md': block, agents } = baseManifest().scopes;
  return { manifest: { scopes: { standards: docs, agents: { ...agents, requires: ['standards'] }, 'claude-md': block } }, changes, remove };
};
const headings = (kit) => kit.read('CLAUDE.md').match(/^## Padrões/gm).length;

test('scope renomeado e assumido: quem o exigia continua protegendo o novo dono', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  const { docs, agents } = baseManifest().scopes;
  kit.releaseV2({ manifest: { scopes: { standards: docs, agents: { ...agents, requires: ['standards'] } } }, remove: [] });
  assert.equal((await kit.run(['install', 'standards', '--yes'], kit.at('v2'))).code, 0);

  const result = await kit.run(['remove', 'standards', '--yes']);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /exigido por: agents/);
});

test('update parcial que traz a dependência renomeada não duplica o fragmento', async (t) => {
  const kit = setup(t);
  await kit.install('agents', 'claude-md');
  kit.releaseV2(renamedKit());

  const result = await kit.update(['agents', '--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(headings(kit), 1);
});

test('scope renomeado com um arquivo retirado: fragmento antigo sai e a sobra fica registrada', async (t) => {
  const kit = setup(t);
  await kit.install('docs', 'claude-md');
  kit.releaseV2(renamedKit({ 'claude/docs.md': '## Padrões novos\n' }, ['.zhinan/docs/standards/codigo.md']));

  const result = await kit.run(['install', 'standards', '--yes'], kit.at('v2'));

  assert.equal(result.code, 0, result.stderr);
  assert.equal(headings(kit), 1);
  assert.equal(kit.lock().scopes.docs.fragment, null);
  assert.deepEqual(Object.keys(kit.lock().scopes.docs.files), ['.zhinan/docs/standards/codigo.md']);
});

test('diff de compartilhado usa a versão de onde veio o hash registrado', async (t) => {
  const scopes = { a: scope('.zhinan/docs/x.md'), b: scope('.zhinan/docs/x.md') };
  const kit = setup(t, shared(scopes));
  await kit.install('a', 'b');
  kit.repo.release(shared(scopes, { '.zhinan/docs/x.md': 'x v2\n' }), 'v2');
  assert.equal((await kit.update(['a', '--yes'])).code, 0);
  kit.edit('.zhinan/docs/x.md');

  const result = await kit.run(['diff', 'b']);

  assert.match(result.stdout, /^-minha edição$/m);
  assert.doesNotMatch(result.stdout, /^[-+]x v1$/m);
});

test('diff de arquivo movido compara com a versão que está registrada', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  const manifest = baseManifest().scopes;
  const scopes = { ...manifest, docs: { ...manifest.docs, paths: [README] }, extra: scope('.zhinan/docs/standards/codigo.md') };
  kit.releaseV2({ manifest: { scopes }, changes: { '.zhinan/docs/standards/codigo.md': '# Código v2\n' }, remove: [] });
  assert.equal((await kit.update(['--yes'])).code, 0);
  kit.edit('.zhinan/docs/standards/codigo.md');

  const result = await kit.run(['diff']);

  assert.match(result.stdout, /^-minha edição$/m);
  assert.doesNotMatch(result.stdout, /Código v2/);
});

test('remover um scope não afeta a pendência nem o gerenciamento do compartilhado', async (t) => {
  const scopes = { a: scope('.zhinan/docs/x.md'), b: scope('.zhinan/docs/x.md') };
  const kit = setup(t, shared(scopes));
  await kit.install('a', 'b');
  kit.edit('.zhinan/docs/x.md');
  kit.repo.release(shared(scopes, { '.zhinan/docs/x.md': 'x v2\n' }), 'v2');
  await kit.update(['--yes']);

  const result = await kit.run(['remove', 'a', '--yes']);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read('.zhinan/incoming/.zhinan/docs/x.md'), 'x v2\n');
  assert.doesNotMatch(result.stderr, /sem gerenciamento/);
});

test('ssh: PuTTY e variantes não OpenSSH não recebem opções', () => {
  assert.equal(gitEnvironment({}, { sshCommand: 'plink.exe -i k.ppk' }).GIT_SSH_COMMAND, undefined);
  assert.equal(gitEnvironment({}, { sshCommand: '"C:/PuTTY/plink.exe" -i k.ppk' }).GIT_SSH_COMMAND, undefined);
  assert.equal(gitEnvironment({}, { sshCommand: 'wrapper', sshVariant: 'putty' }).GIT_SSH_COMMAND, undefined);
  assert.equal(gitEnvironment({ GIT_SSH_VARIANT: 'ssh' }, { sshCommand: 'plink' }).GIT_SSH_COMMAND, 'plink -oBatchMode=yes');
});

test('ssh: PuTTY em caminho com espaços não recebe opções', () => {
  for (const sshCommand of ['"C:/Program Files/PuTTY/plink.exe" -i k.ppk', "'/opt/my tools/plink'", 'C:/Program\\ Files/PuTTY/plink.exe -i k']) {
    assert.equal(gitEnvironment({}, { sshCommand }).GIT_SSH_COMMAND, undefined, sshCommand);
  }
  assert.match(gitEnvironment({}, { sshCommand: 'ssh -i /home/plink/key' }).GIT_SSH_COMMAND, /BatchMode/);
});

test('renomeação vinda de outra fonte no update', async (t) => {
  const { kit, release } = renamed(t, 'foo v2\n');
  await kit.install('docs');
  release();
  const mirror = tempDir(t);
  kit.repo.git('clone', '--quiet', '--bare', kit.repo.dir, mirror);

  const result = await kit.run(['update', '--yes'], originAt(mirror, 'v2'));

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(names(kit), ['foo.md']);
  assert.equal(kit.read(NEW), 'foo v2\n');
  assert.equal(kit.lock().scopes.docs.files[OLD], undefined);
});

test('scope não atualizado mantém o registro do compartilhado que só o outro declara agora', async (t) => {
  const kit = setup(t, shared({ a: scope('.zhinan/docs/x.md'), b: scope('.zhinan/docs/x.md') }));
  await kit.install('a', 'b');
  kit.repo.release(shared({ a: scope('.zhinan/docs/x.md'), b: scope('.zhinan/docs/y.md') }, { '.zhinan/docs/x.md': 'x v2\n', '.zhinan/docs/y.md': 'y\n' }), 'v2');
  assert.equal((await kit.update(['a', '--yes'])).code, 0);
  assert.ok(kit.lock().scopes.b.files['.zhinan/docs/x.md']);

  assert.equal((await kit.run(['remove', 'a', '--yes'])).code, 0);

  assert.equal(kit.read('.zhinan/docs/x.md'), 'x v2\n');
});

test('scope retirado do kit, fora da execução, mantém o compartilhado', async (t) => {
  const kit = setup(t, shared({ a: scope('.zhinan/docs/x.md'), b: scope('.zhinan/docs/x.md') }));
  await kit.install('a', 'b');
  kit.repo.release(shared({ a: scope('.zhinan/docs/x.md') }), 'v2');
  assert.equal((await kit.update(['a', '--yes'])).code, 0);

  assert.equal((await kit.run(['remove', 'a', '--yes'])).code, 0);

  assert.equal(kit.read('.zhinan/docs/x.md'), 'x v1\n');
});

test('nome novo ocupado depois do plano não é sobrescrito', async (t) => {
  const { kit, release } = renamed(t, 'foo v2\n');
  await kit.install('docs');
  release();
  // Onde maiúsculas são ignoradas, os dois nomes são o mesmo arquivo e não há o que ocupar.
  const probe = tempDir(t);
  writeFiles(probe, { A: '1', a: '2' });
  if (readdirSync(probe).length !== 2) return t.skip('sistema de arquivos que ignora maiúsculas');

  const result = await kit.run(['update'], {
    ...kit.at('v2'),
    answers: [],
    ask: async () => {
      kit.write({ [NEW]: 'do usuário\n' });
      return 's';
    },
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /mudou depois do plano/);
  assert.equal(kit.read(NEW), 'do usuário\n');
});

test('renomeação não deixa pendência sob o nome antigo', async (t) => {
  const { kit, release } = renamed(t, 'foo v3\n');
  await kit.install('docs');
  kit.edit(OLD);
  kit.write({ [`.zhinan/incoming/${OLD}`]: 'foo v2\n' });
  release();

  assert.equal((await kit.update(['--yes'])).code, 0);

  const pending = Object.keys(kit.snapshot()).filter((path) => /^\.zhinan\/incoming\/.*foo\.md$/i.test(path));
  assert.equal(pending.length, 1);
  assert.equal(kit.read(pending[0]), 'foo v3\n');
});

test('install de scope dividido avisa sobre o que ficou para trás', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  const { docs } = baseManifest().scopes;
  const scopes = { standards: { ...docs, paths: [README] }, extra: scope('.zhinan/docs/standards/codigo.md') };
  kit.releaseV2({ manifest: { scopes }, changes: { 'claude/commands.md': undefined }, remove: [] });

  const result = await kit.run(['install', 'standards', '--yes'], kit.at('v2'));

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /zhinan install extra/);
});
