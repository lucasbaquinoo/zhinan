import { sanitizeText } from '../domain/text.js';

/** Diz qual scope instalar ou atualizar para os arquivos que mudaram de dono. */
export function warnMoved(moved, lock, warn) {
  const groups = new Map();
  for (const { scope, path, owners } of moved) {
    const owner = owners.find((name) => Object.hasOwn(lock.scopes, name)) ?? owners[0];
    const key = JSON.stringify([scope, owner]);
    groups.set(key, [...(groups.get(key) ?? []), sanitizeText(path)]);
  }
  for (const [key, paths] of groups) {
    const [scope, owner] = JSON.parse(key);
    const command = Object.hasOwn(lock.scopes, owner) ? 'update' : 'install';
    warn(
      `passaram de ${scope} para ${owner} e continuam registrados em ${scope}: ${paths.join(', ')}. ` +
        `Rode \`zhinan ${command} ${owner}\` com esta versão`,
    );
  }
}
