import { CLAUDE_FILE, composeScopes, readBlock } from '../domain/claude-block.js';
import { installedTargets } from '../domain/dependencies.js';
import { hashOf } from '../domain/hash.js';
import { CLAUDE_SCOPE } from '../domain/manifest.js';
import { baselineOf } from '../domain/records.js';
import { sanitizeText } from '../domain/text.js';
import { diffContents } from '../infra/diff.js';
import { readOptional } from '../infra/destination.js';
import { readIncoming } from './incoming.js';
import { loadKit } from './kit.js';
import { requireLock } from './update.js';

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

/** Compara com a pendência em incoming ou, na falta dela, com a versão instalada. */
async function diffInstalled(options, lock, selected) {
  const { root, gitOptions } = options;
  const entries = [];
  const fetched = new Map();
  const installedVersion = async ({ commit, source }, path) => {
    const key = JSON.stringify([source, commit]);
    if (!fetched.has(key)) {
      // A versão instalada pode ser anterior à mudança dos docs para `.zhinan/docs`.
      const kit = await loadKit({ source, ref: commit, cwd: root, gitOptions }, { requested: [], withCatalog: true, legacy: true });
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
  const entries = await diffInstalled(options, lock, installedTargets(lock, options.scopes));
  // Um arquivo compartilhado aparece uma vez.
  return [...new Map(entries.filter(Boolean).map((entry) => [entry.path, entry])).values()];
}
