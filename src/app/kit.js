import { containsMarker } from '../domain/claude-block.js';
import { resolveScopes } from '../domain/dependencies.js';
import { ManifestError, SourceError } from '../domain/errors.js';
import { MAX_FILES } from '../domain/limits.js';
import { parseManifest } from '../domain/manifest.js';
import { assertAllowedFile, assertNoCaseCollisions } from '../domain/paths.js';
import { sanitizeText } from '../domain/text.js';
import { withKitSource } from '../infra/git-source.js';

const MANIFEST_PATH = 'kit.json';

async function readFragment(reader, scope) {
  if (scope.claude === undefined) return null;
  const content = await reader.readFile(scope.claude);
  if (content === null) throw new ManifestError(`fragmento não encontrado no kit: ${scope.claude}`);
  const text = sanitizeText(content.toString('utf8')).trim();
  if (containsMarker(text)) throw new ManifestError(`o fragmento ${scope.claude} contém marcadores do zhinan`);
  return text;
}

async function readScopeFiles(reader, manifest, resolved) {
  const owned = new Set();
  const files = new Map();
  for (const name of resolved) {
    const { paths } = manifest.scopes.get(name);
    const found = paths.length === 0 ? [] : await reader.readTree(paths);
    // Um arquivo compartilhado entre scopes pertence ao primeiro, na ordem das dependências.
    files.set(name, found.filter((file) => !owned.has(file.path)));
    for (const file of found) owned.add(assertAllowedFile(file.path));
  }
  if (owned.size > MAX_FILES) throw new SourceError(`o kit excede o limite de ${MAX_FILES} arquivos`);
  assertNoCaseCollisions([...owned]);
  return files;
}

/** Todos os arquivos que o kit distribui nesta versão: Map caminho -> conteúdo. */
async function readCatalog(reader, manifest) {
  const all = await readScopeFiles(reader, manifest, resolveScopes(manifest.scopes, [...manifest.scopes.keys()]));
  return new Map([...all.values()].flat().map(({ path, content }) => [path, content]));
}

/**
 * Lê e valida o kit. `requested` null = todos os scopes; uma função escolhe a partir
 * do manifesto. Os arquivos só são lidos com `withFiles` (dos scopes resolvidos) e
 * `withCatalog` (de todos).
 */
export function loadKit({ source, ref, cwd, gitOptions }, { requested = null, withFiles = false, withCatalog = false } = {}) {
  return withKitSource({ source, ref, cwd, ...gitOptions }, async (reader) => {
    const raw = await reader.readFile(MANIFEST_PATH);
    if (raw === null) throw new ManifestError(`${MANIFEST_PATH} não encontrado nesta versão do kit`);
    const manifest = parseManifest(raw.toString('utf8'));
    const wanted = typeof requested === 'function' ? await requested(manifest) : requested;
    const resolved = resolveScopes(manifest.scopes, wanted ?? [...manifest.scopes.keys()]);

    const fragments = new Map();
    for (const name of resolved) fragments.set(name, await readFragment(reader, manifest.scopes.get(name)));
    const files = withFiles ? await readScopeFiles(reader, manifest, resolved) : new Map();

    const catalog = withCatalog ? await readCatalog(reader, manifest) : null;

    return {
      manifest,
      version: manifest.version,
      source: reader.source,
      ref: reader.ref,
      commit: reader.commit,
      requested: wanted ?? resolved,
      resolved,
      fragments,
      files,
      catalog,
    };
  });
}
