import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { run } from '../../src/cli/main.js';

// Dados fictícios usados pelos testes (COD-026).
export const baseManifest = () => ({
  schema: 1,
  version: '1.0.0',
  scopes: {
    docs: { description: 'Padrões', paths: ['.zhinan/docs/standards'], claude: 'claude/docs.md' },
    agents: { description: 'Agentes', paths: ['.claude/agents'], requires: ['docs'] },
    commands: { description: 'Comando', paths: ['.claude/commands/zn-ticket.md'], requires: ['agents'], claude: 'claude/commands.md' },
    'claude-md': { description: 'Bloco', type: 'claude-block' },
  },
});

export const baseFiles = () => ({
  'kit.json': JSON.stringify(baseManifest()),
  'claude/docs.md': '## Padrões\n@.zhinan/docs/standards/README.md\n',
  'claude/commands.md': '## Fluxo\nUse `/zn-ticket`.\n',
  '.zhinan/docs/standards/README.md': '# Padrões v1\n',
  '.zhinan/docs/standards/codigo.md': '# Código v1\n',
  '.claude/agents/zn-dev.md': '---\nname: zn-dev\n---\n',
  '.claude/commands/zn-ticket.md': '# ticket\n',
});

const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=Teste', '-c', 'user.email=teste@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
  }).trim();

export const tempDir = (t, prefix = 'zhinan-test-') => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

export const writeFiles = (dir, files) => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
};

/**
 * Kit em um diretório temporário (COD-024), com uma subpasta por versão publicada.
 * `release` cria a próxima a partir da última.
 */
export function createKitRepo(t, files = baseFiles(), tag = 'v1') {
  const dir = tempDir(t, 'zhinan-kit-');
  let latest = null;
  const release = (changes, name, { links = {}, remove = [] } = {}) => {
    const root = join(dir, name);
    if (latest !== null) cpSync(latest, root, { recursive: true, verbatimSymlinks: true });
    // Remove antes de gravar: numa troca só de maiúsculas os dois nomes podem ser o mesmo arquivo.
    for (const path of remove) rmSync(join(root, path));
    writeFiles(root, changes);
    for (const [path, target] of Object.entries(links)) symlinkSync(target, join(root, path));
    latest = root;
    return root;
  };
  release(files, tag);
  return { dir, release, root: (name = tag) => join(dir, name) };
}

/** Conteúdo de todos os arquivos de um diretório, ignorando `.git`. */
export function snapshot(dir, prefix = '') {
  const result = {};
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(result, { [`${path}/`]: '' }, snapshot(dir, path));
    else if (entry.isSymbolicLink()) result[path] = `-> ${readlinkSync(join(dir, path))}`;
    else result[path] = readFileSync(join(dir, path), 'utf8');
  }
  return result;
}

export const initGit = (dir) => {
  git(dir, 'init', '--quiet', '--initial-branch=main');
  return (...args) => git(dir, ...args);
};

/** Kit local injetado no lugar do que vem no pacote. */
export const originAt = (dir, version = 'v1') => ({ kitRoot: join(dir, version) });

/** Executa a CLI no próprio processo, com respostas simuladas para as perguntas. */
export async function zhinan(cwd, argv, { answers, ...io } = {}) {
  const out = [];
  const err = [];
  const questions = [];
  const code = await run(argv, {
    cwd,
    stdout: { write: (text) => out.push(text) },
    stderr: { write: (text) => err.push(text) },
    interactive: answers !== undefined,
    ask: async (question) => {
      questions.push(question);
      return answers.length > 0 ? answers.shift() : null;
    },
    ...io,
  });
  return { code, stdout: out.join(''), stderr: err.join(''), questions };
}
