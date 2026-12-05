import { CLAUDE_FILE, composeScopes, readBlock } from '../domain/claude-block.js';
import { installedTargets, planRemoval } from '../domain/dependencies.js';
import { CancelledError } from '../domain/errors.js';
import { hashOf } from '../domain/hash.js';
import { serializeLock } from '../domain/lock.js';
import { CLAUDE_SCOPE } from '../domain/manifest.js';
import { ACTIONS, classify, classifyRemoval } from '../domain/plan.js';
import { readOptional } from '../infra/destination.js';
import { applyWithProgress } from './apply.js';
import { staleIncoming } from './incoming.js';
import { toWrites } from './install.js';
import { requireLock } from './update.js';

async function readClaude(root) {
  const current = await readOptional(root, CLAUDE_FILE);
  const block = readBlock(current);
  return {
    scope: CLAUDE_SCOPE,
    path: CLAUDE_FILE,
    kind: 'block',
    current,
    block,
    localHash: block === null ? null : hashOf(block),
    expected: current === null ? null : hashOf(current),
  };
}

async function planFileRemovals(root, lock, removed) {
  const inUse = new Set(
    Object.entries(lock.scopes)
      .filter(([name]) => !removed.includes(name))
      .flatMap(([, entry]) => Object.keys(entry.files)),
  );
  const items = new Map();
  for (const scope of removed.filter((name) => name !== CLAUDE_SCOPE)) {
    for (const [path, record] of Object.entries(lock.scopes[scope].files)) {
      if (items.has(path)) continue;
      const current = await readOptional(root, path);
      const localHash = current === null ? null : hashOf(current);
      let decision = classifyRemoval({ localHash, record });
      if (inUse.has(path)) decision = { ...decision, action: ACTIONS.RELEASE, shared: true };
      items.set(path, { scope, path, kind: 'file', current, expected: localHash, ...decision });
    }
  }
  return [...items.values()];
}

/** O que acontece com o bloco: sai junto com `claude-md` ou é recomposto sem os removidos. */
async function planBlockChange(root, lock, removed) {
  const entry = lock.scopes[CLAUDE_SCOPE];
  const record = entry?.files[CLAUDE_FILE];
  if (!record) return null;

  if (removed.includes(CLAUDE_SCOPE)) {
    const { localHash, ...item } = await readClaude(root);
    return { ...item, ...classifyRemoval({ localHash, record }) };
  }

  if (!removed.some((name) => lock.scopes[name].fragment)) return null;
  const { localHash, ...item } = await readClaude(root);
  if (localHash === null) return null;
  const remaining = new Map(Object.entries(lock.scopes).filter(([name]) => !removed.includes(name)));
  const content = composeScopes(remaining, lock.available);
  const hash = hashOf(content);
  // `skip`: um bloco que a CLI não instalou é preservado sem perguntar.
  const decision = classify({ localHash, kitHash: hash, record, flag: 'skip' });
  return { ...item, content, hash, ...decision };
}

function remainingLock(lock, removed, block) {
  const scopes = Object.fromEntries(Object.entries(lock.scopes).filter(([name]) => !removed.includes(name)));
  if (block && scopes[CLAUDE_SCOPE]) {
    scopes[CLAUDE_SCOPE] = { ...scopes[CLAUDE_SCOPE], files: { [CLAUDE_FILE]: { hash: block.hash, origin: block.origin } } };
  }
  return { ...lock, scopes };
}

/** Funciona só com o lock, sem acessar a fonte. */
export async function remove(options) {
  const { root, scope, cascade, planOnly, yes, ui, now, beforeWrite } = options;
  const lock = await requireLock(root);
  installedTargets(lock, [scope]);
  const removed = planRemoval(new Map(Object.entries(lock.scopes)), scope, cascade);

  const block = await planBlockChange(root, lock, removed);
  const files = await planFileRemovals(root, lock, removed);
  const items = [...files, ...(block ? [block] : [])];
  ui.showRemovalPlan(removed, scope, items);
  if (planOnly) return { status: 'plan', scopes: removed, items, backupDir: null };
  if (!yes && !(await ui.confirm(items))) throw new CancelledError('cancelado: nada foi alterado');

  const recomposed = block && !removed.includes(CLAUDE_SCOPE) ? block : null;
  // As pendências dos arquivos removidos deixam de valer; a do bloco recomposto é reavaliada.
  const pending = await staleIncoming(root, recomposed ? [recomposed] : [], files.filter((item) => !item.shared).map((item) => item.path).concat(block ? [block.path] : []));
  const writes = [...toWrites(items), ...pending];
  const lockContent = Buffer.from(serializeLock(remainingLock(lock, removed, recomposed)));
  const { backupDir } = await applyWithProgress(root, { writes, lock: lockContent }, { ui, items, now, beforeWrite });
  return { status: 'applied', scopes: removed, items, backupDir };
}
