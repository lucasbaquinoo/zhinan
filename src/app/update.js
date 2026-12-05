import { CLAUDE_FILE, readBlock } from '../domain/claude-block.js';
import { installedTargets, resolveScopes } from '../domain/dependencies.js';
import { CancelledError, LockError, UsageError } from '../domain/errors.js';
import { hashOf } from '../domain/hash.js';
import { serializeLock } from '../domain/lock.js';
import { CLAUDE_SCOPE } from '../domain/manifest.js';
import { pathKey } from '../domain/paths.js';
import { STATES, classifyRemoval, findRetired } from '../domain/plan.js';
import { declaringScopes, recordFiles, replaceSuperseded, scopesRecording, supersededScopes } from '../domain/records.js';
import { sanitizeText } from '../domain/text.js';
import { canRename, readLock, readOptional } from '../infra/destination.js';
import { applyWithProgress } from './apply.js';
import { staleIncoming } from './incoming.js';
import { checkWorkingTree, planBlock, planFiles, resolveConflicts, scopeEntry, toWrites, warnRenames } from './install.js';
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

/** Caminho sob o qual o kit ainda distribui o arquivo registrado como `path`, ou null. */
export async function stillDistributed(root, kit, path) {
  if (kit.catalog.has(path)) return path;
  for (const other of kit.catalog.keys()) {
    if (pathKey(other) === pathKey(path) && (await canRename(root, path, other))) return other;
  }
  return null;
}

/**
 * Registros dos scopes afetados que esta execução não replaneja. `unshared`: outro
 * scope instalado continua responsável. `moved`: o arquivo passou para um scope fora
 * da execução e o registro fica onde está.
 */
async function findUnplanned(root, lock, kit, affected, planned) {
  const handled = new Set(planned.flatMap((item) => [item.path, item.renamedFrom]));
  const unshared = new Set();
  const moved = [];
  for (const scope of affected.filter((name) => name !== CLAUDE_SCOPE)) {
    for (const path of Object.keys(lock.scopes[scope]?.files ?? {})) {
      if (handled.has(path)) continue;
      const target = await stillDistributed(root, kit, path);
      const held = scopesRecording(lock, path).some((name) => !affected.includes(name));
      // Um scope que continua declarando o arquivo não tem nada a transferir.
      if (target !== null && declaringScopes(kit.manifest, target).includes(scope)) continue;
      if (held) unshared.add(path);
      else if (target !== null) moved.push({ scope, path, owners: declaringScopes(kit.manifest, target) });
    }
  }
  return { unshared, moved };
}

function warnMoved(moved, lock, warn) {
  const groups = new Map();
  for (const { scope, path, owners } of moved) {
    const owner = owners.find((name) => Object.hasOwn(lock.scopes, name)) ?? owners[0];
    const key = JSON.stringify([scope, owner]);
    groups.set(key, [...(groups.get(key) ?? []), sanitizeText(path)]);
  }
  for (const [key, paths] of groups) {
    const [scope, owner] = JSON.parse(key);
    const command = Object.hasOwn(lock.scopes, owner) ? 'update' : 'install';
    warn(
      `passaram de ${scope} para ${owner} e continuam registrados em ${scope}: ${paths.join(', ')}. ` +
        `Rode \`zhinan ${command} ${owner}\` com esta versão`,
    );
  }
}

/** Itens para o que está no lock e não existe mais no kit. */
async function planRetired(root, lock, kit, scopes, dropped, planned, unshared) {
  const items = [];
  const renamed = new Set(planned.map((item) => item.renamedFrom));
  const files = findRetired(lock, scopes.filter((name) => name !== CLAUDE_SCOPE), kit.catalog);
  for (const { scope, path, record } of files) {
    if (renamed.has(path) || unshared.has(path) || (await stillDistributed(root, kit, path)) !== null) continue;
    const current = await readOptional(root, path);
    const localHash = current === null ? null : hashOf(current);
    const { action } = classifyRemoval({ localHash, record });
    items.push({ scope, path, kind: 'file', current, expected: localHash, state: STATES.RETIRED, action, missing: current === null });
  }
  const record = dropped.includes(CLAUDE_SCOPE) ? lock.scopes[CLAUDE_SCOPE].files[CLAUDE_FILE] : undefined;
  if (record) {
    const current = await readOptional(root, CLAUDE_FILE);
    const block = readBlock(current);
    const { action } = classifyRemoval({ localHash: block === null ? null : hashOf(block), record });
    const expected = current === null ? null : hashOf(current);
    items.push({ scope: CLAUDE_SCOPE, path: CLAUDE_FILE, kind: 'block', current, block, expected, state: STATES.RETIRED, action, missing: block === null });
  }
  return items;
}

/**
 * Nos demais scopes, o lock só muda no que esta execução apagou ou regravou. Um scope
 * retirado do kit permanece, sem fragmento, enquanto tiver arquivos que mudaram de dono.
 */
function updatedLock(lock, kit, items, { retired, unshared, moved, affected, superseded }) {
  const gone = new Set(retired.map((item) => item.path));
  const prepared = {};
  for (const [name, entry] of Object.entries(lock.scopes)) {
    const files = Object.entries(entry.files).filter(
      ([path]) => name === CLAUDE_SCOPE || !(gone.has(path) || (affected.includes(name) && unshared.has(path))),
    );
    if (!kit.dropped.includes(name)) prepared[name] = { ...entry, files: Object.fromEntries(files) };
    else {
      const kept = files.filter(([path]) => moved.some((item) => item.scope === name && item.path === path));
      if (kept.length > 0) prepared[name] = { ...entry, requires: [], fragment: null, files: Object.fromEntries(kept) };
    }
  }
  for (const name of kit.resolved) prepared[name] = scopeEntry(kit, name, prepared[name]);
  const scopes = replaceSuperseded(recordFiles(prepared, items, kit), superseded);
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

  const files = await planFiles(root, kit, lock, flag);
  const superseded = supersededScopes(lock, files, kit);
  const block = dropped.includes(CLAUDE_SCOPE) ? null : await planBlock(root, kit, lock, flag, [...dropped, ...superseded.keys()]);
  const planned = [...files, ...(block ? [block] : [])];
  const { unshared, moved } = await findUnplanned(root, lock, kit, affected, planned);
  const retired = await planRetired(root, lock, kit, affected, dropped, planned, unshared);

  await checkWorkingTree(root, { ...options, warn: ui.warn });
  warnRenames(planned, ui.warn);
  warnMoved(moved, lock, ui.warn);
  ui.showPlan(kit, [...planned, ...retired]);
  if (planOnly) return { verb: 'atualizado', status: 'plan', kit, items: [...planned, ...retired], backupDir: null, snippet: null };

  const { items: resolved, confirmed } = await resolveConflicts(planned, options);
  const items = [...resolved, ...retired];
  if (!confirmed && !(await ui.confirm(items))) throw new CancelledError('cancelado: nada foi alterado');

  const writes = [...toWrites(items), ...(await staleIncoming(root, resolved, retired.map((item) => item.path)))];
  const lockContent = Buffer.from(serializeLock(updatedLock(lock, kit, resolved, { retired, unshared, moved, affected, superseded })));
  const { backupDir } = await applyWithProgress(root, { writes, lock: lockContent }, { ui, items, now, beforeWrite });
  return { verb: 'atualizado', status: 'applied', kit, items, backupDir, snippet: null };
}
