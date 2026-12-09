import { resolveScopes } from './dependencies.js';
import { ManifestError, PathError } from './errors.js';
import { assertAllowedDeclaration, assertSafeRelativePath, assertUserConfigDestination } from './paths.js';
import { sanitizeText } from './text.js';

export const SUPPORTED_SCHEMA = 1;
export const CLAUDE_SCOPE = 'claude-md';
export const BLOCK_TYPE = 'claude-block';
export const MANIFEST_CONFLICT_POLICIES = ['skip', 'ask'];

const SCOPE_NAME = /^[a-z][a-z0-9-]{0,63}$/;
// `constructor` colidiria com o protótipo dos objetos do lock.
const RESERVED_NAMES = new Set(['claude', 'constructor']);
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const SCOPE_FIELDS = new Set(['description', 'paths', 'requires', 'onConflict', 'claude', 'type', 'userConfig']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isStringList = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string');

function fail(message) {
  throw new ManifestError(`kit.json inválido: ${sanitizeText(message)}`);
}

export const isValidScopeName = (name) => SCOPE_NAME.test(name) && !RESERVED_NAMES.has(name);

const isPathEntry = (item) => typeof item === 'string' || (isObject(item) && Object.keys(item).every((key) => key === 'from' || key === 'to'));

/** `{ from, to }` é a origem no kit e o destino no projeto; um texto vale para os dois. */
function toEntry(item) {
  if (typeof item === 'string') return { from: item, to: item };
  if (typeof item.from !== 'string' || typeof item.to !== 'string') throw new PathError('from e to devem ser textos');
  return { from: item.from, to: item.to };
}

function parseUserConfig(name, raw) {
  const valid = isObject(raw) && Object.keys(raw).every((key) => key === 'from' || key === 'to') && typeof raw.from === 'string' && typeof raw.to === 'string';
  if (!valid) fail(`${name}.userConfig deve ter somente from e to, como textos`);
  assertSafeRelativePath(raw.from);
  assertUserConfigDestination(raw.to);
  return { from: raw.from, to: raw.to };
}

function parseScope(name, raw, { legacy }) {
  if (!isValidScopeName(name)) fail(`nome de scope inválido ou reservado: ${name}`);
  if (!isObject(raw)) fail(`o scope ${name} deve ser um objeto`);
  const extra = Object.keys(raw).filter((field) => !SCOPE_FIELDS.has(field));
  if (extra.length > 0) fail(`campo desconhecido em ${name}: ${extra.join(', ')}`);

  const { description, paths = [], requires = [], onConflict, claude, type, userConfig } = raw;
  if (typeof description !== 'string' || description.trim() === '') fail(`${name}.description é obrigatório`);
  if (!Array.isArray(paths) || !paths.every(isPathEntry)) fail(`${name}.paths deve ser uma lista de textos ou de objetos com from e to`);
  if (!isStringList(requires)) fail(`${name}.requires deve ser uma lista de textos`);
  if (onConflict !== undefined && !MANIFEST_CONFLICT_POLICIES.includes(onConflict)) {
    fail(`${name}.onConflict aceita somente ${MANIFEST_CONFLICT_POLICIES.join(' ou ')}`);
  }
  if (type !== undefined && type !== BLOCK_TYPE) fail(`${name}.type desconhecido: ${type}`);
  if ((type === BLOCK_TYPE) !== (name === CLAUDE_SCOPE)) {
    fail(`o type ${BLOCK_TYPE} é exclusivo e obrigatório no scope ${CLAUDE_SCOPE}`);
  }
  if (type === BLOCK_TYPE) {
    if (paths.length > 0 || claude !== undefined) fail(`${name} não aceita paths nem claude`);
  } else if (paths.length === 0) {
    fail(`${name}.paths não pode ser vazio`);
  }
  if (userConfig !== undefined && type === BLOCK_TYPE) fail(`${name} não aceita userConfig`);

  let entries;
  let config = null;
  try {
    entries = paths.map(toEntry);
    for (const { from, to } of entries) {
      assertSafeRelativePath(from);
      assertAllowedDeclaration(to, { legacy });
    }
    if (claude !== undefined) assertSafeRelativePath(claude);
    if (userConfig !== undefined) config = parseUserConfig(name, userConfig);
  } catch (error) {
    if (error instanceof PathError) fail(`${name}: ${error.message}`);
    throw error;
  }

  // `paths` guarda os destinos; `entries` e `userConfig`, de onde o kit lê cada um.
  return {
    name,
    description: sanitizeText(description),
    paths: entries.map(({ to }) => to),
    entries,
    requires,
    onConflict,
    claude,
    type,
    userConfig: config,
  };
}

/** `legacy` aceita destinos de versões anteriores: só para ler o kit de um commit já instalado. */
export function parseManifest(content, { legacy = false } = {}) {
  let raw;
  try {
    raw = JSON.parse(content);
  } catch {
    fail('não é um JSON válido');
  }
  if (!isObject(raw)) fail('a raiz deve ser um objeto');
  if (raw.schema !== SUPPORTED_SCHEMA) fail(`schema não suportado: ${JSON.stringify(raw.schema)}`);
  if (typeof raw.version !== 'string' || !SEMVER.test(raw.version)) fail('version é obrigatória, no formato semver');
  if (!isObject(raw.scopes) || Object.keys(raw.scopes).length === 0) fail('scopes é obrigatório');
  const extra = Object.keys(raw).filter((field) => !['schema', 'version', 'scopes'].includes(field));
  if (extra.length > 0) fail(`campo desconhecido: ${extra.join(', ')}`);

  const scopes = new Map(Object.entries(raw.scopes).map(([name, scope]) => [name, parseScope(name, scope, { legacy })]));
  for (const scope of scopes.values()) {
    const missing = scope.requires.filter((name) => !scopes.has(name));
    if (missing.length > 0) fail(`${scope.name} requer scope inexistente: ${missing.join(', ')}`);
  }
  resolveScopes(scopes, [...scopes.keys()]);
  return { version: raw.version, scopes };
}
