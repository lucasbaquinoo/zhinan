// Capacidades do terminal e vocabulário visual da interface.
import { styleText } from 'node:util';

export const NARROW_COLUMNS = 60;

const UNICODE = {
  box: { topLeft: '╭', topRight: '╮', bottomLeft: '╰', bottomRight: '╯', horizontal: '─', vertical: '│' },
  logo: '◈', dot: '·', arrow: '→', pointer: '❯', on: '◉', off: '○', ok: '✔', warn: '⚠', error: '✖', edited: '✎',
  pending: '○', none: '—', keys: '↑↓', needle: ['↑', '↗', '→', '↘'],
};

const ASCII = {
  box: { topLeft: '+', topRight: '+', bottomLeft: '+', bottomRight: '+', horizontal: '-', vertical: '|' },
  logo: '*', dot: '-', arrow: '->', pointer: '>', on: '[x]', off: '[ ]', ok: '[ok]', warn: '!', error: 'x', edited: '~',
  pending: '.', none: '-', keys: 'setas', needle: ['|', '/', '-', '\\'],
};

// Caracteres de largura dupla desalinham caixas. `Emoji_Presentation` não inclui os
// símbolos de texto usados nas telas (✔ ✖ ⚠ ✎).
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303F\uFF00-\uFF60\p{Emoji_Presentation}]/u;

export const hasWideCharacters = (text) => WIDE.test(text);

function supportsUnicode(env) {
  return /utf-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || '');
}

/** Decide por fluxo: um stdout redirecionado fica simples mesmo com stderr em terminal. */
export function detectStyle({ stream, env = process.env, plain = false }) {
  const rich = Boolean(stream?.isTTY) && !plain && env.TERM !== 'dumb';
  const columns = stream?.columns || 80;
  return {
    rich,
    color: rich && env.NO_COLOR === undefined,
    unicode: rich && supportsUnicode(env),
    columns,
    narrow: columns < NARROW_COLUMNS,
  };
}

export function createTheme(style) {
  const glyphs = style.unicode ? UNICODE : ASCII;
  const paint = (format, text) => (style.color ? styleText(format, text, { validateStream: false }) : text);

  // Quebra entre palavras; um texto sem espaços úteis, como um caminho, é cortado na largura.
  const wrap = (line, width) => {
    const parts = [];
    let rest = line;
    while (rest.length > width) {
      const space = rest.lastIndexOf(' ', width);
      const cut = space > width / 2 ? space : width;
      parts.push(rest.slice(0, cut));
      rest = rest.slice(cut === space ? cut + 1 : cut);
    }
    return [...parts, rest];
  };

  /** Caixa com título. Linhas com caracteres de largura dupla saem antes dela. */
  const box = (title, lines) => {
    const { topLeft, topRight, bottomLeft, bottomRight, horizontal, vertical } = glyphs.box;
    const outside = lines.filter(hasWideCharacters);
    const inside = lines.filter((line) => !hasWideCharacters(line));
    const heading = title ? `${horizontal} ${title} ` : '';
    const longest = Math.max(heading.length, ...inside.map((line) => line.length + 2), 28);
    const width = Math.max(Math.min(longest, style.columns - 2), heading.length);
    const row = (line) => `${vertical} ${line.padEnd(width - 2)} ${vertical}`;
    return [
      ...outside,
      `${topLeft}${heading}${horizontal.repeat(width - heading.length)}${topRight}`,
      ...inside.flatMap((line) => wrap(line, width - 2)).map(row),
      `${bottomLeft}${horizontal.repeat(width)}${bottomRight}`,
    ];
  };

  const rule = () => glyphs.box.horizontal.repeat(Math.min(39, style.columns - 2));

  return { style, glyphs, paint, box, rule };
}
