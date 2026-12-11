import { basePath } from '../infra/base.js';

/**
 * Escritas das cópias originais dos arquivos planejados. O hash registrado no lock é o
 * do kit, inclusive quando o arquivo do projeto é mantido.
 */
export function baseWrites(items) {
  const copies = new Map(items.filter((item) => item.kind === 'file').map((item) => [basePath(item.hash), item.content]));
  return [...copies].map(([path, content]) => ({ path, content }));
}
