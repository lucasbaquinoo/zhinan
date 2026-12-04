// Bússola de progresso: a agulha gira no scope em andamento.
import { INCOMING_DIR } from '../infra/apply.js';
import { ACTIONS, changesProject } from '../domain/plan.js';
import { guardTerminal } from './terminal.js';

const HIDE_CURSOR = '\u001B[?25l';
const SHOW_CURSOR = '\u001B[?25h';
const FRAME_MS = 80;

export function createProgress(items, { output, theme, proc, intervalMs = FRAME_MS }) {
  const { glyphs, paint } = theme;
  const scopes = new Map();
  const owners = new Map();
  for (const item of items) {
    if (!changesProject(item.action) && item.action !== ACTIONS.INCOMING) continue;
    const entry = scopes.get(item.scope) ?? { total: 0, seen: 0 };
    entry.total += 1;
    scopes.set(item.scope, entry);
    owners.set(item.action === ACTIONS.INCOMING ? `${INCOMING_DIR}/${item.path}` : item.path, item.scope);
  }
  if (scopes.size === 0) return null;

  const width = Math.max(...[...scopes.keys()].map((name) => name.length));
  let frame = 0;
  let height = 0;
  let current = null;
  let outcome = null;

  const line = ([name, { total, seen }]) => {
    // O arquivo em andamento ainda não conta como concluído.
    const done = outcome === 'ok' ? total : Math.max(seen - (name === current ? 1 : 0), 0);
    let mark = paint('gray', glyphs.pending);
    if (done === total) mark = paint('green', glyphs.ok);
    else if (outcome === 'failed' && name === current) mark = paint('red', glyphs.error);
    else if (name === current) mark = paint('cyan', glyphs.needle[frame % glyphs.needle.length]);
    return ` ${mark} ${name.padEnd(width)}  ${done}/${total}`;
  };

  const draw = () => {
    const lines = [' aplicando', ...[...scopes].map(line)];
    const back = height > 0 ? `\u001B[${height}A\r` : '';
    output.write(`${back}${lines.map((text) => `\u001B[2K${text}`).join('\n')}\n`);
    height = lines.length;
  };

  output.write(HIDE_CURSOR);
  const timer = setInterval(() => {
    frame += 1;
    draw();
  }, intervalMs);
  const release = guardTerminal(() => {
    clearInterval(timer);
    output.write(SHOW_CURSOR);
  }, proc);
  draw();

  const end = (result) => {
    if (outcome !== null) return;
    outcome = result;
    draw();
    release();
  };

  return {
    at(path) {
      const scope = owners.get(path);
      if (scope === undefined) return;
      current = scope;
      scopes.get(scope).seen += 1;
      draw();
    },
    succeed: () => end('ok'),
    fail: () => end('failed'),
  };
}
