import { CLAUDE_FILE, composeFragments, composeScopes, readBlock, removeBlock, wrapBlock, writeBlock } from '../domain/claude-block.js';
import { CancelledError, ConflictError, DestinationError } from '../domain/errors.js';
import { hashOf } from '../domain/hash.js';
import { serializeLock } from '../domain/lock.js';
import { CLAUDE_SCOPE } from '../domain/manifest.js';
import { ACTIONS, classify, decideForeign, writesToProject } from '../domain/plan.js';
import { INCOMING_DIR } from '../infra/apply.js';
import { gitState, readLockOrEmpty, readOptional } from '../infra/destination.js';
import { applyWithProgress } from './apply.js';
import { loadKit } from './kit.js';

function findRecord(lock, scope, path) {
  const own = lock.scopes[scope]?.files[path];
  if (own || scope === CLAUDE_SCOPE) return own;
  return Object.entries(lock.scopes).find(([name, entry]) => name !== CLAUDE_SCOPE && entry.files[path])?.[1].files[path];
}

export async function planFiles(root, kit, lock, flag) {
  const items = [];
  for (const [scope, files] of kit.files) {
    const scopePolicy = kit.manifest.scopes.get(scope).onConflict;
    for (const { path, content } of files) {
      const current = await readOptional(root, path);
      const localHash = current === null ? null : hashOf(current);
      const hash = hashOf(content);
      const decision = classify({ localHash, kitHash: hash, record: findRecord(lock, scope, path), flag, scopePolicy });
      items.push({ scope, path, kind: 'file', content, current, hash, expected: localHash, ...decision });
    }
  }
  return items;
}

/** Fragmentos de todos os scopes instalados, incluindo os desta execução. */
export function composeInstalled(kit, lock, dropped = []) {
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

export function toWrites(items) {
  return items.flatMap((item) => {
    const isBlock = item.kind === 'block';
    if (item.action === ACTIONS.REMOVE) {
      const content = isBlock ? removeBlock(item.current) : null;
      return [{ path: item.path, content, expected: item.expected, backup: true }];
    }
    if (writesToProject(item.action)) {
      const content = isBlock ? writeBlock(item.current, item.content) : item.content;
      return [{ path: item.path, content, expected: item.expected, backup: true }];
    }
    if (item.action === ACTIONS.INCOMING) {
      const content = isBlock ? Buffer.from(`${wrapBlock(item.content)}\n`) : item.content;
      return [{ path: `${INCOMING_DIR}/${item.path}`, content }];
    }
    return [];
  });
}

function nextLock(lock, kit, items) {
  const scopes = { ...lock.scopes };
  for (const name of kit.resolved) {
    scopes[name] = {
      source: kit.source,
      ref: kit.ref,
      commit: kit.commit,
      version: kit.version,
      requires: kit.manifest.scopes.get(name).requires,
      fragment: kit.fragments.get(name),
      files: { ...lock.scopes[name]?.files },
    };
  }
  for (const { scope, path, hash, origin } of items) {
    scopes[scope] = { ...scopes[scope], files: { ...scopes[scope].files, [path]: { hash, origin } } };
  }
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
  const block = await planBlock(root, kit, lock, flag);
  const planned = [...(await planFiles(root, kit, lock, flag)), ...(block ? [block] : [])];

  await checkWorkingTree(root, { ...options, warn: ui.warn });
  ui.showPlan(kit, planned);
  if (planOnly) return { verb: 'instalado', status: 'plan', kit, items: planned, backupDir: null, snippet: null };

  const { items, confirmed } = await resolveConflicts(planned, options);
  if (!confirmed && !(await ui.confirm(items))) throw new CancelledError('cancelado: nada foi alterado');

  const lockContent = Buffer.from(serializeLock(nextLock(lock, kit, items)));
  const change = { writes: toWrites(items), lock: lockContent };
  const { backupDir } = await applyWithProgress(root, change, { ui, items, now, beforeWrite });
  const snippet = block ? null : composeFragments(kit.resolved.map((name) => kit.fragments.get(name))) || null;
  return { verb: 'instalado', status: 'applied', kit, items, backupDir, snippet };
}
