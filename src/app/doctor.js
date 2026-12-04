import { runTool } from '../infra/tools.js';

const VERSION = /\d+\.\d+(?:\.\d+)?/;

/** Só o número da versão sai daqui: a saída das ferramentas nunca é repassada (SEC-024). */
async function check(name, options) {
  const result = await runTool(name, ['--version'], options);
  if (!result.found) return { name, ok: false, found: false, detail: 'não encontrado' };
  if (result.code !== 0) return { name, ok: false, found: true, detail: 'não respondeu a --version' };
  return { name, ok: true, found: true, detail: VERSION.exec(result.stdout)?.[0] ?? 'versão desconhecida' };
}

async function checkGh(options) {
  const row = await check('gh', options);
  if (!row.ok) return row;
  // Somente o código de saída; o `gh auth status` pode imprimir dados do token.
  const auth = await runTool('gh', ['auth', 'status'], { ...options, capture: false });
  return auth.code === 0
    ? { ...row, detail: `${row.detail}, autenticado` }
    : { ...row, ok: false, detail: `${row.detail}, não autenticado (use: gh auth login)` };
}

/** `healthy` é falso somente sem o `git`; as demais ferramentas geram aviso. */
export async function doctor(options = {}) {
  const rows = await Promise.all([check('git', options), checkGh(options), check('openspec', options)]);
  return { healthy: rows[0].ok, rows };
}
