import { runTool } from '../infra/tools.js';

const VERSION = /\d+\.\d+(?:\.\d+)?/;

/** Só o número da versão sai daqui: a saída das ferramentas nunca é repassada (SEC-024). */
async function check(name, options) {
  const result = await runTool(name, ['--version'], options);
  if (!result.found) return { name, ok: false, found: false, detail: 'não encontrado' };
  if (result.code !== 0) return { name, ok: false, found: true, detail: 'não respondeu a --version' };
  return { name, ok: true, found: true, detail: VERSION.exec(result.stdout)?.[0] ?? 'versão desconhecida' };
}

/** `healthy` é falso somente sem o `git`; as demais ferramentas geram aviso. */
export async function doctor(options = {}) {
  const rows = await Promise.all([check('git', options), check('openspec', options)]);
  return { healthy: rows[0].ok, rows };
}
