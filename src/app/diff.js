import { CLAUDE_FILE, composeScopes, readBlock } from '../domain/claude-block.js';
import { installedTargets } from '../domain/dependencies.js';
import { DestinationError } from '../domain/errors.js';
import { hashOf } from '../domain/hash.js';
import { CLAUDE_SCOPE } from '../domain/manifest.js';
import { versionOf } from '../domain/records.js';
import { sanitizeText } from '../domain/text.js';
import { readBase } from '../infra/base.js';
import { diffContents } from '../infra/diff.js';
import { readOptional } from '../infra/destination.js';
import { readIncoming } from './incoming.js';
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

async function installedCopy(root, scope, path, record, version) {
  const content = await readBase(root, record.hash);
  if (content !== null) return content;
  throw new DestinationError(
    `a cópia original de ${path} está ausente ou foi alterada (versão instalada ${sanitizeText(version)}); ` +
      `para recriá-la, execute \`npx zhinan@${sanitizeText(version)} install ${scope}\``,
  );
}

/** Compara com a pendência em incoming ou, na falta dela, com o original instalado. */
async function diffInstalled(options, lock, selected) {
  const { root, gitOptions } = options;
  const entries = [];

  for (const scope of selected) {
    for (const [path, record] of Object.entries(lock.scopes[scope].files)) {
      const local = await readLocal(root, scope, path);
      const pending = await readIncoming(root, path);
      if (pending !== null) {
        entries.push(await compare({ scope, path, local, other: pending, against: 'versão em incoming' }, gitOptions));
        continue;
      }
      if (local !== null && hashOf(local) === record.hash) continue;
      const version = versionOf(lock.scopes[scope], record);
      // O bloco instalado é recomposto a partir do lock.
      const other =
        scope === CLAUDE_SCOPE
          ? Buffer.from(composeScopes(new Map(Object.entries(lock.scopes)), lock.available))
          : await installedCopy(root, scope, path, record, version);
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
