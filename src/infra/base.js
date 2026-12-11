// Cópias do original instalado, nomeadas pelo próprio hash.
import { readdir, rm, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DestinationError } from '../domain/errors.js';
import { hashOf } from '../domain/hash.js';
import { inspectPath, readOptional } from './destination.js';

export const BASE_DIR = '.zhinan/base';
const COPY_NAME = /^[0-9a-f]{64}$/;

export const basePath = (hash) => `${BASE_DIR}/${hash.slice('sha256-'.length)}`;

/** Conteúdo original com esse hash, ou null se a cópia faltar ou não conferir (SEC-010). */
export async function readBase(root, hash) {
  const content = await readOptional(root, basePath(hash));
  return content !== null && hashOf(content) === hash ? content : null;
}

/** Recusa um link no lugar da pasta antes de qualquer escrita ou remoção. */
export const assertBaseDir = (root) => inspectPath(root, `${BASE_DIR}/x`);

/** Apaga as cópias que nenhum hash de `used` referencia. Outros arquivos ficam. */
export async function pruneBase(root, used) {
  await assertBaseDir(root);
  const keep = new Set([...used].map(basePath));
  try {
    const names = await readdir(join(root, BASE_DIR));
    for (const name of names) {
      if (COPY_NAME.test(name) && !keep.has(`${BASE_DIR}/${name}`)) await rm(join(root, BASE_DIR, name));
    }
    await rmdir(join(root, BASE_DIR));
  } catch (error) {
    if (['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) return;
    throw new DestinationError(`alterações aplicadas, mas não foi possível limpar ${BASE_DIR}: ${error.code}`);
  }
}
