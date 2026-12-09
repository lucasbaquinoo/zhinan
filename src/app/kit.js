import { containsMarker } from '../domain/claude-block.js';
import { resolveScopes } from '../domain/dependencies.js';
import { ManifestError, SourceError } from '../domain/errors.js';
import { MAX_FILES } from '../domain/limits.js';
import { parseManifest } from '../domain/manifest.js';
import { assertAllowedFile, assertNoCaseCollisions } from '../domain/paths.js';
import { assertPlaceholderTemplate } from '../domain/user-config.js';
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

/** Lê `from` no kit e devolve os arquivos já com o caminho de destino `to`. */
async function readEntry(reader, { from, to }) {
  const found = await reader.readTree([from]);
  return found.map(({ path, content }) => ({ path: path === from ? to : `${to}${path.slice(from.length)}`, content }));
}

/** Modelos dos arquivos de configuração do usuário dos scopes: Map scope -> { path, content }. */
async function readUserConfigs(reader, manifest, resolved) {
  const configs = new Map();
  for (const name of resolved) {
    const { userConfig } = manifest.scopes.get(name);
    if (!userConfig) continue;
    const content = await reader.readFile(userConfig.from);
    if (content === null) throw new ManifestError(`modelo de configuração não encontrado no kit: ${userConfig.from}`);
    const text = content.toString('utf8');
    assertPlaceholderTemplate(text, userConfig.from);
    configs.set(name, { path: userConfig.to, content: Buffer.from(text, 'utf8') });
  }
  return configs;
}

async function readScopeFiles(reader, manifest, resolved, options) {
  const all = new Set();
  const files = new Map();
  for (const name of resolved) {
    const found = [];
    for (const entry of manifest.scopes.get(name).entries) found.push(...(await readEntry(reader, entry)));
    files.set(name, found);
    for (const file of found) all.add(assertAllowedFile(file.path, options));
  }
  if (all.size > MAX_FILES) throw new SourceError(`o kit excede o limite de ${MAX_FILES} arquivos`);
  assertNoCaseCollisions([...all]);
  return files;
}

/** Todos os arquivos que o kit distribui nesta versão: Map caminho -> conteúdo. */
async function readCatalog(reader, manifest, options) {
  const all = await readScopeFiles(reader, manifest, resolveScopes(manifest.scopes, [...manifest.scopes.keys()]), options);
  return new Map([...all.values()].flat().map(({ path, content }) => [path, content]));
}

/**
 * Lê e valida o kit. `requested` null = todos os scopes; uma função escolhe a partir
 * do manifesto. Os arquivos só são lidos com `withFiles` (dos scopes resolvidos) e
 * `withCatalog` (de todos).
 */
export function loadKit({ source, ref, cwd, gitOptions }, { requested = null, withFiles = false, withCatalog = false, legacy = false } = {}) {
  return withKitSource({ source, ref, cwd, ...gitOptions }, async (reader) => {
    const raw = await reader.readFile(MANIFEST_PATH);
    if (raw === null) throw new ManifestError(`${MANIFEST_PATH} não encontrado nesta versão do kit`);
    const manifest = parseManifest(raw.toString('utf8'), { legacy });
    const wanted = typeof requested === 'function' ? await requested(manifest) : requested;
    const resolved = resolveScopes(manifest.scopes, wanted ?? [...manifest.scopes.keys()]);

    const fragments = new Map();
    for (const name of resolved) fragments.set(name, await readFragment(reader, manifest.scopes.get(name)));
    const files = withFiles ? await readScopeFiles(reader, manifest, resolved, { legacy }) : new Map();
    const userConfigs = withFiles ? await readUserConfigs(reader, manifest, resolved) : new Map();

    const catalog = withCatalog ? await readCatalog(reader, manifest, { legacy }) : null;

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
      userConfigs,
      catalog,
    };
  });
}
