// Quais scopes do lock registram cada arquivo.
import { CLAUDE_SCOPE } from './manifest.js';

/** O scope `name`, nesta versão do kit, declara `path`? */
function declares(manifest, name, path) {
  return Boolean(manifest.scopes.get(name)?.paths.some((declared) => path === declared || path.startsWith(`${declared}/`)));
}

export const declaringScopes = (manifest, path) => [...manifest.scopes.keys()].filter((name) => declares(manifest, name, path));

/** Registros de `scopes` fora de `handled` cujo arquivo o kit agora declara só em outros. */
export function movedRecords(lock, scopes, handled, manifest) {
  return scopes
    .filter((scope) => scope !== CLAUDE_SCOPE)
    .flatMap((scope) => Object.keys(lock.scopes[scope]?.files ?? {}).map((path) => ({ scope, path })))
    .filter(({ path }) => !handled.has(path))
    .map((record) => ({ ...record, owners: declaringScopes(manifest, record.path) }))
    .filter(({ scope, owners }) => owners.length > 0 && !owners.includes(scope));
}

/** Scopes instalados, fora o bloco, que registram `path`. */
export const scopesRecording = (lock, path) =>
  Object.keys(lock.scopes).filter((name) => name !== CLAUDE_SCOPE && Object.hasOwn(lock.scopes[name].files, path));

/** De qual fonte e commit veio o hash de um registro. */
export const baselineOf = (entry, record) => ({ source: record.source ?? entry.source, commit: record.commit ?? entry.commit });

/** Registro que guarda a versão de origem quando ela difere da do scope. */
export function recordFrom({ hash, origin }, baseline, entry) {
  return {
    hash,
    origin,
    ...(baseline.commit === entry.commit ? {} : { commit: baseline.commit }),
    ...(baseline.source === entry.source ? {} : { source: baseline.source }),
  };
}

/** Algum dos donos do item ainda não registrava o arquivo: há uma transferência. */
const hasNewOwner = (lock, { scopes, path, renamedFrom }) =>
  scopes.some((name) => ![path, renamedFrom].some((known) => known !== undefined && Object.hasOwn(lock.scopes[name]?.files ?? {}, known)));

/** Scopes que saíram do kit e perdem arquivos para esta execução: nome -> novos donos. */
export function supersededScopes(lock, items, { source, manifest }) {
  const result = new Map();
  for (const [name, entry] of Object.entries(lock.scopes)) {
    if (name === CLAUDE_SCOPE || manifest.scopes.has(name) || entry.source !== source) continue;
    const taken = items.filter(
      (item) =>
        item.kind === 'file' &&
        [item.path, item.renamedFrom].some((path) => path !== undefined && Object.hasOwn(entry.files, path)) &&
        hasNewOwner(lock, item),
    );
    if (taken.length > 0) result.set(name, [...new Set(taken.flatMap((item) => item.scopes))]);
  }
  return result;
}

/**
 * Um scope superado que continua no lock perde o fragmento. Quem o exigia passa a
 * exigir também os novos donos, ou somente eles se o scope saiu do lock.
 */
export function replaceSuperseded(scopes, superseded) {
  return Object.fromEntries(
    Object.entries(scopes).map(([name, entry]) => {
      if (superseded.has(name)) return [name, { ...entry, requires: [], fragment: null }];
      if (!entry.requires.some((dependency) => superseded.has(dependency))) return [name, entry];
      const requires = entry.requires.flatMap((dependency) => {
        if (!superseded.has(dependency)) return [dependency];
        return [...(Object.hasOwn(scopes, dependency) ? [dependency] : []), ...superseded.get(dependency)];
      });
      return [name, { ...entry, requires: [...new Set(requires)].filter((dependency) => dependency !== name) }];
    }),
  );
}

/**
 * Grava os registros dos itens planejados sobre `scopes`, já com os metadados dos
 * scopes desta execução. Outro scope que registre o arquivo é atualizado junto. Perde
 * o registro um scope desta execução que não o declara mais, ou um scope superado
 * (ver `supersededScopes`). Um scope instalado fora da execução o mantém.
 */
export function recordFiles(scopes, items, kit, superseded = new Map()) {
  const { manifest } = kit;
  const result = { ...scopes };
  for (const item of items) {
    const { scope, path, hash, origin, renamedFrom } = item;
    const owners = item.scopes ?? [scope];
    const names = item.kind === 'block' ? owners : [...new Set([...owners, ...Object.keys(result)])];
    for (const name of names) {
      if (!owners.includes(name) && name === CLAUDE_SCOPE) continue;
      const entry = result[name] ?? { files: {} };
      const files = { ...entry.files };
      const had = Object.hasOwn(files, path) || (renamedFrom !== undefined && Object.hasOwn(files, renamedFrom));
      if (!owners.includes(name) && !had) continue;
      if (renamedFrom !== undefined) delete files[renamedFrom];
      const moved = !owners.includes(name) && (kit.resolved.includes(name) || superseded.has(name));
      if (moved) delete files[path];
      else files[path] = item.kind === 'block' ? { hash, origin } : recordFrom(item, kit, entry);
      if (moved && !manifest.scopes.has(name) && Object.keys(files).length === 0) delete result[name];
      else result[name] = { ...entry, files };
    }
  }
  return result;
}
