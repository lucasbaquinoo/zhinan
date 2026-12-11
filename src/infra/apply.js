import { chmod, mkdir, mkdtemp, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join, posix, relative, sep } from 'node:path';
import { DestinationError } from '../domain/errors.js';
import { hashOf } from '../domain/hash.js';
import { LOCK_PATH } from '../domain/lock.js';
import { ALLOWED_ROOTS } from '../domain/paths.js';
import { canRename, inspectPath, readOptional } from './destination.js';

export const STATE_DIR = '.zhinan';
export const INCOMING_DIR = `${STATE_DIR}/incoming`;
const BACKUP_DIR = `${STATE_DIR}/backup`;
const IGNORE_PATH = `${STATE_DIR}/.gitignore`;
const IGNORED = ['backup/', 'base/', 'incoming/', 'tmp-*/'];

async function ignoreWrite(root) {
  const current = (await readOptional(root, IGNORE_PATH))?.toString('utf8') ?? '';
  const lines = current.split(/\r?\n/);
  const missing = IGNORED.filter((entry) => !lines.includes(entry));
  if (missing.length === 0) return null;
  const separator = current === '' || current.endsWith('\n') ? '' : '\n';
  return { path: IGNORE_PATH, content: Buffer.from(`${current}${separator}${missing.join('\n')}\n`) };
}

/**
 * Lê o estado anterior de cada escrita e valida todos os caminhos antes da primeira
 * alteração. `expected` é o hash visto no plano (null = não existia) e `content` null
 * pede a remoção do arquivo.
 */
async function prepare(root, writes) {
  const prepared = [];
  for (const write of writes) {
    let stats = await inspectPath(root, write.path);
    // Numa renomeação, o estado anterior é o do nome antigo.
    if (write.renameFrom !== undefined) {
      // Renomear sobre outro arquivo o destruiria sem backup.
      if (stats !== null && !(await canRename(root, write.renameFrom, write.path))) {
        throw new DestinationError(`${write.path} mudou depois do plano; execute novamente`);
      }
      stats = await inspectPath(root, write.renameFrom);
    }
    const previous = await readOptional(root, write.renameFrom ?? write.path);
    if (write.expected !== undefined && (previous === null ? null : hashOf(previous)) !== write.expected) {
      throw new DestinationError(`${write.path} mudou depois do plano; execute novamente`);
    }
    const unchanged = write.content === null ? previous === null : previous?.equals(write.content);
    if (unchanged && write.renameFrom === undefined) continue;
    prepared.push({ ...write, previous, mode: stats === null ? write.mode : stats.mode & 0o777 });
  }
  return prepared;
}

function createDirectoryTracker(root) {
  const created = [];
  return {
    async ensure(directory) {
      const first = await mkdir(directory, { recursive: true });
      if (first === undefined) return;
      const parts = relative(first, directory).split(sep).filter(Boolean);
      created.push(first, ...parts.map((_, index) => join(first, ...parts.slice(0, index + 1))));
    },
    async removeEmpty() {
      for (const directory of [...created].reverse()) {
        await rmdir(directory).catch((error) => {
          if (!['ENOTEMPTY', 'ENOENT'].includes(error.code)) throw error;
        });
      }
    },
  };
}

async function createBackupRun(root, now, directories) {
  await inspectPath(root, `${BACKUP_DIR}/x`);
  await directories.ensure(join(root, BACKUP_DIR));
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  for (let attempt = 1; ; attempt += 1) {
    const name = `${BACKUP_DIR}/${attempt === 1 ? stamp : `${stamp}-${attempt}`}`;
    try {
      await mkdir(join(root, name));
      return name;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

/** Apaga diretórios que ficaram vazios, sem nunca apagar um destino permitido. */
async function pruneEmptyParents(root, removed) {
  const keep = new Set(['.', STATE_DIR, ...ALLOWED_ROOTS]);
  for (const path of removed) {
    for (let directory = posix.dirname(path); !keep.has(directory); directory = posix.dirname(directory)) {
      try {
        await rmdir(join(root, directory));
      } catch (error) {
        if (['ENOTEMPTY', 'EEXIST', 'ENOENT'].includes(error.code)) break;
        throw new DestinationError(`alterações aplicadas, mas não foi possível apagar ${directory}: ${error.code}`);
      }
    }
  }
}

async function restore(root, done) {
  for (const write of [...done].reverse()) {
    const target = join(root, write.path);
    if (write.previous === null) await rm(target, { force: true });
    else {
      await writeFile(target, write.previous);
      await chmod(target, write.mode);
      if (write.renameFrom !== undefined) {
        const original = join(root, write.renameFrom);
        await mkdir(dirname(original), { recursive: true });
        await rename(target, original);
      }
    }
  }
}

/**
 * Aplica as escritas de forma reversível: prepara em temporário, copia os backups,
 * renomeia arquivo por arquivo e grava o lock por último.
 */
export async function applyChanges(root, { writes, lock }, { now = new Date(), beforeWrite } = {}) {
  const requested = [...writes, { path: LOCK_PATH, content: lock }];
  const changes = await prepare(root, requested);
  if (changes.length === 0) return { backupDir: null };
  const ignore = await ignoreWrite(root);
  const prepared = [...(ignore ? await prepare(root, [ignore]) : []), ...changes];

  const directories = createDirectoryTracker(root);
  const done = [];
  let staging = null;
  let backupDir = null;
  try {
    await directories.ensure(join(root, STATE_DIR));
    staging = await mkdtemp(join(root, STATE_DIR, 'tmp-'));
    for (const [index, write] of prepared.entries()) {
      if (write.content === null) continue;
      write.staged = join(staging, String(index));
      await writeFile(write.staged, write.content);
      if (write.mode !== undefined) await chmod(write.staged, write.mode);
    }

    for (const write of prepared.filter((item) => item.backup && item.previous !== null)) {
      backupDir ??= await createBackupRun(root, now, directories);
      const copy = join(root, backupDir, write.path);
      await mkdir(dirname(copy), { recursive: true });
      await writeFile(copy, write.previous);
    }

    for (const write of prepared) {
      await beforeWrite?.(write.path);
      const target = join(root, write.path);
      if (write.content === null) await rm(target);
      else {
        await directories.ensure(dirname(target));
        if (write.renameFrom !== undefined) {
          // Registrado antes da segunda etapa, para a restauração desfazer o nome.
          await rename(join(root, write.renameFrom), target);
          done.push(write);
        }
        await rename(write.staged, target);
      }
      if (write.renameFrom === undefined) done.push(write);
    }
    await rm(staging, { recursive: true, force: true });
  } catch (error) {
    const reason = error.code ?? error.message;
    try {
      await restore(root, done);
      if (staging) await rm(staging, { recursive: true, force: true });
      if (backupDir) await rm(join(root, backupDir), { recursive: true, force: true });
      await directories.removeEmpty();
    } catch (restoreError) {
      const where = backupDir ? ` As cópias originais estão em ${backupDir}.` : '';
      throw new DestinationError(`falha ao aplicar (${reason}) e ao restaurar (${restoreError.code}).${where}`);
    }
    throw new DestinationError(`falha ao aplicar (${reason}); o estado anterior foi restaurado`);
  }
  const gone = prepared.flatMap((write) => (write.content === null ? [write.path] : (write.renameFrom ?? [])));
  await pruneEmptyParents(root, gone);
  return { backupDir };
}
