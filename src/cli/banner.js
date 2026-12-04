const TAGLINE = 'guide your ticket home';

/** Banner da abertura e do `install`; em terminal estreito ocupa uma linha. */
export function bannerLines({ style, glyphs, paint, box }) {
  if (!style.rich) return [`zhinan - ${TAGLINE}`];
  if (style.narrow) return [paint('cyan', `${glyphs.logo} zhinan ${glyphs.dot} ${TAGLINE}`)];
  const lines = box('', [`${glyphs.logo}  z h i n a n`, TAGLINE]).map((line) => paint('cyan', line));
  // Fora da caixa: os caracteres ocupam duas colunas cada.
  if (style.unicode) lines.push(` 指南 ${glyphs.dot} the south-pointing guide`);
  return lines;
}
