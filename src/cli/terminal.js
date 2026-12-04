const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

/**
 * Garante que `restore` rode uma vez: ao liberar, na saída do processo ou em um sinal.
 * Depois de restaurar, o sinal é reenviado para o processo terminar como terminaria.
 */
export function guardTerminal(restore, proc = process) {
  let active = true;
  const handlers = new Map();
  const release = () => {
    if (!active) return;
    active = false;
    proc.removeListener('exit', release);
    for (const [signal, handler] of handlers) proc.removeListener(signal, handler);
    restore();
  };
  for (const signal of SIGNALS) {
    const handler = () => {
      release();
      proc.kill(proc.pid, signal);
    };
    handlers.set(signal, handler);
    proc.on(signal, handler);
  }
  proc.on('exit', release);
  return release;
}
