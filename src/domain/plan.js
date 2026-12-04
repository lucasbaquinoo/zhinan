export const CONFLICT_FLAGS = ['ask', 'skip', 'new', 'backup'];

export const STATES = {
  NEW: 'novo',
  IDENTICAL: 'idêntico',
  MANAGED_INTACT: 'gerenciado intacto',
  MANAGED_EDITED: 'gerenciado editado',
  FOREIGN: 'estranho',
};

export const ACTIONS = {
  INSTALL: 'instalar',
  UPDATE: 'atualizar',
  KEEP: 'manter',
  INCOMING: 'salvar em incoming',
  REPLACE: 'substituir com backup',
  ASK: 'perguntar',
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

export const writesToProject = (action) =>
  action === ACTIONS.INSTALL || action === ACTIONS.UPDATE || action === ACTIONS.REPLACE;
