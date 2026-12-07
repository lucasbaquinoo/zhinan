import { SourceError } from './errors.js';
import { redactCredentials, sanitizeText } from './text.js';

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const URL_FORM = /^(?:https|ssh):\/\/(?:[^/@\s]*@)?(?!-)[^/@\s]+(?:\/[^\s]*)?$/i;
const SCP_FORM = /^(?:[A-Za-z0-9_][\w.-]*@)?[A-Za-z0-9_[][\w.[\]-]*:(?!:)[^\s]*$/;
const COMMIT = /^[0-9a-f]{40}$/;
const INVALID_TAG = /[\s~^:?*[\\\u0000-\u001F\u007F]|\.\.|@\{|^\/|\/$|\/\/|\.lock$|\.$/;

const show = (value) => JSON.stringify(redactCredentials(sanitizeText(value)));

/** Devolve { kind: 'url' | 'path', value }. Rejeita antes de qualquer chamada ao git. */
export function parseSource(source) {
  const reject = () => {
    throw new SourceError(`fonte não permitida: ${show(source)}. São aceitos HTTPS, SSH ou um caminho local`);
  };
  if (source === '' || source.startsWith('-') || /[\u0000-\u001F\u007F]/.test(source)) reject();
  if (HAS_SCHEME.test(source)) return URL_FORM.test(source) ? { kind: 'url', value: source } : reject();

  const colon = source.indexOf(':');
  const slash = source.indexOf('/');
  const looksRemote = colon !== -1 && (slash === -1 || colon < slash);
  if (!looksRemote) return { kind: 'path', value: source };
  return SCP_FORM.test(source) ? { kind: 'url', value: source } : reject();
}

/** Devolve { kind: 'commit' | 'tag', value, refspec }. Branches nunca são buscadas (SEC-031). */
export function parseRef(ref) {
  if (COMMIT.test(ref)) return { kind: 'commit', value: ref, refspec: ref };
  if (ref === '' || ref.startsWith('-') || ref.startsWith('refs/') || INVALID_TAG.test(ref)) {
    throw new SourceError(`referência inválida: ${show(ref)}. É aceito o nome de uma tag ou o hash completo de um commit`);
  }
  return { kind: 'tag', value: ref, refspec: `refs/tags/${ref}` };
}
