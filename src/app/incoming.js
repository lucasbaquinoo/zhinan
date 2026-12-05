import { CLAUDE_FILE, readBlock } from '../domain/claude-block.js';
import { hashOf } from '../domain/hash.js';
import { ACTIONS } from '../domain/plan.js';
import { INCOMING_DIR } from '../infra/apply.js';
import { isSeparateFile, readOptional } from '../infra/destination.js';

export const incomingPath = (path) => `${INCOMING_DIR}/${path}`;

/** Pendência salva para um arquivo (ou o bloco do CLAUDE.md), ou null. */
export async function readIncoming(root, path) {
  const content = await readOptional(root, incomingPath(path));
  if (content === null || path !== CLAUDE_FILE) return content;
  const block = readBlock(content);
  return block === null ? null : Buffer.from(block);
}

/**
 * Remoções das pendências que deixaram de valer. Continua válida a pendência igual à
 * versão do kit para um arquivo que ainda difere dela. `items` são os itens planejados
 * (já decididos); `paths` são os demais caminhos que perderam a pendência.
 */
export async function staleIncoming(root, items, paths = []) {
  const planned = new Map(items.map((item) => [item.path, item]));
  const writes = [];
  for (const path of new Set([...planned.keys(), ...paths])) {
    const item = planned.get(path);
    if (item?.action === ACTIONS.INCOMING) continue;
    const pending = await readIncoming(root, path);
    if (pending === null) continue;
    const local = item?.kind === 'block' ? item.block : item?.current;
    const stillPending =
      item?.action === ACTIONS.KEEP && local !== null && hashOf(local) !== item.hash && hashOf(pending) === item.hash;
    if (!stillPending) writes.push({ path: incomingPath(path), content: null });
  }
  // Onde maiúsculas distinguem nomes, a pendência do nome antigo é outro arquivo.
  for (const { path, renamedFrom } of items.filter((item) => item.renamedFrom !== undefined)) {
    const old = incomingPath(renamedFrom);
    if (await isSeparateFile(root, old, incomingPath(path))) writes.push({ path: old, content: null });
  }
  return writes;
}
