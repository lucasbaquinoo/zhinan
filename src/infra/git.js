import { spawn } from 'node:child_process';
import { SourceError } from '../domain/errors.js';
import { GIT_MAX_OUTPUT_BYTES, GIT_TIMEOUT_MS } from '../domain/limits.js';

const INHERITED_TO_DROP = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_NAMESPACE'];

export function gitEnvironment(base = process.env) {
  const env = {
    ...base,
    LC_ALL: 'C',
    GIT_ALLOW_PROTOCOL: 'https:ssh:file',
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: '',
    GCM_INTERACTIVE: 'never',
    SSH_ASKPASS_REQUIRE: 'never',
    GIT_SSH_COMMAND: `${base.GIT_SSH_COMMAND ?? 'ssh'} -oBatchMode=yes`,
    GIT_OPTIONAL_LOCKS: '0',
  };
  for (const name of INHERITED_TO_DROP) delete env[name];
  return env;
}

/** Executa o git sem shell (SEC-012). Resolve com { code, stdout: Buffer, stderr: string }. */
export function runGit(args, { cwd, gitBin = 'git', timeoutMs = GIT_TIMEOUT_MS, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(gitBin, args, { cwd, env: gitEnvironment(env), stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = [];
    const stderr = [];
    let size = 0;
    let settled = false;

    const abort = (message) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill('SIGKILL');
      child.stdout.destroy();
      child.stderr.destroy();
      reject(new SourceError(message));
    };
    const timer = setTimeout(() => abort(`o git excedeu o tempo limite de ${timeoutMs / 1000}s`), timeoutMs);

    const collect = (chunks) => (chunk) => {
      size += chunk.length;
      if (size > GIT_MAX_OUTPUT_BYTES) abort('a saída do git excedeu o limite');
      else chunks.push(chunk);
    };
    child.stdout.on('data', collect(stdout));
    child.stderr.on('data', collect(stderr));
    child.on('error', (error) => {
      abort(error.code === 'ENOENT' ? 'o git não está instalado ou não está no PATH' : `falha ao executar o git: ${error.code}`);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr).toString('utf8') });
    });
  });
}
