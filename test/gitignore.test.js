import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { ensureIgnored } from '../src/domain/gitignore.js';
import { baseFiles, baseManifest, setup } from './support/ciclo.js';
import { initGit, tempDir, writeFiles } from './support/fixtures.js';

const text = (buffer) => buffer?.toString('utf8') ?? null;
const ensure = (content) => text(ensureIgnored(content === null ? null : Buffer.from(content)));

test('gitignore: sem arquivo, cria somente com .zhinan/', () => {
  assert.equal(ensure(null), '.zhinan/\n');
});

test('gitignore: com arquivo, acrescenta ao final e preserva o conteúdo', () => {
  assert.equal(ensure('node_modules/\n*.log\n'), 'node_modules/\n*.log\n.zhinan/\n');
});

test('gitignore: sem quebra de linha no fim, não cola a linha na última', () => {
  assert.equal(ensure('node_modules/'), 'node_modules/\n.zhinan/\n');
});

test('gitignore: arquivo vazio recebe somente a linha', () => {
  assert.equal(ensure(''), '.zhinan/\n');
});

test('gitignore: CRLF é preservado', () => {
  assert.equal(ensure('a\r\nb\r\n'), 'a\r\nb\r\n.zhinan/\r\n');
  assert.equal(ensure('a\r\nb'), 'a\r\nb\r\n.zhinan/\r\n');
});

for (const present of ['.zhinan', '.zhinan/', '/.zhinan', '/.zhinan/', '.zhinan/  ', '.zhinan/\r']) {
  test(`gitignore: ${JSON.stringify(present)} já presente não altera o arquivo`, () => {
    assert.equal(ensureIgnored(Buffer.from(`a\n${present}\nb\n`)), null);
  });
}

test('gitignore: BOM na primeira linha não esconde a entrada', () => {
  assert.equal(ensureIgnored(Buffer.from('﻿.zhinan/\n')), null);
});

for (const absent of ['# .zhinan/\n', '!.zhinan/\n', '.zhinan/docs\n', 'x.zhinan/\n', '.zhinan-old/\n', 'sub/.zhinan/\n']) {
  test(`gitignore: ${JSON.stringify(absent)} não conta como ignorada`, () => {
    assert.equal(text(ensureIgnored(Buffer.from(absent))).endsWith('.zhinan/\n'), true);
  });
}

test('gitignore: bytes que não são UTF-8 passam intactos', () => {
  const original = Buffer.from([0x61, 0xff, 0xfe, 0x0a]);
  const next = ensureIgnored(original);
  assert.deepEqual([...next.subarray(0, 4)], [...original]);
  assert.equal(text(next.subarray(4)), '.zhinan/\n');
});

test('gitignore: é idempotente', () => {
  const once = ensureIgnored(Buffer.from('a\n'));
  assert.equal(ensureIgnored(once), null);
});

test('gitignore: install cria o arquivo quando não existe e o plano o lista', async (t) => {
  const kit = setup(t);
  const plan = await kit.run(['install', 'docs', '--plan']);
  assert.match(plan.stderr, /gitignore\s+novo\s+instalar\s+\.gitignore/);
  assert.equal(kit.read('.gitignore'), undefined);

  await kit.install('docs');
  assert.equal(kit.read('.gitignore'), '.zhinan/\n');
});

test('gitignore: install acrescenta ao existente sem tocar no resto e guarda backup', async (t) => {
  const kit = setup(t);
  kit.write({ '.gitignore': 'node_modules/\n' });
  const plan = await kit.run(['install', 'docs', '--plan']);
  assert.match(plan.stderr, /gitignore\s+do projeto\s+atualizar\s+\.gitignore/);
  assert.equal(kit.read('.gitignore'), 'node_modules/\n');

  const result = await kit.run(['install', 'docs', '--yes']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(kit.read('.gitignore'), 'node_modules/\n.zhinan/\n');
  const backup = Object.keys(kit.snapshot()).find((path) => path.startsWith('.zhinan/backup/') && path.endsWith('/.gitignore'));
  assert.equal(kit.read(backup), 'node_modules/\n');
});

test('gitignore: instalação repetida não duplica a linha nem regrava o arquivo', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  await kit.install('docs');
  await kit.install('agents');
  assert.equal(kit.read('.gitignore'), '.zhinan/\n');
});

test('gitignore: reinstalação sem outras mudanças corrige um .gitignore editado', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.write({ '.gitignore': 'node_modules/\n' });
  await kit.install('docs');
  assert.equal(kit.read('.gitignore'), 'node_modules/\n.zhinan/\n');
});

test('gitignore: update também garante a linha', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  kit.write({ '.gitignore': 'x\n' });
  kit.releaseV2();
  assert.equal((await kit.update(['--yes'])).code, 0);
  assert.equal(kit.read('.gitignore'), 'x\n.zhinan/\n');
});

test('gitignore: --plan não cria nem altera o arquivo', async (t) => {
  const kit = setup(t);
  await kit.run(['install', 'docs', '--plan']);
  assert.deepEqual(kit.snapshot(), {});
});

test('gitignore: remove não retira a linha', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  assert.equal((await kit.run(['remove', 'docs', '--yes'])).code, 0);
  assert.equal(kit.read('.gitignore'), '.zhinan/\n');
});

test('gitignore: recusa feita no plano não cria o arquivo', async (t) => {
  const kit = setup(t);
  const result = await kit.run(['install', 'docs'], { answers: ['n'] });
  assert.equal(result.code, 1);
  assert.deepEqual(kit.snapshot(), {});
});

test('gitignore: falha na aplicação restaura o .gitignore existente', async (t) => {
  const kit = setup(t);
  kit.write({ '.gitignore': 'node_modules/\n' });
  const before = kit.snapshot();
  let calls = 0;
  const beforeWrite = () => {
    if (++calls === 3) throw Object.assign(new Error('falha simulada'), { code: 'EIO' });
  };

  const result = await kit.run(['install', 'docs', '--yes'], { beforeWrite });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /restaurado/);
  assert.deepEqual(kit.snapshot(), before);
});

test('gitignore: falha na aplicação remove o .gitignore que a CLI criou', async (t) => {
  const kit = setup(t);
  let calls = 0;
  const beforeWrite = () => {
    if (++calls === 3) throw Object.assign(new Error('falha simulada'), { code: 'EIO' });
  };

  const result = await kit.run(['install', 'docs', '--yes'], { beforeWrite });

  assert.equal(result.code, 1);
  assert.deepEqual(kit.snapshot(), {});
});

test('gitignore: link simbólico no .gitignore aborta sem gravar', async (t) => {
  const kit = setup(t);
  symlinkSync(tempDir(t), join(kit.project, '.gitignore'));
  const before = kit.snapshot();

  const result = await kit.run(['install', 'docs', '--yes']);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /link simbólico|arquivo comum/);
  assert.deepEqual(kit.snapshot(), before);
});

test('gitignore: o plano aparece no --json', async (t) => {
  const kit = setup(t);
  const result = JSON.parse((await kit.run(['install', 'docs', '--plan', '--json'])).stdout);
  const file = result.files.find((item) => item.path === '.gitignore');
  assert.deepEqual([file.scope, file.state, file.action], ['gitignore', 'novo', 'instalar']);
});

test('gitignore: após install, git status não lista nada dentro de .zhinan/', async (t) => {
  const kit = setup(t, { ...baseFiles(), 'kit.json': JSON.stringify(withJira()), ...jiraFiles() });
  const git = initGit(kit.project);
  git('commit', '--quiet', '--allow-empty', '-m', 'inicio');

  const result = await kit.run(['install', 'docs', 'jira', '--yes']);

  assert.equal(result.code, 0, result.stderr);
  const status = git('status', '--porcelain', '--untracked-files=all');
  assert.doesNotMatch(status, /\.zhinan/);
  assert.match(status, /\.gitignore/);
  assert.ok(existsSync(join(kit.project, '.zhinan/jira.json')));
  assert.ok(existsSync(join(kit.project, '.zhinan/lock.json')));
  assert.ok(existsSync(join(kit.project, '.zhinan/docs/standards/README.md')));
});

test('gitignore: avisa quando o git já rastreia arquivos de .zhinan/', async (t) => {
  const kit = setup(t);
  const git = initGit(kit.project);
  writeFiles(kit.project, { '.zhinan/rastreado.txt': 'x' });
  git('add', '-f', '.zhinan/rastreado.txt');
  git('commit', '--quiet', '-m', 'rastreado');

  const result = await kit.run(['install', 'docs', '--plan']);

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /já rastreia arquivos em \.zhinan\/ \(ex\.: \.zhinan\/rastreado\.txt\).*git rm -r --cached \.zhinan/);
});

test('gitignore: sem arquivos rastreados em .zhinan/ não há aviso', async (t) => {
  const kit = setup(t);
  initGit(kit.project);
  const result = await kit.run(['install', 'docs', '--plan']);
  assert.doesNotMatch(result.stderr, /já rastreia/);
});

function withJira() {
  const manifest = baseManifest();
  manifest.scopes.jira = {
    description: 'Jira por API',
    paths: ['.claude/scripts/zn-jira.mjs'],
    userConfig: { from: 'claude/jira.template.json', to: '.zhinan/jira.json' },
  };
  return manifest;
}

const jiraFiles = () => ({
  '.claude/scripts/zn-jira.mjs': '// script\n',
  'claude/jira.template.json': JSON.stringify({ url: '<https://exemplo.invalid>', token: '<token>' }),
});
