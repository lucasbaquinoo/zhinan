export const CONFLICT_FLAGS = ['ask', 'skip', 'new', 'backup'];

export const STATES = {
  NEW: 'novo',
  IDENTICAL: 'idêntico',
  MANAGED_INTACT: 'gerenciado intacto',
  MANAGED_EDITED: 'gerenciado editado',
  FOREIGN: 'estranho',
  PROJECT: 'do projeto',
  MISSING: 'ausente',
  RETIRED: 'retirado do kit',
  CONFIG_NEW: 'novo, não gerenciado',
  CONFIG_KEPT: 'preservado, não gerenciado',
};

export const ACTIONS = {
  INSTALL: 'instalar',
  UPDATE: 'atualizar',
  KEEP: 'manter',
  INCOMING: 'salvar em incoming',
  REPLACE: 'substituir com backup',
  ASK: 'perguntar',
  REMOVE: 'remover com backup',
  RELEASE: 'deixar de gerenciar',
};

export const ORIGINS = { INSTALLED: 'installed', PREEXISTING: 'preexisting', KEPT: 'kept' };

/** Precedência: --on-conflict, depois o scope, depois `ask`. */
export const conflictPolicy = (flag, scopePolicy) => flag ?? scopePolicy ?? 'ask';

/** Ações disponíveis para um arquivo estranho, por decisão ou política. */
const FOREIGN_OUTCOMES = {
  skip: { action: ACTIONS.KEEP, origin: ORIGINS.KEPT },
  new: { action: ACTIONS.INCOMING, origin: ORIGINS.KEPT },
  backup: { action: ACTIONS.REPLACE, origin: ORIGINS.INSTALLED },
  ask: { action: ACTIONS.ASK, origin: ORIGINS.KEPT },
};

export const decideForeign = (item, decision) => ({ ...item, ...FOREIGN_OUTCOMES[decision] });

/**
 * Classifica um item comparando hashes. `localHash` é null se não existe no destino;
 * `record` é o registro do lock, se houver.
 */
export function classify({ localHash, kitHash, record, flag, scopePolicy }) {
  const managed = record?.origin === ORIGINS.INSTALLED;

  if (localHash === null) {
    return { state: STATES.NEW, action: ACTIONS.INSTALL, origin: ORIGINS.INSTALLED };
  }
  if (localHash === kitHash) {
    return { state: STATES.IDENTICAL, action: ACTIONS.KEEP, origin: managed ? ORIGINS.INSTALLED : ORIGINS.PREEXISTING };
  }
  if (managed && localHash === record.hash) {
    return { state: STATES.MANAGED_INTACT, action: ACTIONS.UPDATE, origin: ORIGINS.INSTALLED };
  }
  if (managed) {
    // Edição do usuário só é substituída com pedido explícito na linha de comando.
    let action = kitHash === record.hash ? ACTIONS.KEEP : ACTIONS.INCOMING;
    if (flag === 'backup') action = ACTIONS.REPLACE;
    return { state: STATES.MANAGED_EDITED, action, origin: ORIGINS.INSTALLED };
  }
  return decideForeign({ state: STATES.FOREIGN }, conflictPolicy(flag, scopePolicy));
}

/**
 * Destino de um arquivo registrado no lock que vai deixar de ser do kit. Só é apagado
 * o que a CLI instalou e continua com o hash registrado.
 */
export function classifyRemoval({ localHash, record }) {
  if (localHash === null) return { state: STATES.MISSING, action: ACTIONS.RELEASE };
  if (record.origin !== ORIGINS.INSTALLED) return { state: STATES.PROJECT, action: ACTIONS.RELEASE };
  if (localHash !== record.hash) return { state: STATES.MANAGED_EDITED, action: ACTIONS.RELEASE };
  return { state: STATES.MANAGED_INTACT, action: ACTIONS.REMOVE };
}

/** Arquivos registrados nos `scopes` do lock que não existem mais em `kitPaths`. */
export function findRetired(lock, scopes, kitPaths) {
  const retired = new Map();
  for (const scope of scopes) {
    for (const [path, record] of Object.entries(lock.scopes[scope]?.files ?? {})) {
      if (!kitPaths.has(path) && !retired.has(path)) retired.set(path, { scope, path, record });
    }
  }
  return [...retired.values()];
}

export const writesToProject = (action) =>
  action === ACTIONS.INSTALL || action === ACTIONS.UPDATE || action === ACTIONS.REPLACE;

export const changesProject = (action) => writesToProject(action) || action === ACTIONS.REMOVE;

/** Só arquivos e o bloco entram no lock; configuração do usuário e `.gitignore` não. */
export const recorded = (items) => items.filter((item) => item.kind === 'file' || item.kind === 'block');
