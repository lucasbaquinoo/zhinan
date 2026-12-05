import { spawn } from 'node:child_process';
import { SourceError } from '../domain/errors.js';
import { GIT_MAX_OUTPUT_BYTES, GIT_TIMEOUT_MS } from '../domain/limits.js';

const INHERITED_TO_DROP = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_NAMESPACE'];

// Primeira palavra de um comando de shell: entre aspas, ou com espaços escapados.
const PROGRAM = /^\s*(?:"([^"]*)"|'([^']*)'|((?:\\.|[^\s"'])+))/;
const PUTTY = /^(?:tortoise)?(?:plink|putty)(?:\.exe)?$/i;

function programName(command) {
  const [, double, single, bare] = PROGRAM.exec(command) ?? [];
  return (double ?? single ?? bare ?? '').split(/[\\/]/).at(-1);
}

/** Só o OpenSSH entende `-oBatchMode`; a variante declarada vale mais que o nome. */
function acceptsBatchMode(command, variant) {
  if (variant && variant !== 'auto') return variant === 'ssh';
  return !PUTTY.test(programName(command));
}

/** `sshCommand` e `sshVariant` são a configuração do usuário no git, se houver. */
export function gitEnvironment(base = process.env, { sshCommand, sshVariant } = {}) {
  // Mesma precedência do git. Um programa em GIT_SSH pode não aceitar opções do OpenSSH.
  const ssh = base.GIT_SSH_COMMAND ?? sshCommand ?? (base.GIT_SSH ? undefined : 'ssh');
  const env = {
    ...base,
    LC_ALL: 'C',
    GIT_ALLOW_PROTOCOL: 'https:ssh:file',
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: '',
    GCM_INTERACTIVE: 'never',
    SSH_ASKPASS_REQUIRE: 'never',
    ...(ssh !== undefined && acceptsBatchMode(ssh, base.GIT_SSH_VARIANT ?? sshVariant) ? { GIT_SSH_COMMAND: `${ssh} -oBatchMode=yes` } : {}),
    GIT_OPTIONAL_LOCKS: '0',
  };
  for (const name of INHERITED_TO_DROP) delete env[name];
  return env;
}

/** Executa o git sem shell (SEC-012). Resolve com { code, stdout: Buffer, stderr: string }. */
export function runGit(args, { cwd, gitBin = 'git', timeoutMs = GIT_TIMEOUT_MS, env = process.env, ssh } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(gitBin, args, { cwd, env: gitEnvironment(env, ssh), stdio: ['ignore', 'pipe', 'pipe'] });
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
