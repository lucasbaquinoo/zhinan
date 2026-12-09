export const IGNORE_FILE = '.gitignore';
export const IGNORE_ENTRY = '.zhinan/';

// Formas que o git trata como a pasta `.zhinan` inteira.
const COVERS_STATE_DIR = /^\/?\.zhinan\/?$/;
// O arquivo é lido como latin1 para preservar cada byte; nessa leitura o BOM UTF-8 vira \u00ef\u00bb\u00bf.
const BOM = /^\u00ef\u00bb\u00bf/;

const isCovered = (line) => COVERS_STATE_DIR.test(line.replace(/\r$/, '').replace(BOM, '').trimEnd());

/**
 * Conteúdo do `.gitignore` com `.zhinan/` ignorada, ou null se ele já a ignora.
 * `buffer` null = o arquivo não existe. O restante do arquivo não muda.
 */
export function ensureIgnored(buffer) {
  if (buffer === null) return Buffer.from(`${IGNORE_ENTRY}\n`);
  const text = buffer.toString('latin1');
  if (text.split('\n').some(isCovered)) return null;

  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const separator = text === '' || text.endsWith('\n') ? '' : eol;
  return Buffer.concat([buffer, Buffer.from(`${separator}${IGNORE_ENTRY}${eol}`, 'latin1')]);
}
