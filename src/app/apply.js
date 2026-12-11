import { parseLock } from '../domain/lock.js';
import { applyChanges } from '../infra/apply.js';
import { assertBaseDir, pruneBase } from '../infra/base.js';

const recordedHashes = (lock) =>
  Object.values(parseLock(lock.toString('utf8')).scopes).flatMap((scope) => Object.values(scope.files).map((record) => record.hash));

/**
 * Aplica as escritas informando o andamento à interface, quando ela o mostra. As cópias
 * originais sem uso só são apagadas depois de o lock novo estar gravado.
 */
export async function applyWithProgress(root, change, { ui, items, now, beforeWrite }) {
  await assertBaseDir(root);
  const progress = ui.startProgress(items);
  try {
    const result = await applyChanges(root, change, {
      now,
      beforeWrite: async (path) => {
        progress?.at(path);
        await beforeWrite?.(path);
      },
    });
    await pruneBase(root, recordedHashes(change.lock));
    progress?.succeed();
    return result;
  } catch (error) {
    progress?.fail();
    throw error;
  }
}
