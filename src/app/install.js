import { CLAUDE_FILE, composeFragments, composeScopes, readBlock, removeBlock, wrapBlock, writeBlock } from '../domain/claude-block.js';
import { CancelledError, ConflictError, DestinationError } from '../domain/errors.js';
import { hashOf } from '../domain/hash.js';
import { serializeLock } from '../domain/lock.js';
import { CLAUDE_SCOPE } from '../domain/manifest.js';
import { pathKey } from '../domain/paths.js';
import { ACTIONS, ORIGINS, classify, decideForeign, recorded, writesToProject } from '../domain/plan.js';
import { baselineOf, movedRecords, recordFiles, recordFrom, replaceSuperseded, supersededScopes } from '../domain/records.js';
import { redactCredentials, sanitizeText } from '../domain/text.js';
import { INCOMING_DIR } from '../infra/apply.js';
import { canRename, gitState, readLockOrEmpty, readOptional } from '../infra/destination.js';
import { applyWithProgress } from './apply.js';
import { staleIncoming } from './incoming.js';
import { loadKit } from './kit.js';
import { planGitignore, warnTracked } from './gitignore.js';
import { configNotes, planUserConfigs, warnPermissions } from './user-config.js';
import { warnMoved } from './moved.js';

function findRecord(lock, scope, path) {
  const own = lock.scopes[scope]?.files[path];
  if (own || scope === CLAUDE_SCOPE) return own;
  return Object.entries(lock.scopes).find(([name, entry]) => name !== CLAUDE_SCOPE && entry.files[path])?.[1].files[path];
}

/** Registro do mesmo arquivo sob um nome que só difere em maiúsculas. */
async function findRenamed(root, lock, path, kit) {
  for (const [name, entry] of Object.entries(lock.scopes)) {
    // Registros de outra fonte só contam para os scopes desta execução (mirror, repositório movido).
    if (name === CLAUDE_SCOPE || (entry.source !== kit.source && !kit.resolved.includes(name))) continue;
    for (const [other, record] of Object.entries(entry.files)) {
      if (other !== path && pathKey(other) === pathKey(path) && (await canRename(root, other, path))) {
        return { from: other, record };
      }
    }
  }
  return null;
}

async function planFile(root, lock, kit, { scope, path, content, flag, scopePolicy }) {
  const renamed = await findRenamed(root, lock, path, kit);
  const own = findRecord(lock, scope, path);
  const record = renamed && own?.origin !== ORIGINS.INSTALLED ? renamed.record : own;
  // Só o que a CLI instalou muda de nome em disco; o conteúdo é decidido como sempre.
  const rename = renamed !== null && record.origin === ORIGINS.INSTALLED;
  const current = await readOptional(root, rename ? renamed.from : path);
  const localHash = current === null ? null : hashOf(current);
  const hash = hashOf(content);
  const decision = classify({ localHash, kitHash: hash, record, flag, scopePolicy });
  const item = { scope, scopes: [scope], path, kind: 'file', content, current, hash, expected: localHash, ...decision };
  return renamed === null ? item : { ...item, renamedFrom: renamed.from, rename };
}

/** Um item por caminho; um arquivo compartilhado pertence ao primeiro scope e é registrado em todos. */
export async function planFiles(root, kit, lock, flag) {
  const items = new Map();
  for (const [scope, files] of kit.files) {
    const scopePolicy = kit.manifest.scopes.get(scope).onConflict;
    for (const { path, content } of files) {
      if (items.has(path)) items.get(path).scopes.push(scope);
      else items.set(path, await planFile(root, lock, kit, { scope, path, content, flag, scopePolicy }));
    }
  }
  return [...items.values()];
}

/** Scopes desta execução que o lock registra como vindos de outra fonte. */
export function warnSourceChange(lock, kit, warn) {
  for (const name of kit.resolved) {
    const previous = lock.scopes[name]?.source;
    if (previous === undefined || previous === kit.source) continue;
    warn(`${name} veio de ${redactCredentials(sanitizeText(previous))} e passará a vir de ${kit.source}`);
  }
}

export function warnRenames(items, warn) {
  for (const { renamedFrom, path } of items.filter((item) => item.rename)) {
    warn(`o kit mudou somente maiúsculas: ${renamedFrom} -> ${path}`);
  }
}

/** Fragmentos de todos os scopes instalados, incluindo os desta execução. */
function composeInstalled(kit, lock, dropped = []) {
  const entries = new Map(Object.entries(lock.scopes));
  for (const name of kit.resolved) {
    entries.set(name, { requires: kit.manifest.scopes.get(name).requires, fragment: kit.fragments.get(name) });
  }
  for (const name of dropped) entries.delete(name);
  return composeScopes(entries, [...kit.manifest.scopes.keys(), ...lock.available]);
}

export async function planBlock(root, kit, lock, flag, dropped = []) {
  const wanted = kit.resolved.includes(CLAUDE_SCOPE) || Object.hasOwn(lock.scopes, CLAUDE_SCOPE);
  if (!wanted) return null;
  const current = await readOptional(root, CLAUDE_FILE);
  const block = readBlock(current);
  const content = composeInstalled(kit, lock, dropped);
  const hash = hashOf(content);
  const decision = classify({
    localHash: block === null ? null : hashOf(block),
    kitHash: hash,
    record: findRecord(lock, CLAUDE_SCOPE, CLAUDE_FILE),
    flag,
    scopePolicy: kit.manifest.scopes.get(CLAUDE_SCOPE)?.onConflict,
  });
  const expected = current === null ? null : hashOf(current);
  return { scope: CLAUDE_SCOPE, path: CLAUDE_FILE, kind: 'block', content, current, block, hash, expected, ...decision };
}

function itemWrites(item) {
  const isBlock = item.kind === 'block';
  if (item.action === ACTIONS.REMOVE) {
    const content = isBlock ? removeBlock(item.current) : null;
    return [{ path: item.path, content, expected: item.expected, backup: true }];
  }
  if (writesToProject(item.action)) {
    const content = isBlock ? writeBlock(item.current, item.content) : item.content;
    return [{ path: item.path, content, expected: item.expected, backup: true, ...(item.mode ? { mode: item.mode } : {}) }];
  }
  if (item.action === ACTIONS.INCOMING) {
    const content = isBlock ? Buffer.from(`${wrapBlock(item.content)}\n`) : item.content;
    return [{ path: `${INCOMING_DIR}/${item.path}`, content }];
  }
  return [];
}

export function toWrites(items) {
  return items.flatMap((item) => {
    const writes = itemWrites(item);
    if (!item.rename) return writes;
    const own = writes.find((write) => write.path === item.path);
    const renaming = { ...(own ?? { path: item.path, content: item.current, expected: item.expected }), renameFrom: item.renamedFrom };
    return [renaming, ...writes.filter((write) => write !== own)];
  });
}

/** Metadados do scope nesta versão; os registros anteriores guardam de onde vieram. */
export function scopeEntry(kit, name, previous) {
  const files = Object.entries(previous?.files ?? {}).map(([path, record]) => [
    path,
    name === CLAUDE_SCOPE ? record : recordFrom(record, baselineOf(previous, record), kit),
  ]);
  return {
    source: kit.source,
    ref: kit.ref,
    commit: kit.commit,
    version: kit.version,
    requires: kit.manifest.scopes.get(name).requires,
    fragment: kit.fragments.get(name),
    files: Object.fromEntries(files),
  };
}

function nextLock(lock, kit, items, superseded) {
  const prepared = { ...lock.scopes };
  for (const name of kit.resolved) prepared[name] = scopeEntry(kit, name, lock.scopes[name]);
  const scopes = replaceSuperseded(recordFiles(prepared, items, kit, superseded), superseded);
  const available = [...new Set([...kit.manifest.scopes.keys(), ...Object.keys(scopes)])];
  return { schema: lock.schema, available, scopes };
}

export async function checkWorkingTree(root, { planOnly, allowDirty, gitOptions, warn }) {
  const state = await gitState(root, gitOptions);
  if (state === 'none') warn('o destino não é um repositório git: não haverá git diff para revisar a instalação');
  if (state !== 'dirty') return;
  if (!planOnly && !allowDirty) {
    throw new DestinationError('há alterações não commitadas; faça commit ou use --allow-dirty');
  }
  warn('há alterações não commitadas no destino');
}

/**
 * Decide os conflitos pendentes. `confirmed` indica que a interface já obteve a
 * confirmação do plano ao escolher manter os arquivos do projeto.
 */
export async function resolveConflicts(items, { interactive, yes, ui }) {
  const pending = items.filter((item) => item.action === ACTIONS.ASK);
  if (pending.length === 0) return { items, confirmed: yes };
  if (!interactive) {
    throw new ConflictError(
      `conflitos sem decisão (use --on-conflict):\n${pending.map((item) => `  ${item.path}`).join('\n')}`,
    );
  }
  // `--yes` dispensa o menu do plano, mas nunca decide conflitos.
  const path = yes ? 'resolve' : await ui.reviewConflicts(pending);
  if (path === 'cancel') throw new CancelledError('cancelado: nada foi alterado');
  const resolved = [];
  for (const item of items) {
    if (item.action !== ACTIONS.ASK) resolved.push(item);
    else resolved.push(decideForeign(item, path === 'keep' ? 'skip' : await ui.resolveConflict(item)));
  }
  return { items: resolved, confirmed: yes || path === 'keep' };
}

export async function install(options) {
  const { root, scopes, flag, planOnly, yes, ui, gitOptions, now, beforeWrite } = options;
  // Sem scopes na linha de comando, a interface pergunta depois de ler o manifesto.
  const select = async (manifest) => ui.selectScopes({ manifest, root, git: await gitState(root, gitOptions) });
  const kit = await loadKit({ ...options, cwd: root }, { requested: scopes.length > 0 ? scopes : select, withFiles: true });
  const lock = await readLockOrEmpty(root);
  const files = await planFiles(root, kit, lock, flag);
  const superseded = supersededScopes(lock, files, kit);
  const block = await planBlock(root, kit, lock, flag, [...superseded.keys()]);
  const configs = await planUserConfigs(root, kit);
  const ignore = await planGitignore(root);
  const planned = [...files, ...(block ? [block] : []), ...configs, ...(ignore ? [ignore] : [])];

  await checkWorkingTree(root, { ...options, warn: ui.warn });
  await warnTracked(root, { gitOptions, warn: ui.warn });
  warnSourceChange(lock, kit, ui.warn);
  warnPermissions(configs, ui.warn);
  warnRenames(planned, ui.warn);
  const handled = new Set(files.flatMap((item) => [item.path, item.renamedFrom]));
  warnMoved(movedRecords(lock, [...new Set([...kit.resolved, ...superseded.keys()])], handled, kit.manifest), lock, ui.warn);
  ui.showPlan(kit, planned);
  if (planOnly) return { verb: 'instalado', status: 'plan', kit, items: planned, backupDir: null, snippet: null, notes: [] };

  const { items, confirmed } = await resolveConflicts(planned, options);
  if (!confirmed && !(await ui.confirm(items))) throw new CancelledError('cancelado: nada foi alterado');

  const lockContent = Buffer.from(serializeLock(nextLock(lock, kit, recorded(items), superseded)));
  const change = { writes: [...toWrites(items), ...(await staleIncoming(root, recorded(items)))], lock: lockContent };
  const { backupDir } = await applyWithProgress(root, change, { ui, items, now, beforeWrite });
  const snippet = block ? null : composeFragments(kit.resolved.map((name) => kit.fragments.get(name))) || null;
  return { verb: 'instalado', status: 'applied', kit, items, backupDir, snippet, notes: configNotes(items) };
}
