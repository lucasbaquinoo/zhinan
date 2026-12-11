import { lstat, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { SourceError } from '../domain/errors.js';
import { MAX_FILES, MAX_FILE_BYTES } from '../domain/limits.js';
import { assertSafeRelativePath } from '../domain/paths.js';
import { sanitizeText } from '../domain/text.js';

// Criado pelo macOS em um clone; o npm nunca o publica.
const IGNORED = new Set(['.DS_Store']);

const statOrNull = async (path, shown) => {
  try {
    return await lstat(path);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null;
    throw new SourceError(`não foi possível ler o kit: ${shown} (${error.code})`);
  }
};

const refuseLink = (stats, shown) => {
  if (stats.isSymbolicLink()) throw new SourceError(`o kit contém um link simbólico: ${shown}`);
};

const assertCount = (files) => {
  if (files.size > MAX_FILES) throw new SourceError(`o kit excede o limite de ${MAX_FILES} arquivos`);
};

/** Leitor do kit incluído no pacote. Nada fora de `root` é lido e nenhum link é seguido (SEC-010, SEC-014). */
export function createKitReader(root) {
  /** Estado de um caminho do kit, ou null se não existir. */
  const locate = async (path) => {
    const segments = assertSafeRelativePath(path).split('/');
    let stats = null;
    for (let index = 0; index < segments.length; index += 1) {
      const shown = sanitizeText(segments.slice(0, index + 1).join('/'));
      stats = await statOrNull(join(root, ...segments.slice(0, index + 1)), shown);
      if (stats === null) return null;
      refuseLink(stats, shown);
    }
    return stats;
  };

  const assertReadable = (stats, path) => {
    const shown = sanitizeText(path);
    refuseLink(stats, shown);
    if (!stats.isFile()) throw new SourceError(`o kit contém um item não suportado: ${shown}`);
    if (stats.size > MAX_FILE_BYTES) throw new SourceError(`arquivo acima do limite de ${MAX_FILE_BYTES} bytes: ${shown}`);
  };

  const read = async (path) => {
    try {
      return await readFile(join(root, path));
    } catch (error) {
      throw new SourceError(`não foi possível ler o kit: ${sanitizeText(path)} (${error.code})`);
    }
  };

  /** Acrescenta a `found` os arquivos em `path`, validando cada um. */
  const collect = async (path, stats, found) => {
    if (!stats.isDirectory()) {
      assertReadable(stats, path);
      found.add(path);
      assertCount(found);
      return;
    }
    for (const name of (await readdir(join(root, path))).filter((entry) => !IGNORED.has(entry)).sort()) {
      const child = `${path}/${name}`;
      const childStats = await statOrNull(join(root, child), sanitizeText(child));
      refuseLink(childStats, sanitizeText(child));
      await collect(child, childStats, found);
    }
  };

  return {
    /** Conteúdo de um arquivo do kit, ou null se não existir. */
    async readFile(path) {
      const stats = await locate(path);
      if (stats === null || stats.isDirectory()) return null;
      assertReadable(stats, path);
      return read(path);
    },

    /** Arquivos sob os caminhos declarados, validados antes de qualquer leitura. */
    async readTree(paths) {
      const found = new Set();
      for (const path of paths) {
        const stats = await locate(path);
        const own = new Set();
        if (stats !== null) await collect(path, stats, own);
        if (own.size === 0) throw new SourceError(`caminho declarado não existe no kit: ${path}`);
        for (const file of own) found.add(file);
        assertCount(found);
      }
      const files = [];
      for (const path of found) files.push({ path, content: await read(path) });
      return files;
    },
  };
}
