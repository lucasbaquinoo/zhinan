import { PathError } from './errors.js';
import { sanitizeText } from './text.js';

// Allowlist fixa na CLI: a fonte não pode ampliar os destinos (SEC-010).
export const ALLOWED_ROOTS = ['.zhinan/docs', '.claude/agents', '.claude/commands', '.claude/scripts'];

// Únicos arquivos do usuário que um scope pode criar dentro de `.zhinan/` (SEC-010).
export const USER_CONFIG_PATHS = ['.zhinan/jira.json', '.zhinan/git.json'];

const FORBIDDEN_SEGMENTS = new Set(['.git', '.zhinan']);
const FORBIDDEN_FILES = new Set(['claude.md', 'claude.local.md']);

export function assertSafeRelativePath(path) {
  const invalid =
    typeof path !== 'string' ||
    path === '' ||
    path !== sanitizeText(path) ||
    /[\n\t\\]/.test(path) ||
    path.startsWith('/') ||
    /^[A-Za-z]:/.test(path) ||
    path.split('/').some((segment) => segment === '' || segment === '.' || segment === '..');
  if (invalid) throw new PathError(`caminho inválido: ${JSON.stringify(sanitizeText(path))}`);
  return path;
}

// A exceção vale só com a grafia exata: `.ZHINAN/docs` continua proibido.
const isStateDocs = (path) => path === '.zhinan/docs' || path.startsWith('.zhinan/docs/');

function assertNotSensitive(path) {
  const segments = (isStateDocs(path) ? path.slice('.zhinan/'.length) : path).toLowerCase().split('/');
  if (segments.some((s) => FORBIDDEN_SEGMENTS.has(s)) || FORBIDDEN_FILES.has(segments.at(-1))) {
    throw new PathError(`destino não permitido: ${path}`);
  }
}

const inside = (path, roots) => roots.some((root) => path === root || path.startsWith(`${root}/`));

/** Valida um destino de `paths`: um dos permitidos ou algo dentro deles. */
export function assertAllowedDeclaration(path) {
  assertSafeRelativePath(path);
  assertNotSensitive(path);
  if (!inside(path, ALLOWED_ROOTS)) throw new PathError(`destino não permitido: ${path}`);
  return path;
}

/** Valida um arquivo a instalar: precisa estar estritamente dentro de um destino. */
export function assertAllowedFile(path) {
  assertAllowedDeclaration(path);
  if (ALLOWED_ROOTS.includes(path)) throw new PathError(`destino não permitido: ${path}`);
  return path;
}

/** Os destinos de configuração do usuário são fixos. */
export function assertUserConfigDestination(path) {
  assertSafeRelativePath(path);
  if (!USER_CONFIG_PATHS.includes(path)) throw new PathError(`destino não permitido para configuração: ${path}`);
  return path;
}

/** Chave de comparação em sistemas de arquivos sem distinção de maiúsculas. */
export const pathKey = (path) => path.normalize('NFC').toLowerCase();

export function assertNoCaseCollisions(paths) {
  const seen = new Map();
  for (const path of paths) {
    const key = pathKey(path);
    if (seen.has(key) && seen.get(key) !== path) {
      throw new PathError(`caminhos que colidem entre si: ${seen.get(key)} e ${path}`);
    }
    seen.set(key, path);
  }
}
