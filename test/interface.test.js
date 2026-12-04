import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bannerLines } from '../src/cli/banner.js';
import { createProgress } from '../src/cli/progress.js';
import { createRichPresenter } from '../src/cli/rich.js';
import { initialSelection, markedScopes, reduceSelection, renderSelection } from '../src/cli/select.js';
import { createTheme, detectStyle } from '../src/cli/style.js';
import { guardTerminal } from '../src/cli/terminal.js';
import { parseManifest } from '../src/domain/manifest.js';
import { ACTIONS, STATES } from '../src/domain/plan.js';
import { baseFiles, baseManifest, setup } from './support/ciclo.js';
import { HIDE_CURSOR, KEYS, SHOW_CURSOR, UTF8, fakeKeyboard, fakeProcess, fakeTerminal, hasColor, strip } from './support/terminal.js';

const BIN = fileURLToPath(new URL('../bin/zhinan.js', import.meta.url));
const NON_ASCII_DRAWING = /[^\u0000-\u007FÀ-ÿ]/u;
const scopes = parseManifest(JSON.stringify(baseManifest())).scopes;
const theme = (columns = 80, env = UTF8, plain = false) => createTheme(detectStyle({ stream: { isTTY: true, columns }, env, plain }));

/** Executa a CLI como se stdout e stderr fossem terminais. */
async function onTerminal(kit, argv, { env = UTF8, columns = 80, stderr = fakeTerminal(columns), answers, ...io } = {}) {
  const stdout = fakeTerminal(columns);
  const proc = fakeProcess();
  const result = await kit.run(argv, { answers, stdout, stderr, env, proc, interactive: true, ...io });
  return { ...result, stdout: stdout.text(), stderr: stderr.text(), proc };
}

test('renderizador: cada combinação de terminal, --plain, NO_COLOR, largura e locale', () => {
  const detect = (stream, env, plain) => detectStyle({ stream, env, plain });
  const tty = { isTTY: true, columns: 100 };
  const rich = { rich: true, color: true, unicode: true, columns: 100, narrow: false };
  assert.deepEqual(detect(tty, UTF8), rich);
  assert.deepEqual(detect(tty, { ...UTF8, NO_COLOR: '1' }), { ...rich, color: false });
  assert.deepEqual(detect(tty, { ...UTF8, NO_COLOR: '' }), { ...rich, color: false });
  assert.deepEqual(detect(tty, {}), { ...rich, unicode: false });
  assert.deepEqual(detect(tty, { LANG: 'C' }), { ...rich, unicode: false });
  assert.deepEqual(detect(tty, { LC_ALL: 'C', LANG: 'pt_BR.UTF-8' }), { ...rich, unicode: false });
  assert.deepEqual(detect(tty, { LC_CTYPE: 'en_US.utf8' }), rich);
  assert.equal(detect({ isTTY: true, columns: 59 }, UTF8).narrow, true);
  assert.equal(detect({ isTTY: true, columns: 60 }, UTF8).narrow, false);
  assert.equal(detect({ isTTY: true }, UTF8).columns, 80);
  for (const style of [detect(tty, UTF8, true), detect({}, UTF8), detect(tty, { ...UTF8, TERM: 'dumb' })]) {
    assert.deepEqual([style.rich, style.color, style.unicode], [false, false, false]);
  }
});

test('caixa: cabe na largura, quebra linhas longas e deixa largura dupla do lado de fora', () => {
  for (const columns of [40, 80]) {
    const lines = theme(columns).box('conflito', ['docs/'.padEnd(120, 'x'), 'docs/指南.md', 'curta']);
    assert.equal(lines[0], 'docs/指南.md');
    const framed = lines.slice(1);
    assert.equal(new Set(framed.map((line) => [...line].length)).size, 1, 'bordas alinhadas');
    assert.ok(framed.every((line) => [...line].length <= columns));
    assert.equal(framed.join('').split('x').length - 1, 115, 'nada é truncado');
  }
});

test('caixa: quebra frases entre palavras', () => {
  const lines = theme(30).box('', ['backup    nenhum (nada foi substituído)']);
  assert.ok(lines.some((line) => /│ substituído\)\s+│/.test(line)), lines.join('\n'));
});

test('cores: presentes no terminal e ausentes com NO_COLOR, mantendo o desenho', () => {
  assert.ok(hasColor(theme().paint('red', 'a')));
  assert.equal(theme(80, { ...UTF8, NO_COLOR: '1' }).paint('red', 'a'), 'a');
});

test('banner: completo, em uma linha abaixo de 60 colunas e em ASCII sem Unicode', () => {
  const wide = bannerLines(theme(80, { ...UTF8, NO_COLOR: '' }));
  assert.match(wide.join('\n'), /╭─+╮[\s\S]*z h i n a n[\s\S]*╰─+╯\n 指南/);
  assert.equal(bannerLines(theme(40)).length, 1);
  assert.doesNotMatch(bannerLines(theme(80, { NO_COLOR: '1' })).join('\n'), NON_ASCII_DRAWING);
});

test('zhinan sem argumentos mostra a abertura e o uso, com código zero', async (t) => {
  const kit = setup(t);
  const rich = await onTerminal(kit, []);
  assert.equal(rich.code, 0);
  assert.match(strip(rich.stdout), /z h i n a n[\s\S]*uso: zhinan/);

  const narrow = await onTerminal(kit, [], { columns: 40 });
  assert.equal(strip(narrow.stdout).split('\n')[0], '◈ zhinan · guide your ticket home');
  assert.doesNotMatch(narrow.stdout, /z h i n a n/);

  const plain = await onTerminal(kit, ['--plain']);
  assert.match(plain.stdout, /^zhinan - guide your ticket home\n\nuso: zhinan/);
  assert.doesNotMatch(plain.stdout, /\u001B/);
});

test('o banner aparece em install e em nenhum outro comando', async (t) => {
  const kit = setup(t);
  const installed = await onTerminal(kit, ['install', 'docs', ...kit.from('v1'), '--yes']);
  assert.match(strip(installed.stderr), /z h i n a n/);
  for (const argv of [['status'], ['doctor'], ['diff'], ['list', ...kit.from('v1')], ['update', '--ref', 'v1', '--plan'], ['remove', 'docs', '--plan']]) {
    const result = await onTerminal(kit, argv, { env: { ...UTF8, PATH: process.env.PATH } });
    assert.doesNotMatch(result.stdout + result.stderr, /z h i n a n/, argv.join(' '));
  }
});

test('seleção: marcar commands marca agents e docs como dependência', () => {
  const names = [...scopes.keys()];
  let state = { ...initialSelection(), cursor: names.indexOf('commands') };
  state = reduceSelection(scopes, state, { name: 'space' });
  assert.deepEqual(markedScopes(scopes, state.chosen), ['docs', 'agents', 'commands']);
  const screen = renderSelection(scopes, state, theme(100, { ...UTF8, NO_COLOR: '1' })).join('\n');
  assert.match(screen, /◉ docs\s+\(adicionado por dependência\)/);
  assert.match(screen, /◉ agents\s+\(adicionado por dependência\)/);
  assert.match(screen, /❯ ◉ commands\s+\(requer agents\)/);

  const blocked = reduceSelection(scopes, { ...state, cursor: 0 }, { name: 'space' });
  assert.match(blocked.hint, /docs é exigido/);
  const cleared = reduceSelection(scopes, state, { name: 'space' });
  assert.deepEqual(markedScopes(scopes, cleared.chosen), []);
  assert.match(reduceSelection(scopes, cleared, { name: 'return' }).hint, /ao menos um/);
  assert.equal(reduceSelection(scopes, initialSelection(), { name: 'up' }).cursor, names.length - 1);
});

test('seleção em terminal estreito: a ajuda quebra em linhas sem perder teclas', () => {
  const screen = renderSelection(scopes, initialSelection(), theme(40, { ...UTF8, NO_COLOR: '1' }));
  assert.ok(screen.every((line) => line.length < 40));
  for (const key of ['mover', 'espaço marcar', 'enter continuar', 'esc cancelar']) assert.ok(screen.join('\n').includes(key), key);
  const marked = renderSelection(scopes, { ...initialSelection(), chosen: new Set(['commands']) }, theme(40, { ...UTF8, NO_COLOR: '1' }));
  assert.match(marked.join('\n'), /docs\s+\(dependência\)/);
});

test('install sem scopes: escolhe pelo teclado, instala com as dependências e restaura o terminal', async (t) => {
  const kit = setup(t);
  const keyboard = fakeKeyboard([KEYS.down, KEYS.down, KEYS.space, KEYS.enter]);

  const result = await onTerminal(kit, ['install', ...kit.from('v1')], { ...keyboard, answers: ['s'] });

  assert.equal(result.code, 0, result.stderr);
  assert.match(strip(result.stderr), /adicionados por dependência: docs, agents/);
  assert.deepEqual(Object.keys(kit.lock().scopes), ['docs', 'agents', 'commands']);
  assert.deepEqual(keyboard.stdin.raw, [true, false]);
  assert.ok(result.stderr.includes(HIDE_CURSOR) && result.stderr.lastIndexOf(SHOW_CURSOR) > result.stderr.lastIndexOf(HIDE_CURSOR));
  assert.equal(result.proc.listenerCount('SIGINT') + result.proc.listenerCount('exit'), 0);
});

test('seleção: Esc e Ctrl+C cancelam sem alterar nada e restauram o terminal', async (t) => {
  const kit = setup(t);
  for (const key of [KEYS.escape, KEYS.ctrlC]) {
    const keyboard = fakeKeyboard([KEYS.space, key]);
    const result = await onTerminal(kit, ['install', ...kit.from('v1')], keyboard);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /cancelado: nada foi alterado/);
    assert.deepEqual(keyboard.stdin.raw, [true, false]);
    assert.ok(result.stderr.lastIndexOf(SHOW_CURSOR) > result.stderr.lastIndexOf(HIDE_CURSOR));
    assert.deepEqual(kit.snapshot(), {});
  }
});

test('seleção: um sinal restaura o terminal', async (t) => {
  const kit = setup(t);
  const keyboard = fakeKeyboard([]);
  const proc = fakeProcess();
  const running = kit.run(['install', ...kit.from('v1')], { ...keyboard, stdout: fakeTerminal(), env: UTF8, proc, interactive: true });
  while (!keyboard.stderr.text().includes('escolha os scopes')) await new Promise((resolve) => setTimeout(resolve, 5));

  proc.emit('SIGTERM');

  assert.deepEqual(proc.killed, [[1234, 'SIGTERM']]);
  assert.deepEqual(keyboard.stdin.raw, [true, false]);
  assert.ok(keyboard.stderr.text().includes(SHOW_CURSOR));
  assert.equal((await running).code, 1);
});

test('install sem scopes: sem terminal ou com --json é erro de uso', async (t) => {
  const kit = setup(t);
  for (const argv of [['install', ...kit.from('v1')], ['install', ...kit.from('v1'), '--yes']]) {
    const result = await kit.run(argv);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /ao menos um scope[\s\S]*uso: zhinan/);
  }
  const json = await onTerminal(kit, ['install', ...kit.from('v1'), '--yes', '--json']);
  assert.equal(json.code, 1);
  assert.deepEqual(kit.snapshot(), {});
});

test('install sem scopes com --plain pergunta em uma linha, sem escapes', async (t) => {
  const kit = setup(t);
  const result = await onTerminal(kit, ['install', ...kit.from('v1'), '--plain'], { answers: ['nada', '2', 's'] });
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stderr, /scope inexistente/);
  assert.deepEqual(Object.keys(kit.lock().scopes), ['docs', 'agents']);
  assert.doesNotMatch(result.stdout + result.stderr, /\u001B/);
});

const withConflicts = (t) => {
  const kit = setup(t);
  kit.write({ 'docs/standards/README.md': 'do projeto\n', '.claude/agents/zn-dev.md': 'meu agente\n' });
  return kit;
};
const installAgents = (kit, answers, extra = []) => onTerminal(kit, ['install', 'agents', ...kit.from('v1'), ...extra], { answers });

test('plano com conflitos: lista cada arquivo e oferece continuar, resolver e cancelar', async (t) => {
  const kit = withConflicts(t);
  const before = kit.snapshot();

  const result = await installAgents(kit, ['', 'talvez', 'x']);

  const screen = strip(result.stderr);
  assert.match(screen, /plano · nada foi alterado ainda/);
  assert.match(screen, /agents\s+⚠ 1 conflito/);
  assert.doesNotMatch(screen, /\b1 novos/);
  assert.match(screen, /\+ docs\/standards\/codigo\.md/);
  assert.match(screen, /já existem no projeto\n\s+docs\/standards\/README\.md\s+não é do zhinan\n\s+\.claude\/agents\/zn-dev\.md/);
  assert.equal(result.questions.length, 3);
  assert.match(result.questions[0], /\[s\] sim.*\[r\] resolver conflitos.*\[x\] cancelar/);
  assert.equal(result.code, 1);
  assert.deepEqual(kit.snapshot(), before);
});

test('plano com conflitos: continuar mantém os arquivos do projeto sem nova pergunta', async (t) => {
  const kit = withConflicts(t);
  const result = await installAgents(kit, ['s']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.questions.length, 1);
  assert.equal(kit.read('docs/standards/README.md'), 'do projeto\n');
  assert.equal(kit.read('.claude/agents/zn-dev.md'), 'meu agente\n');
  assert.equal(kit.read('docs/standards/codigo.md'), '# Código v1\n');
});

test('plano com conflitos: resolver mostra a tela de cada um com as opções', async (t) => {
  const kit = withConflicts(t);
  const result = await installAgents(kit, ['r', 'd', 'k', 'b', 's']);
  assert.equal(result.code, 0, result.stderr);
  const screen = strip(result.stderr);
  assert.match(screen, /─ conflito · docs ─/);
  for (const option of ['[k] manter o seu (padrão)', '[d] ver diff', '[n] salvar o do kit em .zhinan/incoming', '[b] substituir, com backup']) {
    assert.ok(screen.includes(option), option);
  }
  assert.match(screen, /\+# Padrões v1/);
  assert.equal(kit.read('docs/standards/README.md'), 'do projeto\n');
  assert.match(kit.read('.claude/agents/zn-dev.md'), /name: zn-dev/);
});

test('--yes dispensa o menu do plano, mas pergunta cada conflito', async (t) => {
  const kit = withConflicts(t);
  const result = await installAgents(kit, ['n', 'k'], ['--yes']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.questions.length, 2);
  assert.ok(result.questions.every((question) => question.includes('opção')));
});

test('resultado: totais calculados, como desfazer e backup', async (t) => {
  const kit = setup(t);
  kit.write({ 'docs/standards/README.md': 'do projeto\n' });
  const result = await onTerminal(kit, ['install', 'commands', ...kit.from('v1'), '--yes', '--on-conflict=backup']);
  const screen = strip(result.stderr);
  assert.match(screen, /─ instalado ─/);
  assert.match(screen, /docs\s+2 arquivos/);
  assert.match(screen, /commands\s+1 arquivo /);
  assert.match(screen, /desfazer {2}zhinan remove commands/);
  assert.doesNotMatch(screen, /zhinan remove (docs|agents)/);
  assert.match(screen, /backup {4}\.zhinan\/backup\//);
});

test('resultado sem o comando remove indica o backup e não o sugere', () => {
  const stderr = fakeTerminal();
  const err = theme();
  const presenter = createRichPresenter({ stdout: fakeTerminal(), stderr, err, data: err, canRemove: false });
  presenter.showResult({
    verb: 'instalado',
    status: 'applied',
    kit: { resolved: ['docs'], requested: ['docs'], version: '1.0.0', manifest: { scopes } },
    items: [{ scope: 'docs', path: 'docs/a.md', state: STATES.NEW, action: ACTIONS.INSTALL }],
    backupDir: '.zhinan/backup/2026',
    snippet: null,
  });
  assert.match(strip(stderr.text()), /backup {4}\.zhinan\/backup\/2026/);
  assert.doesNotMatch(stderr.text(), /remove/);
});

const progressItems = [
  { scope: 'docs', path: 'docs/a.md', action: ACTIONS.INSTALL },
  { scope: 'agents', path: '.claude/agents/b.md', action: ACTIONS.INCOMING },
  { scope: 'agents', path: '.claude/agents/c.md', action: ACTIONS.KEEP },
];

test('bússola: a agulha gira no scope em andamento e cada concluído é marcado', async () => {
  const output = fakeTerminal();
  const proc = fakeProcess();
  const progress = createProgress(progressItems, { output, theme: theme(80, { ...UTF8, NO_COLOR: '1' }), proc, intervalMs: 5 });
  progress.at('docs/a.md');
  await new Promise((resolve) => setTimeout(resolve, 40));
  for (const needle of ['↑', '↗', '→', '↘']) assert.ok(output.text().includes(`${needle} docs`), needle);
  progress.at('.zhinan/incoming/.claude/agents/b.md');
  assert.match(strip(output.text()), /✔ docs\s+1\/1\n.*agents\s+0\/1\n$/);
  progress.succeed();
  assert.match(strip(output.text()), /✔ docs\s+1\/1\n.*✔ agents\s+1\/1\n/);
  assert.ok(output.text().endsWith(SHOW_CURSOR));
  assert.equal(proc.listenerCount('SIGINT') + proc.listenerCount('exit'), 0);
});

test('bússola: um sinal encerra a animação e restaura o cursor', async () => {
  const output = fakeTerminal();
  const proc = fakeProcess();
  createProgress(progressItems, { output, theme: theme(), proc, intervalMs: 5 });
  proc.emit('SIGINT');
  const size = output.text().length;
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(output.text().endsWith(SHOW_CURSOR));
  assert.equal(output.text().length, size, 'a animação parou');
  assert.deepEqual(proc.killed, [[1234, 'SIGINT']]);
});

test('bússola: sem nada a gravar não aparece', () => {
  assert.equal(createProgress([progressItems[2]], { output: fakeTerminal(), theme: theme(), proc: fakeProcess() }), null);
});

test('guarda do terminal restaura uma única vez, também na saída do processo', () => {
  const proc = fakeProcess();
  let restored = 0;
  const release = guardTerminal(() => (restored += 1), proc);
  proc.emit('exit');
  release();
  assert.equal(restored, 1);
});

test('falha durante o progresso encerra a animação, restaura o cursor e exibe o erro', async (t) => {
  const kit = setup(t);
  const result = await onTerminal(kit, ['install', 'agents', ...kit.from('v1'), '--yes'], {
    beforeWrite: (path) => {
      if (path.startsWith('.claude/')) throw new Error('disco cheio');
    },
  });
  assert.equal(result.code, 1);
  const screen = strip(result.stderr);
  assert.match(screen, /✖ agents\s+0\/1/);
  assert.match(screen, /✖ erro: falha ao aplicar/);
  assert.ok(result.stderr.lastIndexOf(SHOW_CURSOR) > result.stderr.lastIndexOf(HIDE_CURSOR));
  assert.ok(result.stderr.lastIndexOf(SHOW_CURSOR) < result.stderr.indexOf('falha ao aplicar'));
  assert.deepEqual(kit.snapshot(), {});
});

test('sem entrada interativa não há animação', async (t) => {
  const kit = setup(t);
  const result = await onTerminal(kit, ['install', 'docs', ...kit.from('v1'), '--yes'], { interactive: false });
  assert.equal(result.code, 0, result.stderr);
  assert.doesNotMatch(result.stderr, /aplicando/);
});

test('status, update, remove e doctor aparecem no estilo da interface', async (t) => {
  const kit = setup(t);
  await kit.install('agents');
  kit.edit('.claude/agents/zn-dev.md');
  kit.releaseV2();

  const status = await onTerminal(kit, ['status']);
  assert.match(strip(status.stdout), /agents\s+1\.0\.0\s+✎ 1 editado por você/);
  assert.match(strip(status.stdout), /docs\s+1\.0\.0\s+✔ intacto/);
  assert.match(strip(status.stdout), /commands\s+—\s+○ não instalado/);

  const update = await onTerminal(kit, ['update', '--ref', 'v2', '--yes']);
  const screen = strip(update.stderr);
  assert.match(screen, /─ atualizado ─/);
  assert.match(screen, /agents\s+1\.0\.0 → 2\.0\.0\s+0 arquivos · ✎ 1 em incoming/);
  assert.match(screen, /veja a diferença: zhinan diff agents/);
  assert.doesNotMatch(screen, /desfazer/);

  const refused = await onTerminal(kit, ['remove', 'docs', '--yes']);
  assert.match(strip(refused.stderr), /✖ erro: docs é exigido por: agents.*--cascade/);
  const removed = await onTerminal(kit, ['remove', 'docs', '--cascade', '--yes']);
  assert.match(strip(removed.stderr), /─ removido ─[\s\S]*permanecem no projeto[\s\S]*zn-dev\.md/);

  const doctor = await onTerminal(kit, ['doctor'], { env: { ...UTF8, PATH: '/nao-existe' } });
  assert.match(strip(doctor.stdout), /verificando o ambiente\n ✖ git\s+não encontrado\n ⚠ gh/);
});

test('sem Unicode: caixas, marcas, setas e banner usam somente ASCII', async (t) => {
  const kit = withConflicts(t);
  const env = { LANG: 'C', PATH: process.env.PATH };
  const outputs = [
    await onTerminal(kit, [], { env }),
    await onTerminal(kit, ['install', 'commands', ...kit.from('v1')], { env, answers: ['r', 'k', 'n', 's'] }),
    await onTerminal(kit, ['status'], { env }),
    await onTerminal(kit, ['doctor'], { env }),
    await onTerminal(kit, ['remove', 'commands', '--yes'], { env }),
  ];
  for (const { code, stdout, stderr } of outputs) {
    assert.equal(code, 0, stderr);
    assert.doesNotMatch(strip(stdout + stderr), NON_ASCII_DRAWING);
  }
  assert.match(outputs[1].stderr, /\+- conflito - docs -+\+/);
});

test('NO_COLOR em um terminal: a interface aparece sem cores', async (t) => {
  const kit = setup(t);
  const env = { ...UTF8, NO_COLOR: '1' };
  const result = await onTerminal(kit, ['install', 'docs', ...kit.from('v1'), '--yes'], { env });
  assert.match(result.stderr, /╭─ instalado/);
  assert.ok(!hasColor(result.stdout + result.stderr));
});

test('--plain em um terminal: sem cor, desenho ou animação', async (t) => {
  const kit = withConflicts(t);
  const result = await onTerminal(kit, ['install', 'agents', ...kit.from('v1'), '--plain'], { answers: ['k', 'k', 's'] });
  assert.equal(result.code, 0, result.stderr);
  assert.doesNotMatch(result.stdout + result.stderr, /\u001B|[╭╮╰╯─│❯◉○✔✖⚠✎→↘◈·]|aplicando/);
});

test('--json e claude não colocam elementos da interface no stdout', async (t) => {
  const kit = setup(t);
  const json = await onTerminal(kit, ['install', 'docs', ...kit.from('v1'), '--yes', '--json']);
  assert.equal(JSON.parse(json.stdout).status, 'applied');
  assert.doesNotMatch(json.stderr, /\u001B|aplicando/);
  const claude = await onTerminal(kit, ['claude', 'docs', ...kit.from('v1')]);
  assert.equal(claude.stdout, '## Padrões\n@docs/standards/README.md\n');
  assert.equal(claude.stderr, '');
  const snippet = await onTerminal(kit, ['install', 'commands', ...kit.from('v1'), '--yes']);
  assert.equal(snippet.stdout, '## Padrões\n@docs/standards/README.md\n\n## Fluxo\nUse `/zn-ticket`.\n');
});

test('stdout redirecionado fica sem escapes mesmo com stderr em terminal', async (t) => {
  const kit = setup(t);
  await kit.install('docs');
  const out = [];
  const stdout = { write: (text) => out.push(text) };
  await kit.run(['status'], { stdout, stderr: fakeTerminal(), env: UTF8 });
  assert.match(out.join(''), /^scope\s+versão\s+estado\ndocs\s+1\.0\.0\s+intacto/);
});

test('binário redirecionado não emite sequências de escape', (t) => {
  const kit = setup(t, baseFiles());
  const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { cwd: kit.project, encoding: 'utf8', input: '', env: { ...process.env, LANG: 'pt_BR.UTF-8', FORCE_COLOR: '1' } });
  for (const result of [run(), run('install', 'docs', ...kit.from('v1'), '--yes'), run('status'), run('doctor'), run('remove', 'docs', '--yes')]) {
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, /\u001B|╭/);
  }
});

test('texto do kit não injeta sequências na seleção', () => {
  const manifest = baseManifest();
  manifest.scopes.docs.description = 'linha\nfalsa \u001B[2J fim';
  const parsed = parseManifest(JSON.stringify(manifest)).scopes;
  const screen = renderSelection(parsed, initialSelection(), theme(100, { ...UTF8, NO_COLOR: '1' }));
  assert.ok(!screen.join('').includes('\u001B'));
  assert.ok(screen.some((line) => line.includes('linha falsa') && line.includes('fim')));
});
