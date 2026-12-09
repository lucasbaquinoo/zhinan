import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createPrompter } from '../src/cli/prompt.js';
import { baseFiles, baseManifest, createKitRepo, initGit, originAt, snapshot, tempDir, writeFiles, zhinan } from './support/fixtures.js';

const BIN = fileURLToPath(new URL('./support/bin.js', import.meta.url));
const BEGIN = '<!-- zhinan:begin -->';

function setup(t, files) {
  const repo = createKitRepo(t, files);
  const project = tempDir(t, 'zhinan-proj-');
  const install = (args, ref, io) => zhinan(project, ['install', ...args], { ...originAt(repo.dir, ref), ...io });
  const bin = (...args) =>
    spawnSync(process.execPath, [BIN, ...args], { cwd: project, encoding: 'utf8', input: '', env: { ...process.env, ZHINAN_TEST_SOURCE: repo.dir } });
  const read = (path) => snapshot(project)[path];
  const lock = () => JSON.parse(read('.zhinan/lock.json'));
  const releaseV2 = () =>
    repo.release(
      {
        'kit.json': JSON.stringify({ ...baseManifest(), version: '2.0.0' }),
        '.zhinan/docs/standards/README.md': '# Padrões v2\n',
      },
      'v2',
    );
  return { repo, project, bin, install, read, lock, releaseV2 };
}

test('binário: list mostra scopes, descrições e dependências sem gravar', (t) => {
  const { project, bin } = setup(t);
  const result = bin('list');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /agents\s+requer docs\s+Agentes/);
  assert.deepEqual(snapshot(project), {});
});

test('binário: claude imprime somente o trecho pedido', (t) => {
  const { project, bin } = setup(t);
  const only = bin('claude', 'docs');
  assert.equal(only.stdout, '## Padrões\n@.zhinan/docs/standards/README.md\n');
  assert.equal(only.stderr, '');
  const all = bin('claude');
  assert.equal(all.stdout, '## Padrões\n@.zhinan/docs/standards/README.md\n\n## Fluxo\nUse `/zn-ticket`.\n');
  assert.deepEqual(snapshot(project), {});
});

test('binário: scopes sem trecho deixam o stdout vazio', (t) => {
  const manifest = baseManifest();
  delete manifest.scopes.docs.claude;
  const { bin } = setup(t, { ...baseFiles(), 'kit.json': JSON.stringify(manifest) });
  const result = bin('claude', 'docs');
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /nenhum dos scopes/);
});

test('binário: erros de uso e comando desconhecido falham sem stack trace', (t) => {
  const { project, bin } = setup(t);
  for (const [args, message] of [
    [['install', '--yes'], /ao menos um scope/],
    [['install', 'docs', '--on-conflict=apagar', '--yes'], /--on-conflict/],
    [['list', '--nada'], /--nada/],
    [['destruir'], /comando desconhecido/],
  ]) {
    const result = bin(...args);
    assert.equal(result.status, 1, args.join(' '));
    assert.match(result.stderr, message);
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  }
  assert.deepEqual(snapshot(project), {});
});

test('binário: sem terminal exige --yes ou --plan', (t) => {
  const { project, bin } = setup(t);
  const result = bin('install', 'docs');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--yes/);
  assert.deepEqual(snapshot(project), {});
});

test('--source e --ref são recusadas em todos os comandos, sem git nem escrita', async (t) => {
  const dir = tempDir(t);
  const secret = 'https://usuario:senha-ficticia@example.invalid/kit.git';
  for (const command of ['list', 'claude', 'install', 'update', 'diff', 'remove', 'status', 'doctor']) {
    for (const extra of [['--source', secret], [`--source=${secret}`], ['--ref', 'v1'], ['--ref=v1']]) {
      const result = await zhinan(dir, [command, ...extra], { gitOptions: { gitBin: '/nao/existe' } });
      assert.equal(result.code, 1, command);
      assert.match(result.stderr, /foram removidas[\s\S]+npx zhinan@X\.Y\.Z/);
      assert.doesNotMatch(result.stderr + result.stdout, /senha-ficticia/);
    }
  }
  assert.match((await zhinan(dir, [`--source=${secret}`])).stderr, /foram removidas/);
  assert.deepEqual(snapshot(dir), {});
});

test('uso não oferece --source nem --ref', async (t) => {
  const { stdout } = await zhinan(tempDir(t), ['--help']);
  assert.doesNotMatch(stdout, /--source|--ref/);
  assert.match(stdout, /npx zhinan@X\.Y\.Z/);
});

test('list e claude usam a origem da CLI e não gravam', async (t) => {
  const { repo, project, releaseV2 } = setup(t);
  releaseV2();
  const list = await zhinan(project, ['list'], originAt(repo.dir, 'v2'));
  assert.match(list.stdout + list.stderr, /2\.0\.0/);
  const claude = await zhinan(project, ['claude', 'docs'], originAt(repo.dir, 'v1'));
  assert.equal(claude.stdout, '## Padrões\n@.zhinan/docs/standards/README.md\n');
  assert.deepEqual(snapshot(project), {});
});

test('tag da versão ausente: o erro informa a tag e a fonte', async (t) => {
  const { repo, install, project } = setup(t);
  const result = await install(['docs', '--yes'], 'v9');
  assert.equal(result.code, 1);
  assert.ok(result.stderr.includes(`a tag v9 de ${repo.dir}`), result.stderr);
  assert.deepEqual(snapshot(project), {});
});

test('branch com o nome da tag esperada não é aceita', async (t) => {
  const { repo, install, project } = setup(t);
  repo.git('branch', 'v9');
  assert.match((await install(['docs', '--yes'], 'v9')).stderr, /não foi possível obter a tag v9/);
  assert.deepEqual(snapshot(project), {});
});

test('ambiente e lock não desviam a origem do install', async (t) => {
  const { repo, install, lock, project } = setup(t);
  await install(['docs', '--yes']);
  const other = lock();
  other.scopes.docs.source = '/outra/fonte';
  writeFiles(project, { '.zhinan/lock.json': JSON.stringify(other) });
  const env = { ZHINAN_SOURCE: '/desvio', ZHINAN_REF: 'v9', ZHINAN_TEST_SOURCE: '/desvio', npm_config_source: '/desvio' };
  const previous = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => Object.keys(env).forEach((key) => (previous[key] === undefined ? delete process.env[key] : (process.env[key] = previous[key]))));

  const result = await install(['docs', '--yes'], 'v1', { env });

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual([lock().scopes.docs.source, lock().scopes.docs.ref, lock().scopes.docs.commit], [repo.dir, 'v1', repo.commit]);
});

test('troca de fonte é avisada antes da confirmação, sem credenciais', async (t) => {
  for (const [command, source] of [
    [['install', 'docs'], '/outra/fonte'],
    [['update'], 'https://usuario:senha-ficticia@example.invalid/kit.git'],
  ]) {
    const { repo, project, install, lock } = setup(t);
    await install(['docs', '--yes']);
    const other = lock();
    other.scopes.docs.source = source;
    writeFiles(project, { '.zhinan/lock.json': JSON.stringify(other) });
    let seen = '';
    const out = [];
    const result = await zhinan(project, command, {
      ...originAt(repo.dir),
      answers: [],
      stderr: { write: (text) => out.push(text) },
      ask: async () => {
        seen = out.join('');
        return 's';
      },
    });
    assert.equal(result.code, 0, out.join(''));
    assert.match(seen, /aviso: docs veio de .+ e passará a vir de/);
    assert.doesNotMatch(out.join(''), /senha-ficticia/);
    assert.equal(lock().scopes.docs.source, repo.dir);
  }
});

test('fonte já oficial: nenhum aviso de troca', async (t) => {
  const { repo, project, install } = setup(t);
  await install(['docs', '--yes']);
  for (const argv of [['install', 'docs', '--yes'], ['update', '--yes']]) {
    const result = await zhinan(project, argv, originAt(repo.dir));
    assert.equal(result.code, 0, result.stderr);
    assert.doesNotMatch(result.stderr, /passará a vir/);
  }
});

test('instala pela tag, informa versão e commit e marca dependências', async (t) => {
  const { install, read, repo, releaseV2 } = setup(t);
  releaseV2();
  const result = await install(['commands', '--yes']);
  assert.equal(result.code, 0, result.stderr);
  assert.ok(result.stderr.includes(`kit 1.0.0 - commit ${repo.commit} - ${repo.dir}`), result.stderr);
  assert.match(result.stderr, /adicionados por dependência: docs, agents/);
  assert.equal(read('.zhinan/docs/standards/README.md'), '# Padrões v1\n');
  assert.ok(read('.claude/agents/zn-dev.md'));
  assert.ok(read('.claude/commands/zn-ticket.md'));
  assert.equal(read('CLAUDE.md'), undefined);
});

test('sem claude-md: trecho no stdout, relatório no stderr, CLAUDE.md intacto', async (t) => {
  const { install, project, read } = setup(t);
  writeFiles(project, { 'CLAUDE.md': '# meu\n' });
  const result = await install(['docs', '--yes', '--on-conflict=backup']);
  assert.equal(result.stdout, '## Padrões\n@.zhinan/docs/standards/README.md\n');
  assert.match(result.stderr, /instalado/);
  assert.equal(read('CLAUDE.md'), '# meu\n');
});

for (const [label, patch, message] of [
  ['manifesto ausente', null, /kit\.json não encontrado/],
  ['manifesto inválido', { schema: 7 }, /schema não suportado/],
  ['ciclo', { scopes: { ...baseManifest().scopes, docs: { ...baseManifest().scopes.docs, requires: ['agents'] } } }, /circular/],
  ['travessia', { scopes: { docs: { description: 'x', paths: ['../fora'] } } }, /caminho inválido/],
  ['destino sensível', { scopes: { docs: { description: 'x', paths: ['.claude/settings.json'] } } }, /destino não permitido/],
  ['onConflict substitutivo', { scopes: { docs: { description: 'x', paths: ['docs'], onConflict: 'backup' } } }, /onConflict/],
]) {
  test(`kit recusado sem escrever: ${label}`, async (t) => {
    const { repo, install, project } = setup(t);
    if (patch === null) repo.release({}, 'v2', { remove: ['kit.json'] });
    else repo.release({ 'kit.json': JSON.stringify({ ...baseManifest(), ...patch }) }, 'v2');
    const result = await install(['docs', '--yes', '--on-conflict=backup'], 'v2');
    assert.equal(result.code, 1);
    assert.match(result.stderr, message);
    assert.deepEqual(snapshot(project), {});
  });
}

test('scope inexistente lista os disponíveis e não grava', async (t) => {
  const { install, project } = setup(t);
  const result = await install(['docs', 'nada', '--yes']);
  assert.match(result.stderr, /Disponíveis: docs, agents, commands, claude-md/);
  assert.deepEqual(snapshot(project), {});
});

test('link simbólico na fonte não é instalado', async (t) => {
  const { repo, install, project } = setup(t);
  repo.release({}, 'v2', { links: { '.zhinan/docs/standards/atalho.md': '/etc/hosts' } });
  assert.match((await install(['docs', '--yes'], 'v2')).stderr, /link simbólico/);
  assert.deepEqual(snapshot(project), {});
});

for (const link of ['CLAUDE.md', '.zhinan']) {
  test(`link simbólico no destino (${link}) impede toda a instalação`, async (t) => {
    const { install, project } = setup(t);
    symlinkSync(tempDir(t), join(project, link));
    const before = snapshot(project);
    const result = await install(['docs', 'claude-md', '--yes', '--on-conflict=backup']);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /link simbólico|arquivo comum/);
    assert.deepEqual(snapshot(project), before);
  });
}

test('último destino inválido: nada é gravado', async (t) => {
  const { install, project } = setup(t);
  writeFiles(project, { '.claude/commands/zn-ticket.md/ocupado': 'x' });
  const before = snapshot(project);
  assert.equal((await install(['commands', '--yes'])).code, 1);
  assert.deepEqual(snapshot(project), before);
});

test('--plan lista cada arquivo e não altera nem pergunta', async (t) => {
  const { install, project } = setup(t);
  writeFiles(project, { '.zhinan/docs/standards/README.md': 'meu\n' });
  const before = snapshot(project);
  const result = await install(['agents', '--plan'], 'v1', { answers: [] });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /estranho\s+perguntar\s+\.zhinan\/docs\/standards\/README\.md/);
  assert.match(result.stderr, /novo\s+instalar\s+\.claude\/agents\/zn-dev\.md/);
  assert.deepEqual(result.questions, []);
  assert.equal(result.stdout, '');
  assert.deepEqual(snapshot(project), before);
});

test('confirmação recusada não altera nada', async (t) => {
  const { install, project } = setup(t);
  for (const answers of [['n'], [''], []]) {
    const result = await install(['docs'], 'v1', { answers });
    assert.equal(result.code, 1);
    assert.match(result.stderr, /nada foi alterado/);
  }
  assert.deepEqual(snapshot(project), {});
  assert.equal((await install(['docs'], 'v1', { answers: ['s'] })).code, 0);
});

test('gerenciado intacto é atualizado com backup', async (t) => {
  const { install, read, project, releaseV2, lock } = setup(t);
  await install(['docs', '--yes']);
  releaseV2();
  const result = await install(['docs', '--yes'], 'v2');
  assert.equal(result.code, 0, result.stderr);
  assert.equal(read('.zhinan/docs/standards/README.md'), '# Padrões v2\n');
  const backup = Object.keys(snapshot(project)).find((p) => /^\.zhinan\/backup\/.+README\.md$/.test(p));
  assert.equal(read(backup), '# Padrões v1\n');
  assert.equal(lock().scopes.docs.version, '2.0.0');
});

test('idêntico preexistente é registrado sem regravar; apagado volta como novo', async (t) => {
  const { install, project, lock, read } = setup(t);
  writeFiles(project, { '.zhinan/docs/standards/README.md': '# Padrões v1\n' });
  await install(['docs', '--yes']);
  assert.equal(lock().scopes.docs.files['.zhinan/docs/standards/README.md'].origin, 'preexisting');
  rmSync(join(project, '.zhinan/docs/standards/codigo.md'));
  const again = await install(['docs', '--yes']);
  assert.match(again.stderr, /novo\s+instalar\s+\.zhinan\/docs\/standards\/codigo\.md/);
  assert.equal(read('.zhinan/docs/standards/codigo.md'), '# Código v1\n');
});

test('editado é preservado; versão nova vai para incoming; sem versão nova, não', async (t) => {
  const { install, project, read, releaseV2 } = setup(t);
  await install(['docs', '--yes']);
  writeFiles(project, { '.zhinan/docs/standards/README.md': 'minha edição\n', '.zhinan/docs/standards/codigo.md': 'outra\n' });
  releaseV2();
  const result = await install(['docs', '--yes'], 'v2');
  assert.equal(result.code, 0, result.stderr);
  assert.equal(read('.zhinan/docs/standards/README.md'), 'minha edição\n');
  assert.equal(read('.zhinan/incoming/.zhinan/docs/standards/README.md'), '# Padrões v2\n');
  assert.equal(read('.zhinan/incoming/.zhinan/docs/standards/codigo.md'), undefined);
});

test('conflito interativo: padrão mantém, d mostra o diff, n não cria arquivo ao lado, b faz backup', async (t) => {
  for (const [answers, check] of [
    [['', 's'], ({ read }) => assert.equal(read('.claude/agents/zn-dev.md'), 'meu agente\n')],
    [['talvez', 'd', 'k', 's'], ({ result }) => {
      assert.match(result.stderr, /-meu agente/);
      assert.match(result.stderr, /\+name: zn-dev/);
    }],
    [['n', 's'], ({ read, files }) => {
      assert.equal(read('.claude/agents/zn-dev.md'), 'meu agente\n');
      assert.match(read('.zhinan/incoming/.claude/agents/zn-dev.md'), /name: zn-dev/);
      assert.deepEqual(files.filter((p) => p.startsWith('.claude/agents/') && !p.endsWith('/')), ['.claude/agents/zn-dev.md']);
    }],
    [['b', 's'], ({ read, files }) => {
      assert.match(read('.claude/agents/zn-dev.md'), /name: zn-dev/);
      assert.equal(read(files.find((p) => p.startsWith('.zhinan/backup/') && p.endsWith('zn-dev.md'))), 'meu agente\n');
    }],
  ]) {
    const context = setup(t);
    writeFiles(context.project, { '.claude/agents/zn-dev.md': 'meu agente\n' });
    const result = await context.install(['agents'], 'v1', { answers: [...answers] });
    assert.equal(result.code, 0, result.stderr);
    check({ ...context, result, files: Object.keys(snapshot(context.project)) });
  }
});

test('flag prevalece sobre o skip do scope; skip do manifesto resolve em CI', async (t) => {
  const manifest = baseManifest();
  manifest.scopes.docs.onConflict = 'skip';
  const files = { ...baseFiles(), 'kit.json': JSON.stringify(manifest) };
  const skipped = setup(t, files);
  writeFiles(skipped.project, { '.zhinan/docs/standards/README.md': 'meu\n' });
  assert.equal((await skipped.install(['docs', '--yes'])).code, 0);
  assert.equal(skipped.read('.zhinan/docs/standards/README.md'), 'meu\n');
  assert.equal(skipped.lock().scopes.docs.files['.zhinan/docs/standards/README.md'].origin, 'kept');

  const replaced = setup(t, files);
  writeFiles(replaced.project, { '.zhinan/docs/standards/README.md': 'meu\n' });
  await replaced.install(['docs', '--yes', '--on-conflict=backup']);
  assert.equal(replaced.read('.zhinan/docs/standards/README.md'), '# Padrões v1\n');
});

test('conflito ask sem terminal falha, lista os arquivos e não grava', async (t) => {
  const { install, project } = setup(t);
  writeFiles(project, { '.claude/agents/zn-dev.md': 'meu\n' });
  const before = snapshot(project);
  for (const extra of [[], ['--on-conflict=ask']]) {
    const result = await install(['agents', '--yes', ...extra]);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /conflitos sem decisão[\s\S]+zn-dev\.md/);
  }
  assert.deepEqual(snapshot(project), before);
});

test('lock descreve a instalação e não contém credenciais', async (t) => {
  const { repo, project, lock } = setup(t);
  const source = 'https://usuario:senha-ficticia@example.invalid/kit.git';
  const env = { ...process.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `url.${repo.dir}.insteadOf`, GIT_CONFIG_VALUE_0: source };
  const result = await zhinan(project, ['install', 'agents', '--yes'], { ...originAt(source), gitOptions: { env } });
  assert.equal(result.code, 0, result.stderr);
  const { agents } = lock().scopes;
  assert.equal(agents.source, 'https://example.invalid/kit.git');
  assert.deepEqual([agents.ref, agents.commit, agents.version, agents.requires], ['v1', repo.commit, '1.0.0', ['docs']]);
  assert.match(agents.files['.claude/agents/zn-dev.md'].hash, /^sha256-/);
  assert.equal(agents.files['.claude/agents/zn-dev.md'].origin, 'installed');
  assert.doesNotMatch(JSON.stringify(lock()) + result.stderr + result.stdout, /senha-ficticia/);
});

test('lock corrompido ou com caminho proibido impede a escrita', async (t) => {
  for (const content of ['{', JSON.stringify({ schema: 1, available: [], scopes: { docs: { source: '', ref: '', version: '', commit: 'a'.repeat(40), requires: [], fragment: null, files: { '../x': {} } } } })]) {
    const { install, project } = setup(t);
    writeFiles(project, { '.zhinan/lock.json': content });
    const before = snapshot(project);
    assert.match((await install(['docs', '--yes'])).stderr, /lock\.json inválido/);
    assert.deepEqual(snapshot(project), before);
  }
});

test('falha no meio restaura o projeto e o lock', async (t) => {
  const { install, project, releaseV2 } = setup(t);
  await install(['docs', '--yes']);
  releaseV2();
  const before = snapshot(project);
  const result = await install(['agents', '--yes'], 'v2', {
    beforeWrite: (path) => {
      if (path === '.zhinan/lock.json') throw new Error('falha simulada');
    },
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /restaurado/);
  assert.deepEqual(snapshot(project), before);
});

test('árvore suja é recusada, --plan avisa e --allow-dirty libera', async (t) => {
  const { install, project } = setup(t);
  const git = initGit(project);
  writeFiles(project, { 'rascunho.txt': 'x' });
  const before = snapshot(project);
  const refused = await install(['docs', '--yes']);
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /--allow-dirty/);
  assert.match((await install(['docs', '--plan'])).stderr, /aviso: há alterações/);
  assert.deepEqual(snapshot(project), before);
  assert.equal((await install(['docs', '--yes', '--allow-dirty'])).code, 0);
  const status = git('status', '--porcelain', '--untracked-files=all');
  // A pasta .zhinan/ inteira fica fora do git; só o .gitignore criado aparece.
  assert.match(status, /\.gitignore/);
  assert.doesNotMatch(status, /\.zhinan|incoming|backup/);
});

test('destino sem git: avisa e instala', async (t) => {
  const { install } = setup(t);
  const result = await install(['docs', '--yes']);
  assert.equal(result.code, 0);
  assert.match(result.stderr, /não é um repositório git/);
});

test('claude-md: cria, recompõe com scope instalado depois e preserva o restante', async (t) => {
  const { install, read } = setup(t);
  const created = await install(['docs', 'claude-md', '--yes']);
  assert.equal(created.code, 0, created.stderr);
  assert.equal(created.stdout, '');
  assert.equal(read('CLAUDE.md'), `${BEGIN}\n## Padrões\n@.zhinan/docs/standards/README.md\n<!-- zhinan:end -->\n`);
  const later = await install(['commands', '--yes']);
  assert.equal(later.stdout, '');
  assert.match(read('CLAUDE.md'), /@\.zhinan\/docs\/standards\/README\.md\n\n## Fluxo/);
});

test('claude-md: acrescenta ao final; bloco editado é preservado e vai para incoming', async (t) => {
  const { install, project, read } = setup(t);
  writeFiles(project, { 'CLAUDE.md': '# meu projeto\n' });
  await install(['docs', 'claude-md', '--yes']);
  assert.ok(read('CLAUDE.md').startsWith(`# meu projeto\n\n${BEGIN}\n`));
  const edited = read('CLAUDE.md').replace('## Padrões', '## Meus padrões');
  writeFiles(project, { 'CLAUDE.md': edited });
  const result = await install(['commands', '--yes']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(read('CLAUDE.md'), edited);
  assert.match(read('.zhinan/incoming/CLAUDE.md'), /## Fluxo/);
  await install(['commands', '--yes', '--on-conflict=backup']);
  assert.match(read('CLAUDE.md'), /^# meu projeto\n\n<!-- zhinan:begin -->\n## Padrões/);
});

test('claude-md: marcadores inconsistentes não deixam gravar nada', async (t) => {
  const { install, project } = setup(t);
  writeFiles(project, { 'CLAUDE.md': `${BEGIN}\nsem fim\n` });
  const before = snapshot(project);
  assert.match((await install(['docs', 'claude-md', '--yes'])).stderr, /marcadores/);
  assert.deepEqual(snapshot(project), before);
});

test('--json: stdout é um JSON válido, sem perguntas, e exige --yes ou --plan', async (t) => {
  const { install, project } = setup(t);
  writeFiles(project, { '.zhinan/docs/standards/README.md': 'meu\n' });
  const refused = await install(['docs', '--json']);
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /--json exige/);
  const plan = JSON.parse((await install(['docs', '--plan', '--json'])).stdout);
  assert.equal(plan.status, 'plan');
  const result = await install(['docs', 'agents', '--yes', '--on-conflict=skip', '--json'], 'v1', { answers: [] });
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(result.questions, []);
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.status, 'applied');
  assert.ok(parsed.files.some((file) => file.path === '.zhinan/docs/standards/README.md' && file.action === 'manter'));
  assert.match(parsed.claude, /## Padrões/);
});

test('status: sem lock; depois intacto, editado, ausente, mantido e não instalado, sem a fonte', async (t) => {
  const { install, project, repo } = setup(t);
  assert.match((await zhinan(project, ['status'])).stdout, /nada foi instalado/);
  writeFiles(project, { '.claude/agents/zn-dev.md': 'meu\n' });
  await install(['agents', 'claude-md', '--yes', '--on-conflict=skip']);
  assert.match((await zhinan(project, ['status'])).stdout, /docs\s+1\.0\.0\s+intacto/);
  writeFiles(project, { '.zhinan/docs/standards/README.md': 'editado\n' });
  rmSync(join(project, '.zhinan/docs/standards/codigo.md'));
  rmSync(repo.dir, { recursive: true });
  const { stdout } = await zhinan(project, ['status']);
  assert.match(stdout, /docs\s+1\.0\.0\s+1 editado\(s\) por você, 1 ausente\(s\)/);
  assert.match(stdout, /agents\s+1\.0\.0\s+1 mantido\(s\) do projeto/);
  assert.match(stdout, /commands\s+-\s+não instalado/);
  assert.match(stdout, /claude-md\s+1\.0\.0\s+intacto/);
});

test('pergunta lê várias linhas da mesma entrada e devolve null no fim', async () => {
  const input = new PassThrough();
  const prompter = createPrompter(input, new PassThrough());
  input.end('d\ns\n');
  assert.equal(await prompter.ask('? '), 'd');
  assert.equal(await prompter.ask('? '), 's');
  assert.equal(await prompter.ask('? '), null);
  prompter.close();
});
