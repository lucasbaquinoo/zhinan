import { readBlock } from '../domain/claude-block.js';
import { hashOf } from '../domain/hash.js';
import { CLAUDE_SCOPE } from '../domain/manifest.js';
import { ORIGINS } from '../domain/plan.js';
import { readLock, readOptional } from '../infra/destination.js';

async function inspectScope(root, name, scope) {
  const counts = { edited: 0, missing: 0, kept: 0 };
  for (const [path, record] of Object.entries(scope.files)) {
    if (record.origin === ORIGINS.KEPT) counts.kept += 1;
    if (record.origin !== ORIGINS.INSTALLED) continue;
    const content = await readOptional(root, path);
    const current = name === CLAUDE_SCOPE ? readBlock(content) : content;
    if (current === null) counts.missing += 1;
    else if (hashOf(current) !== record.hash) counts.edited += 1;
  }
  return counts;
}

/** Estado local, sem acessar a fonte. Devolve null se nada foi instalado. */
export async function status(root) {
  const lock = await readLock(root);
  if (lock === null) return null;
  const names = [...new Set([...lock.available, ...Object.keys(lock.scopes)])];
  const rows = [];
  for (const name of names) {
    const scope = lock.scopes[name];
    rows.push(
      scope
        ? { name, version: scope.version, installed: true, ...(await inspectScope(root, name, scope)) }
        : { name, version: null, installed: false },
    );
  }
  return rows;
}
