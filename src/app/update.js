import { CLAUDE_FILE, readBlock } from '../domain/claude-block.js';
import { installedTargets, resolveScopes } from '../domain/dependencies.js';
import { CancelledError, LockError, UsageError } from '../domain/errors.js';
import { hashOf } from '../domain/hash.js';
import { serializeLock } from '../domain/lock.js';
import { CLAUDE_SCOPE } from '../domain/manifest.js';
import { STATES, classifyRemoval, findRetired } from '../domain/plan.js';
import { readLock, readOptional } from '../infra/destination.js';
import { applyWithProgress } from './apply.js';
import { staleIncoming } from './incoming.js';
import { checkWorkingTree, planBlock, planFiles, resolveConflicts, toWrites } from './install.js';
import { loadKit } from './kit.js';

export async function requireLock(root) {
  const lock = await readLock(root);
  if (lock === null || Object.keys(lock.scopes).length === 0) {
    throw new UsageError('nada foi instalado neste projeto; use `zhinan install`');
  }
  return lock;
}

/** Fonte gravada no lock para os scopes e suas dependências já instaladas. */
export function lockSource(lock, scopes) {
  const closure = resolveScopes(new Map(Object.entries(lock.scopes)), scopes);
  const sources = [...new Set(closure.map((name) => lock.scopes[name].source))];
  if (sources.length > 1) throw new LockError('os scopes vieram de fontes diferentes; informe --source');
  return sources[0];
}

/** Itens para o que está no lock e não existe mais no kit. */
async function planRetired(root, lock, kit, scopes, dropped) {
  const items = [];
  const files = findRetired(lock, scopes.filter((name) => name !== CLAUDE_SCOPE), kit.catalog);
  for (const { scope, path, record } of files) {
    const current = await readOptional(root, path);
    const localHash = current === null ? null : hashOf(current);
    const { action } = classifyRemoval({ localHash, record });
    items.push({ scope, path, kind: 'file', current, expected: localHash, state: STATES.RETIRED, action });
  }
  const record = dropped.includes(CLAUDE_SCOPE) ? lock.scopes[CLAUDE_SCOPE].files[CLAUDE_FILE] : undefined;
  if (record) {
    const current = await readOptional(root, CLAUDE_FILE);
    const block = readBlock(current);
    const { action } = classifyRemoval({ localHash: block === null ? null : hashOf(block), record });
    const expected = current === null ? null : hashOf(current);
    items.push({ scope: CLAUDE_SCOPE, path: CLAUDE_FILE, kind: 'block', current, block, expected, state: STATES.RETIRED, action });
  }
  return items;
}

/**
 * Registros de um scope que continuam no lock. Nos atualizados saem os retirados e os
 * replanejados; nos demais, só muda o que esta execução apagou ou regravou.
 */
function carriedFiles(name, entry, { affected, planned, retired }) {
  const files = new Map(Object.entries(entry.files));
  if (name === CLAUDE_SCOPE) return files;
  for (const path of files.keys()) {
    const item = planned.get(path);
    if (retired.has(path)) files.delete(path);
    else if (item && affected.includes(name)) files.delete(path);
    else if (item) files.set(path, { hash: item.hash, origin: item.origin });
  }
  return files;
}

function updatedLock(lock, kit, items, retiredItems, dropped) {
  const context = {
    affected: kit.resolved,
    planned: new Map(items.map((item) => [item.path, item])),
    retired: new Set(retiredItems.map((item) => item.path)),
  };
  const scopes = {};
  for (const [name, entry] of Object.entries(lock.scopes)) {
    if (!dropped.includes(name)) scopes[name] = { ...entry, files: Object.fromEntries(carriedFiles(name, entry, context)) };
  }
  for (const name of kit.resolved) {
    scopes[name] = {
      source: kit.source,
      ref: kit.ref,
      commit: kit.commit,
      version: kit.version,
      requires: kit.manifest.scopes.get(name).requires,
      fragment: kit.fragments.get(name),
      files: scopes[name]?.files ?? {},
    };
  }
  for (const { scope, path, hash, origin } of items) {
    scopes[scope] = { ...scopes[scope], files: { ...scopes[scope].files, [path]: { hash, origin } } };
  }
  const available = [...new Set([...kit.manifest.scopes.keys(), ...Object.keys(scopes)])];
  return { schema: lock.schema, available, scopes };
}

export async function update(options) {
  const { root, scopes, ref, flag, planOnly, yes, ui, gitOptions, now, beforeWrite } = options;
  const lock = await requireLock(root);
  const targets = installedTargets(lock, scopes);
  const source = options.source ?? lockSource(lock, targets);

  let dropped = [];
  const kit = await loadKit(
    { source, ref, cwd: root, gitOptions },
    {
      withFiles: true,
      withCatalog: true,
      requested: (manifest) => {
        dropped = targets.filter((name) => !manifest.scopes.has(name));
        return targets.filter((name) => manifest.scopes.has(name));
      },
    },
  );
  const affected = [...new Set([...kit.resolved, ...dropped])];
  kit.previous = Object.fromEntries(affected.map((name) => [name, lock.scopes[name]?.version ?? null]));
  kit.dropped = dropped;

  const block = dropped.includes(CLAUDE_SCOPE) ? null : await planBlock(root, kit, lock, flag, dropped);
  const planned = [...(await planFiles(root, kit, lock, flag)), ...(block ? [block] : [])];
  const retired = await planRetired(root, lock, kit, affected, dropped);

  await checkWorkingTree(root, { ...options, warn: ui.warn });
  ui.showPlan(kit, [...planned, ...retired]);
  if (planOnly) return { verb: 'atualizado', status: 'plan', kit, items: [...planned, ...retired], backupDir: null, snippet: null };

  const { items: resolved, confirmed } = await resolveConflicts(planned, options);
  const items = [...resolved, ...retired];
  if (!confirmed && !(await ui.confirm(items))) throw new CancelledError('cancelado: nada foi alterado');

  const writes = [...toWrites(items), ...(await staleIncoming(root, resolved, retired.map((item) => item.path)))];
  const lockContent = Buffer.from(serializeLock(updatedLock(lock, kit, resolved, retired, dropped)));
  const { backupDir } = await applyWithProgress(root, { writes, lock: lockContent }, { ui, items, now, beforeWrite });
  return { verb: 'atualizado', status: 'applied', kit, items, backupDir, snippet: null };
}
