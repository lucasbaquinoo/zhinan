import { CLAUDE_FILE, containsMarker } from './claude-block.js';
import { LockError, PathError } from './errors.js';
import { HASH_FORMAT } from './hash.js';
import { CLAUDE_SCOPE, isValidScopeName } from './manifest.js';
import { assertAllowedFile } from './paths.js';
import { ORIGINS } from './plan.js';
import { sanitizeText } from './text.js';

export const LOCK_PATH = '.zhinan/lock.json';
const LOCK_SCHEMA = 1;
const COMMIT = /^[0-9a-f]{40}$/;
const TEXT_FIELDS = ['source', 'ref', 'version'];

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNameList = (value) => Array.isArray(value) && value.every((n) => typeof n === 'string' && isValidScopeName(n));

function fail(message) {
  throw new LockError(`${LOCK_PATH} inválido: ${message}`);
}

export const emptyLock = () => ({ schema: LOCK_SCHEMA, available: [], scopes: {} });

function validateFile(scopeName, path, record) {
  if (scopeName === CLAUDE_SCOPE) {
    if (path !== CLAUDE_FILE) fail(`caminho não permitido: ${JSON.stringify(path)}`);
  } else {
    try {
      // Locks de versões anteriores registram os docs em `docs/`: só servem para retirá-los.
      assertAllowedFile(path, { legacy: true });
    } catch (error) {
      if (error instanceof PathError) fail(error.message);
      throw error;
    }
  }
  if (!isObject(record) || !HASH_FORMAT.test(record.hash) || !Object.values(ORIGINS).includes(record.origin)) {
    fail(`registro malformado em ${scopeName}`);
  }
  if (record.commit !== undefined && !COMMIT.test(record.commit)) fail(`commit malformado em ${scopeName}`);
  if (record.source !== undefined && typeof record.source !== 'string') fail(`source malformado em ${scopeName}`);
}

function validateScope(name, scope) {
  if (!isValidScopeName(name) || !isObject(scope)) fail('scope malformado');
  if (TEXT_FIELDS.some((field) => typeof scope[field] !== 'string')) fail(`campos ausentes em ${name}`);
  if (!COMMIT.test(scope.commit)) fail(`commit malformado em ${name}`);
  if (!isNameList(scope.requires)) fail(`requires malformado em ${name}`);
  if (scope.fragment !== null && typeof scope.fragment !== 'string') fail(`fragment malformado em ${name}`);
  // O fragmento vai para o CLAUDE.md: vale a mesma regra aplicada ao kit (SEC-010).
  if (scope.fragment !== null && (containsMarker(scope.fragment) || sanitizeText(scope.fragment) !== scope.fragment)) {
    fail(`fragment com conteúdo não permitido em ${name}`);
  }
  if (!isObject(scope.files)) fail(`files malformado em ${name}`);
  for (const [path, record] of Object.entries(scope.files)) validateFile(name, path, record);
}

/** O lock é versionado no projeto e tratado como entrada não confiável (SEC-010). */
export function parseLock(content) {
  let lock;
  try {
    lock = JSON.parse(content);
  } catch {
    fail('não é um JSON válido');
  }
  if (!isObject(lock) || lock.schema !== LOCK_SCHEMA) fail('schema não suportado');
  if (!isNameList(lock.available)) fail('available malformado');
  if (!isObject(lock.scopes)) fail('scopes malformado');
  for (const [name, scope] of Object.entries(lock.scopes)) validateScope(name, scope);
  return lock;
}

export const serializeLock = (lock) => `${JSON.stringify(lock, null, 2)}\n`;
