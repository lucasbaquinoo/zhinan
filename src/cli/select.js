// Seleção de scopes pelo teclado.
import { emitKeypressEvents } from 'node:readline';
import { resolveScopes } from '../domain/dependencies.js';
import { CancelledError } from '../domain/errors.js';
import { guardTerminal } from './terminal.js';

const HIDE_CURSOR = '\u001B[?25l';
const SHOW_CURSOR = '\u001B[?25h';
const CLEAR_BELOW = '\u001B[0J';
const up = (lines) => (lines > 0 ? `\u001B[${lines}A\r` : '\r');

export const initialSelection = () => ({ cursor: 0, chosen: new Set(), done: false, cancelled: false, hint: '' });

/** Scopes marcados, com as dependências incluídas. */
export const markedScopes = (scopes, chosen) => resolveScopes(scopes, [...chosen]);

/** Estado seguinte para uma tecla, no formato do `readline`. */
export function reduceSelection(scopes, state, key) {
  const names = [...scopes.keys()];
  const next = { ...state, hint: '' };
  if (key.name === 'escape' || (key.ctrl && (key.name === 'c' || key.name === 'd'))) return { ...next, cancelled: true };
  if (key.name === 'up' || key.name === 'k') next.cursor = (state.cursor + names.length - 1) % names.length;
  if (key.name === 'down' || key.name === 'j') next.cursor = (state.cursor + 1) % names.length;
  if (key.name === 'space') {
    const name = names[state.cursor];
    const chosen = new Set(state.chosen);
    if (!chosen.delete(name)) {
      if (markedScopes(scopes, chosen).includes(name)) next.hint = `${name} é exigido por outro scope marcado`;
      else chosen.add(name);
    }
    next.chosen = chosen;
  }
  if (key.name === 'return' || key.name === 'enter') {
    if (state.chosen.size === 0) next.hint = 'marque ao menos um scope';
    else next.done = true;
  }
  return next;
}

/** Junta os itens da ajuda em quantas linhas a largura pedir, sem cortar nenhum. */
function helpLines(parts, separator, width) {
  const lines = [];
  for (const part of parts) {
    const joined = lines.length > 0 ? `${lines.at(-1)}${separator}${part}` : null;
    if (joined !== null && joined.length <= width) lines[lines.length - 1] = joined;
    else lines.push(` ${part}`);
  }
  return lines;
}

export function renderSelection(scopes, state, { style, glyphs, paint }) {
  const marked = markedScopes(scopes, state.chosen);
  const width = Math.max(...[...scopes.keys()].map((name) => name.length));
  const clip = (line) => line.slice(0, style.columns - 1);
  const rows = [...scopes.values()].map((scope, index) => {
    const on = marked.includes(scope.name);
    const notes = [];
    if (on && !state.chosen.has(scope.name)) notes.push(style.narrow ? '(dependência)' : '(adicionado por dependência)');
    else if (scope.requires.length > 0) notes.push(`(requer ${scope.requires.join(', ')})`);
    const pointer = index === state.cursor ? glyphs.pointer : ' ';
    const description = scope.description.replace(/\s+/g, ' ');
    const line = clip(` ${pointer} ${on ? glyphs.on : glyphs.off} ${scope.name.padEnd(width)}  ${[...notes, description].join(' ')}`);
    return index === state.cursor ? paint('cyan', line) : line;
  });
  const keys = [`${glyphs.keys} mover`, 'espaço marcar', 'enter continuar', 'esc cancelar'];
  const footer = state.hint
    ? [clip(` ${glyphs.warn} ${state.hint}`)]
    : helpLines(keys, ` ${glyphs.dot} `, style.columns - 1);
  return [' escolha os scopes', ...rows, '', ...footer];
}

/** Lê teclas até confirmar ou cancelar, restaurando o terminal em qualquer saída. */
export async function selectWithKeyboard(scopes, { input, output, theme, proc }) {
  emitKeypressEvents(input);
  let state = initialSelection();
  let height = 0;
  const draw = () => {
    const lines = renderSelection(scopes, state, theme);
    output.write(`${up(height)}${CLEAR_BELOW}${lines.join('\n')}\n`);
    height = lines.length;
  };

  let onKey;
  let onEnd;
  let abort = () => {};
  const release = guardTerminal(() => {
    input.removeListener('keypress', onKey);
    input.removeListener('end', onEnd);
    input.setRawMode?.(false);
    input.pause();
    output.write(SHOW_CURSOR);
    // Sem efeito se a seleção já terminou; em um sinal, encerra a espera.
    abort();
  }, proc);

  try {
    input.setRawMode?.(true);
    output.write(HIDE_CURSOR);
    draw();
    await new Promise((resolve, reject) => {
      onEnd = () => reject(new CancelledError('cancelado: nada foi alterado'));
      abort = onEnd;
      onKey = (_text, key = {}) => {
        try {
          state = reduceSelection(scopes, state, key);
          if (state.cancelled) return onEnd();
          draw();
          if (state.done) resolve();
        } catch (error) {
          reject(error);
        }
      };
      input.on('keypress', onKey);
      input.once('end', onEnd);
      input.resume();
    });
  } finally {
    release();
  }
  return [...scopes.keys()].filter((name) => state.chosen.has(name));
}
