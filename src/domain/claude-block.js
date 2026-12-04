import { resolveScopes } from './dependencies.js';
import { ClaudeBlockError } from './errors.js';

export const CLAUDE_FILE = 'CLAUDE.md';
export const BEGIN_MARKER = '<!-- zhinan:begin -->';
export const END_MARKER = '<!-- zhinan:end -->';

// O arquivo é tratado como latin1 para que cada byte fora do bloco seja preservado.
const UTF8_BOM = Buffer.from('﻿', 'utf8').toString('latin1');
const toBytes = (text) => Buffer.from(text, 'utf8').toString('latin1');
const fromBytes = (text) => Buffer.from(text, 'latin1').toString('utf8');

export const composeFragments = (fragments) =>
  fragments
    .filter(Boolean)
    .map((fragment) => fragment.replace(/\r\n/g, '\n').trim())
    .join('\n\n');

/**
 * Compõe o bloco a partir dos scopes instalados. `entries` é um Map
 * nome -> { requires, fragment }; `order` define o desempate entre independentes.
 */
export function composeScopes(entries, order) {
  const names = [...new Set([...order, ...entries.keys()])].filter((name) => entries.has(name));
  return composeFragments(resolveScopes(entries, names).map((name) => entries.get(name).fragment));
}

export const containsMarker = (text) => text.includes(BEGIN_MARKER) || text.includes(END_MARKER);

function markerLines(lines, marker) {
  return lines.flatMap((line, index) => {
    const text = line.startsWith(UTF8_BOM) ? line.slice(UTF8_BOM.length) : line;
    return text.trim() === marker ? [index] : [];
  });
}

function locate(buffer) {
  const lines = buffer.toString('latin1').split('\n');
  const begins = markerLines(lines, BEGIN_MARKER);
  const ends = markerLines(lines, END_MARKER);
  if (begins.length === 0 && ends.length === 0) return null;
  if (begins.length !== 1 || ends.length !== 1 || begins[0] > ends[0]) {
    throw new ClaudeBlockError(`${CLAUDE_FILE} tem marcadores do zhinan sem par ou duplicados`);
  }
  return { lines, begin: begins[0], end: ends[0] };
}

/** Conteúdo atual do bloco, ou null se não houver bloco. `buffer` null = sem arquivo. */
export function readBlock(buffer) {
  const found = buffer === null ? null : locate(buffer);
  if (found === null) return null;
  const inner = found.lines.slice(found.begin + 1, found.end).map((line) => line.replace(/\r$/, ''));
  return fromBytes(inner.join('\n'));
}

export const wrapBlock = (content, eol = '\n') =>
  [BEGIN_MARKER, ...(content === '' ? [] : content.split('\n')), END_MARKER].join(eol);

/** Insere ou substitui somente o bloco; o restante do arquivo não muda. */
export function writeBlock(buffer, content) {
  if (buffer === null) return Buffer.from(`${wrapBlock(content)}\n`, 'utf8');

  const text = buffer.toString('latin1');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const block = toBytes(wrapBlock(content, eol));
  const found = locate(buffer);

  if (found === null) {
    let separator = '';
    if (text !== '') separator = text.endsWith('\n') ? eol : eol + eol;
    return Buffer.from(`${text}${separator}${block}${eol}`, 'latin1');
  }

  const { lines, begin, end } = found;
  const before = lines.slice(0, begin).map((line) => `${line}\n`).join('');
  const bom = lines[begin].startsWith(UTF8_BOM) ? UTF8_BOM : '';
  const carriage = lines[end].endsWith('\r') ? '\r' : '';
  const after = end + 1 < lines.length ? `\n${lines.slice(end + 1).join('\n')}` : '';
  return Buffer.from(`${before}${bom}${block}${carriage}${after}`, 'latin1');
}

/** Retira somente o bloco e os marcadores; o restante do arquivo não muda. */
export function removeBlock(buffer) {
  const found = locate(buffer);
  if (found === null) return buffer;
  const { lines, begin, end } = found;
  const bom = lines[begin].startsWith(UTF8_BOM) ? UTF8_BOM : '';
  const before = lines.slice(0, begin).map((line) => `${line}\n`).join('');
  return Buffer.from(`${before}${bom}${lines.slice(end + 1).join('\n')}`, 'latin1');
}
