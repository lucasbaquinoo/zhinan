import { ManifestError } from './errors.js';
import { sanitizeText } from './text.js';

// Campos cujo valor nunca pode vir preenchido no modelo do kit (SEC-020, SEC-021).
const SECRET_KEY = /token|secret|password|senha|key/i;
const PLACEHOLDER = /^<[^<>\n]+>$/;

export const isPlaceholder = (value) => typeof value === 'string' && PLACEHOLDER.test(value.trim());

function* strings(value, key = '') {
  if (typeof value === 'string') yield [key, value];
  else if (Array.isArray(value)) for (const item of value) yield* strings(item, key);
  else if (value !== null && typeof value === 'object') {
    for (const [name, item] of Object.entries(value)) yield* strings(item, name);
  }
}

/**
 * O modelo do arquivo do usuário vai para o projeto sem revisão: precisa ser um JSON
 * cujos campos secretos estão vazios ou marcados como `<exemplo>`.
 */
export function assertPlaceholderTemplate(text, path) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ManifestError(`modelo de configuração inválido (não é JSON): ${sanitizeText(path)}`);
  }
  for (const [key, value] of strings(parsed)) {
    if (SECRET_KEY.test(key) && value !== '' && !isPlaceholder(value)) {
      throw new ManifestError(`modelo de configuração com valor real em "${sanitizeText(key)}": ${sanitizeText(path)}`);
    }
  }
}
