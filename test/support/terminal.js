import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

export const SHOW_CURSOR = '\u001B[?25h';
export const HIDE_CURSOR = '\u001B[?25l';
export const KEYS = { up: '\u001B[A', down: '\u001B[B', space: ' ', enter: '\r', escape: '\u001B', ctrlC: '\u0003' };
export const UTF8 = { LANG: 'pt_BR.UTF-8' };

const ESCAPES = /\u001B\[[0-9;?]*[A-Za-z]/g;
export const strip = (text) => text.replace(ESCAPES, '');
export const hasColor = (text) => /\u001B\[[0-9;]*m/.test(text);

/** Fluxo que se comporta como um terminal de largura fixa. */
export function fakeTerminal(columns = 80, onWrite) {
  const chunks = [];
  const stream = {
    isTTY: true,
    columns,
    write: (text) => {
      chunks.push(text);
      onWrite?.(text);
    },
    text: () => chunks.join(''),
  };
  return stream;
}

/** Teclado simulado: envia as teclas quando a seleção aparece na tela. */
export function fakeKeyboard(keys) {
  const stdin = new PassThrough();
  stdin.isTTY = true;
  stdin.raw = [];
  stdin.setRawMode = (value) => stdin.raw.push(value);
  let sent = false;
  const stderr = fakeTerminal(80, (text) => {
    if (sent || !text.includes('escolha os scopes')) return;
    sent = true;
    keys.forEach((key, index) => setTimeout(() => stdin.write(key), 5 + index * 5));
  });
  return { stdin, stderr };
}

export function fakeProcess() {
  const proc = new EventEmitter();
  proc.pid = 1234;
  proc.killed = [];
  proc.kill = (pid, signal) => proc.killed.push([pid, signal]);
  return proc;
}
