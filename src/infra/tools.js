import { spawn } from 'node:child_process';

const TIMEOUT_MS = 15000;
const MAX_OUTPUT_BYTES = 64 * 1024;

/**
 * Executa uma ferramenta sem shell (SEC-012). Devolve { found, code, stdout }. O stderr
 * é sempre descartado e o stdout só é lido com `capture`.
 */
export function runTool(command, args, { cwd, env = process.env, capture = true, timeoutMs = TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...env, OPENSPEC_TELEMETRY: '0', DO_NOT_TRACK: '1', GH_PROMPT_DISABLED: '1' },
      stdio: ['ignore', capture ? 'pipe' : 'ignore', 'ignore'],
    });
    let stdout = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.stdout?.destroy();
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({ found: true, code: null, stdout: '' });
    }, timeoutMs);
    child.stdout?.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT_BYTES) stdout += chunk;
    });
    child.on('error', (error) => finish({ found: error.code !== 'ENOENT', code: null, stdout: '' }));
    child.on('close', (code) => finish({ found: true, code, stdout }));
  });
}
