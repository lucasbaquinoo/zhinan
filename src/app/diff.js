import { CLAUDE_FILE, composeScopes, readBlock } from '../domain/claude-block.js';
import { installedTargets } from '../domain/dependencies.js';
import { hashOf } from '../domain/hash.js';
import { CLAUDE_SCOPE } from '../domain/manifest.js';
import { baselineOf } from '../domain/records.js';
import { sanitizeText } from '../domain/text.js';
import { diffContents } from '../infra/diff.js';
import { readOptional } from '../infra/destination.js';
import { readIncoming } from './incoming.js';
import { composeInstalled } from './install.js';
import { loadKit } from './kit.js';
import { lockSource, requireLock, stillDistributed } from './update.js';

const asText = (content) => (content === '' ? Buffer.alloc(0) : Buffer.from(`${content}\n`));

async function readLocal(root, scope, path) {
  const content = await readOptional(root, path);
  if (scope !== CLAUDE_SCOPE) return content;
  const block = readBlock(content);
  return block === null ? null : Buffer.from(block);
}

const withoutCarriage = (content) => content.toString('latin1').replace(/\r\n/g, '\n');

/** Compara o arquivo do projeto com `other` (null = não existe no kit). */
async function compare({ scope, path, local, other, against, note }, gitOptions) {
  const isBlock = scope === CLAUDE_SCOPE;
  const shape = (content) => {
    if (content === null) return Buffer.alloc(0);
    return isBlock ? asText(content.toString('utf8')) : content;
  };
  if (local !== null && other !== null && local.equals(other)) return null;
  const text = await diffContents(path, shape(local), shape(other), gitOptions);
  const endings = local !== null && other !== null && withoutCarriage(local) === withoutCarriage(other);
  const notes = [note, local === null ? 'ausente no projeto' : null, endings ? 'difere somente no fim de linha (CRLF/LF)' : null].filter(Boolean);
  return { scope, path, against, notes, text };
}

/** Versão `--ref`: arquivos do lock e do kit nessa versão. */
async function diffWithRef(options, lock, selected) {
  const { root, ref, gitOptions } = options;
  const source = options.source ?? lockSource(lock, selected);
  const installed = Object.keys(lock.scopes);
  const kit = await loadKit(
    { source, ref, cwd: root, gitOptions },
    { withFiles: true, withCatalog: true, requested: (manifest) => installed.filter((name) => manifest.scopes.has(name)) },
  );
  const dropped = installed.filter((name) => !kit.manifest.scopes.has(name));
  const entries = [];
  for (const scope of selected) {
    const paths = new Set([...Object.keys(lock.scopes[scope].files), ...(kit.files.get(scope) ?? []).map((file) => file.path)]);
    if (scope === CLAUDE_SCOPE) paths.add(CLAUDE_FILE);
    // Nome que só mudou de maiúsculas: uma comparação, sob o nome novo.
    const renamed = new Map();
    for (const path of Object.keys(lock.scopes[scope].files)) {
      const target = scope === CLAUDE_SCOPE ? null : await stillDistributed(root, kit, path);
      if (target === null || target === path) continue;
      renamed.set(target, path);
      paths.delete(path);
      paths.add(target);
    }
    for (const path of paths) {
      let other = kit.catalog.get(path) ?? null;
      if (scope === CLAUDE_SCOPE) other = dropped.includes(scope) ? null : Buffer.from(composeInstalled(kit, lock, dropped));
      const previous = renamed.get(path);
      const local = (await readLocal(root, scope, path)) ?? (previous ? await readLocal(root, scope, previous) : null);
      if (local === null && other === null) continue;
      let note = other === null ? 'retirado do kit nesta versão' : null;
      if (previous) note = `renomeado de ${sanitizeText(previous)}`;
      entries.push(await compare({ scope, path, local, other, note, against: `versão ${kit.ref}` }, gitOptions));
    }
  }
  return entries;
}

/** Sem `--ref`: pendência em incoming ou, na falta dela, a versão instalada. */
async function diffInstalled(options, lock, selected) {
  const { root, gitOptions } = options;
  const entries = [];
  const fetched = new Map();
  const installedVersion = async ({ commit, source }, path) => {
    const from = options.source ?? source;
    const key = JSON.stringify([from, commit]);
    if (!fetched.has(key)) {
      const kit = await loadKit({ source: from, ref: commit, cwd: root, gitOptions }, { requested: [], withCatalog: true });
      fetched.set(key, kit.catalog);
    }
    return fetched.get(key).get(path) ?? null;
  };

  for (const scope of selected) {
    for (const [path, record] of Object.entries(lock.scopes[scope].files)) {
      const local = await readLocal(root, scope, path);
      const pending = await readIncoming(root, path);
      if (pending !== null) {
        entries.push(await compare({ scope, path, local, other: pending, against: 'versão em incoming' }, gitOptions));
        continue;
      }
      if (local !== null && hashOf(local) === record.hash) continue;
      // O bloco instalado é recomposto a partir do lock, sem acessar a fonte.
      const other =
        scope === CLAUDE_SCOPE
          ? Buffer.from(composeScopes(new Map(Object.entries(lock.scopes)), lock.available))
          : await installedVersion(baselineOf(lock.scopes[scope], record), path);
      const version = record.commit ? `(commit ${record.commit.slice(0, 7)})` : lock.scopes[scope].version;
      entries.push(await compare({ scope, path, local, other, against: `versão instalada ${version}` }, gitOptions));
    }
  }
  return entries;
}

/** Não altera o projeto. Devolve somente o que difere. */
export async function diff(options) {
  const lock = await requireLock(options.root);
  const selected = installedTargets(lock, options.scopes);
  const entries = options.ref === undefined ? await diffInstalled(options, lock, selected) : await diffWithRef(options, lock, selected);
  // Um arquivo compartilhado aparece uma vez.
  return [...new Map(entries.filter(Boolean).map((entry) => [entry.path, entry])).values()];
}
