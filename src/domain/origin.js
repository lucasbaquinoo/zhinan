import { SourceError } from './errors.js';

const isFilled = (value) => typeof value === 'string' && value !== '';

/** Origem do kit determinada pelo próprio pacote: repositório oficial e tag da versão. */
export function officialOrigin(pkg) {
  const url = pkg?.repository?.url;
  if (!isFilled(url) || !isFilled(pkg.version)) throw new SourceError('o package.json da CLI não declara repository.url e version');
  return { source: url.replace(/^git\+/, ''), ref: `v${pkg.version}` };
}
