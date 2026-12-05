import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SourceError } from '../domain/errors.js';
import { MAX_FILES, MAX_FILE_BYTES } from '../domain/limits.js';
import { parseRef, parseSource } from '../domain/source.js';
import { redactCredentials, sanitizeText } from '../domain/text.js';
import { runGit } from './git.js';

const REGULAR_MODES = new Set(['100644', '100755']);
const SYMLINK_MODE = '120000';
const TREE_ENTRY = /^(\d{6}) (\w+) ([0-9a-f]+) +(\d+|-)\t([\s\S]+)$/;

const clean = (text) => redactCredentials(sanitizeText(text)).trim();

/**
 * Obtém o kit sem checkout e entrega um leitor a `use`. O repositório temporário
 * é removido ao final, inclusive em erro.
 */
export async function withKitSource({ source, ref, cwd, tmpRoot = tmpdir(), ...gitOptions }, use) {
  const parsedSource = parseSource(source);
  const parsedRef = parseRef(ref);
  const url = parsedSource.kind === 'path' ? resolve(cwd, parsedSource.value) : parsedSource.value;
  const recordedSource = redactCredentials(url);

  const dir = await mkdtemp(join(tmpRoot, 'zhinan-src-'));
  try {
    let ssh;
    const git = async (args, failure) => {
      const result = await runGit(args, { ...gitOptions, ssh, cwd: dir });
      if (result.code !== 0) {
        const detail = clean(result.stderr.split(url).join(recordedSource));
        throw new SourceError(`${failure}${detail ? `: ${detail}` : ''}`);
      }
      return result.stdout;
    };

    await git(['init', '--quiet', '--bare', '--template=', '.'], 'não foi possível preparar o repositório temporário');
    // O repositório temporário não tem configuração local: vale só a do usuário (SEC-010).
    const setting = async (key) => {
      const result = await runGit(['config', '--get', key], { ...gitOptions, cwd: dir });
      return result.stdout.toString('utf8').trim() || undefined;
    };
    ssh = { sshCommand: await setting('core.sshCommand'), sshVariant: await setting('ssh.variant') };
    const what = parsedRef.kind === 'tag' ? `a tag ${parsedRef.value}` : `o commit ${parsedRef.value}`;
    await git(
      ['fetch', '--quiet', '--depth=1', '--no-tags', '--no-recurse-submodules', '--', url, parsedRef.refspec],
      `não foi possível obter ${what} de ${recordedSource}`,
    );
    const commit = (await git(['rev-parse', '--verify', 'FETCH_HEAD^{commit}'], 'a referência não aponta para um commit'))
      .toString()
      .trim();

    return await use({ ...createReader(git, commit), commit, source: recordedSource, ref: parsedRef.value });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function createReader(git, commit) {
  const list = async (path) => {
    const output = await git(
      ['--literal-pathspecs', 'ls-tree', '-r', '-z', '--long', '--full-tree', commit, '--', path],
      'não foi possível listar o kit',
    );
    return output
      .toString('utf8')
      .split('\0')
      .filter(Boolean)
      .map((line) => {
        const [, mode, type, object, size, name] = TREE_ENTRY.exec(line);
        return { mode, type, object, size: Number(size), path: name };
      });
  };

  const assertReadable = ({ mode, type, size, path }) => {
    const shown = sanitizeText(path);
    if (mode === SYMLINK_MODE) throw new SourceError(`o kit contém um link simbólico: ${shown}`);
    if (type !== 'blob' || !REGULAR_MODES.has(mode)) throw new SourceError(`o kit contém um item não suportado: ${shown}`);
    if (size > MAX_FILE_BYTES) throw new SourceError(`arquivo acima do limite de ${MAX_FILE_BYTES} bytes: ${shown}`);
  };

  const read = (entry) => git(['cat-file', 'blob', entry.object], 'não foi possível ler o kit');

  return {
    /** Conteúdo de um arquivo do kit, ou null se não existir. */
    async readFile(path) {
      const entry = (await list(path)).find((item) => item.path === path);
      if (!entry) return null;
      assertReadable(entry);
      return read(entry);
    },

    /** Arquivos sob os caminhos declarados, validados antes de qualquer leitura. */
    async readTree(paths) {
      const entries = new Map();
      for (const path of paths) {
        const found = await list(path);
        if (found.length === 0) throw new SourceError(`caminho declarado não existe no kit: ${path}`);
        for (const entry of found) entries.set(entry.path, entry);
        if (entries.size > MAX_FILES) throw new SourceError(`o kit excede o limite de ${MAX_FILES} arquivos`);
      }
      entries.forEach(assertReadable);
      const files = [];
      for (const entry of entries.values()) files.push({ path: entry.path, content: await read(entry) });
      return files;
    },
  };
}
