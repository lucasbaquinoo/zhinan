import { hashOf } from '../domain/hash.js';
import { ACTIONS, STATES } from '../domain/plan.js';
import { readOptional } from '../infra/destination.js';

// Leitura e escrita só para o dono: o arquivo pode guardar um token (SEC-020).
export const USER_CONFIG_MODE = 0o600;

/**
 * Arquivos de configuração do usuário dos scopes desta execução. São criados só se não
 * existirem e nunca entram no lock: depois de criados, são do usuário.
 */
export async function planUserConfigs(root, kit) {
  const items = [];
  for (const [scope, { path, content }] of kit.userConfigs) {
    const current = await readOptional(root, path);
    const base = { scope, path, kind: 'config', content, current, hash: hashOf(content), expected: current === null ? null : hashOf(current) };
    items.push(
      current === null
        ? { ...base, mode: USER_CONFIG_MODE, state: STATES.CONFIG_NEW, action: ACTIONS.INSTALL }
        : { ...base, state: STATES.CONFIG_KEPT, action: ACTIONS.KEEP },
    );
  }
  return items;
}

/** Sem permissões no estilo POSIX o arquivo é criado, mas o acesso não fica restrito. */
export function warnPermissions(items, warn, platform = process.platform) {
  if (platform !== 'win32') return;
  for (const item of items.filter((entry) => entry.action === ACTIONS.INSTALL)) {
    warn(`${item.path}: o sistema não aplica a restrição de acesso (0600); proteja o arquivo, pois ele pode guardar um token`);
  }
}

// Variável que substitui o campo `token` de cada config.
const TOKEN_VARIABLES = {
  '.zhinan/jira.json': 'JIRA_API_TOKEN',
  '.zhinan/git.json': 'GITHUB_TOKEN ou GITLAB_TOKEN',
};

/** O que o usuário precisa fazer depois de criarmos o arquivo. */
export function configNotes(items) {
  return items
    .filter((item) => item.kind === 'config' && item.action === ACTIONS.INSTALL)
    .map((item) => `preencha ${item.path} (substitua os valores entre < >); o token também pode vir da variável ${TOKEN_VARIABLES[item.path]}`);
}
