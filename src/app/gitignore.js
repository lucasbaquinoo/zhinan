import { IGNORE_FILE, ensureIgnored } from '../domain/gitignore.js';
import { hashOf } from '../domain/hash.js';
import { ACTIONS, STATES } from '../domain/plan.js';
import { readOptional, trackedFiles } from '../infra/destination.js';

/**
 * A pasta `.zhinan/` guarda estado local, padrões e configuração com segredo: nunca vai
 * para o git. Devolve o item do plano, ou null se o `.gitignore` já a ignora.
 */
export async function planGitignore(root) {
  const current = await readOptional(root, IGNORE_FILE);
  const content = ensureIgnored(current);
  if (content === null) return null;
  const created = current === null;
  return {
    scope: 'gitignore',
    path: IGNORE_FILE,
    kind: 'ignore',
    current,
    content,
    hash: hashOf(content),
    expected: created ? null : hashOf(current),
    state: created ? STATES.NEW : STATES.PROJECT,
    action: created ? ACTIONS.INSTALL : ACTIONS.UPDATE,
  };
}

/** Ignorar uma pasta não desrastreia o que o git já versiona nela. */
export async function warnTracked(root, { gitOptions, warn }) {
  const tracked = await trackedFiles(root, '.zhinan', gitOptions);
  if (tracked.length === 0) return;
  warn(`o git já rastreia arquivos em .zhinan/ (ex.: ${tracked[0]}); ignorar a pasta não os remove: use git rm -r --cached .zhinan`);
}
