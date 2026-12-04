// Borda da apresentação: escolhe o renderizador por fluxo e ambiente (ARQ-001).
import { createPlainPresenter } from './presenter.js';
import { createRichPresenter } from './rich.js';
import { createTheme, detectStyle } from './style.js';

export function themes({ stdout, stderr, env, plain, json }) {
  const theme = (stream) => createTheme(detectStyle({ stream, env, plain: plain || json }));
  return { err: theme(stderr), data: theme(stdout) };
}

export function createUi(io) {
  const { err, data } = themes(io);
  if (!err.style.rich && !data.style.rich) return createPlainPresenter(io);
  // Com o stderr redirecionado, as telas ficam simples e só os dados no stdout mudam.
  if (!err.style.rich) {
    const plain = createPlainPresenter(io);
    const rich = createRichPresenter({ ...io, err, data });
    return { ...plain, showStatus: rich.showStatus, showDoctor: rich.showDoctor };
  }
  return createRichPresenter({ ...io, input: io.stdin, err, data });
}
