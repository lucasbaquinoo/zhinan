import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DestinationError } from '../domain/errors.js';
import { LOCK_PATH, emptyLock, parseLock } from '../domain/lock.js';
import { redactCredentials, sanitizeText } from '../domain/text.js';
import { runGit } from './git.js';

const statOrNull = async (path) => {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new DestinationError(`não foi possível acessar ${sanitizeText(path)}: ${error.code}`);
  }
};

/** Recusa links simbólicos em qualquer parte do caminho abaixo da raiz (SEC-010). */
export async function inspectPath(root, path) {
  const segments = path.split('/');
  let current = root;
  for (const [index, segment] of segments.entries()) {
    current = join(current, segment);
    const stats = await statOrNull(current);
    if (stats === null) return null;
    const shown = segments.slice(0, index + 1).join('/');
    const last = index === segments.length - 1;
    if (stats.isSymbolicLink()) throw new DestinationError(`link simbólico no destino: ${shown}`);
    if (!last && !stats.isDirectory()) throw new DestinationError(`deveria ser um diretório: ${shown}`);
    if (last && !stats.isFile()) throw new DestinationError(`deveria ser um arquivo comum: ${shown}`);
    if (last) return stats;
  }
  return null;
}

export async function readOptional(root, path) {
  if ((await inspectPath(root, path)) === null) return null;
  try {
    return await readFile(join(root, path));
  } catch (error) {
    throw new DestinationError(`não foi possível ler ${path}: ${error.code}`);
  }
}

export async function readLock(root) {
  const content = await readOptional(root, LOCK_PATH);
  return content === null ? null : parseLock(content.toString('utf8'));
}

export const readLockOrEmpty = async (root) => (await readLock(root)) ?? emptyLock();

/** 'clean', 'dirty' ou 'none' (o destino não é um repositório git). */
export async function gitState(root, gitOptions = {}) {
  const git = (...args) => runGit(['-c', 'core.fsmonitor=false', ...args], { ...gitOptions, cwd: root });
  const fail = (result) => {
    throw new DestinationError(`não foi possível consultar o git do destino: ${redactCredentials(sanitizeText(result.stderr)).trim()}`);
  };

  const inside = await git('rev-parse', '--is-inside-work-tree');
  if (inside.code !== 0) return /not a git repository/i.test(inside.stderr) ? 'none' : fail(inside);
  if (inside.stdout.toString().trim() !== 'true') return 'none';

  const status = await git('status', '--porcelain');
  if (status.code !== 0) fail(status);
  return status.stdout.length === 0 ? 'clean' : 'dirty';
}

/** Arquivos que o git do destino já rastreia sob `path`; vazio se não houver repositório. */
export async function trackedFiles(root, path, gitOptions = {}) {
  const result = await runGit(['-c', 'core.fsmonitor=false', 'ls-files', '-z', '--', path], { ...gitOptions, cwd: root });
  if (result.code !== 0) return [];
  return result.stdout.toString('utf8').split('\0').filter(Boolean);
}

const sameInode = (first, second) => first.dev === second.dev && first.ino === second.ino;

/**
 * `next` pode ser o arquivo `previous` com outro nome: é o mesmo arquivo (sistemas que
 * ignoram maiúsculas) ou só o antigo existe (sistemas que as distinguem).
 */
export async function canRename(root, previous, next) {
  const [before, after] = await Promise.all([inspectPath(root, previous), inspectPath(root, next)]);
  return Boolean(before) && (!after || sameInode(before, after));
}

/** `path` existe e não é o mesmo arquivo que `other`. */
export async function isSeparateFile(root, path, other) {
  const [own, theirs] = await Promise.all([inspectPath(root, path), inspectPath(root, other)]);
  return Boolean(own) && !(theirs && sameInode(own, theirs));
}
