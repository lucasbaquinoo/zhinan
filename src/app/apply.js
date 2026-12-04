import { applyChanges } from '../infra/apply.js';

/** Aplica as escritas informando o andamento à interface, quando ela o mostra. */
export async function applyWithProgress(root, change, { ui, items, now, beforeWrite }) {
  const progress = ui.startProgress(items);
  try {
    const result = await applyChanges(root, change, {
      now,
      beforeWrite: async (path) => {
        progress?.at(path);
        await beforeWrite?.(path);
      },
    });
    progress?.succeed();
    return result;
  } catch (error) {
    progress?.fail();
    throw error;
  }
}
