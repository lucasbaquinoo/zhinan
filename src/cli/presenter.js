// Porta de apresentação em texto simples. Dados vão para o stdout; o resto, para o stderr.
import { CancelledError } from '../domain/errors.js';
import { ACTIONS, writesToProject } from '../domain/plan.js';
import { sanitizeText } from '../domain/text.js';
import { diffContents } from '../infra/diff.js';

const CHOICES = { k: 'skip', n: 'new', b: 'backup' };

const table = (rows) => {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  return rows.map((row) => row.map((cell, i) => cell.padEnd(widths[i])).join('  ').trimEnd()).join('\n');
};

export function createPresenter({ stdout, stderr, ask, json = false, gitOptions }) {
  const out = (text) => stdout.write(`${text}\n`);
  const log = (text) => stderr.write(`${text}\n`);
  const warnings = [];

  const answerTo = async (question) => {
    const answer = await ask(question);
    if (answer === null) throw new CancelledError('cancelado: nada foi alterado');
    return answer.trim().toLowerCase();
  };

  return {
    out,
    log,
    warn(message) {
      warnings.push(message);
      log(`aviso: ${message}`);
    },

    showPlan(kit, items) {
      if (json) return;
      log('plano · nada foi alterado ainda');
      log(`kit ${kit.version} · commit ${kit.commit} · ${sanitizeText(kit.source)}`);
      const dependencies = kit.resolved.filter((name) => !kit.requested.includes(name));
      if (dependencies.length > 0) log(`adicionados por dependência: ${dependencies.join(', ')}`);
      if (items.length === 0) log('nenhum arquivo afetado');
      else log(table(items.map((item) => [`  ${item.scope}`, item.state, item.action, sanitizeText(item.path)])));
    },

    async resolveConflict(item) {
      log(`\nconflito · ${item.scope}\n${sanitizeText(item.path)} existe e não é do zhinan`);
      for (;;) {
        const answer = await answerTo('[k] manter o seu (padrão)  [d] ver diff  [n] salvar o do kit em .zhinan/incoming  [b] substituir, com backup: ');
        if (answer === '') return 'skip';
        if (Object.hasOwn(CHOICES, answer)) return CHOICES[answer];
        if (answer === 'd') {
          const current = item.kind === 'block' ? item.block : item.current;
          log(await diffContents(item.path, current, item.content, gitOptions));
        }
      }
    },

    async confirm(items) {
      const changes = items.filter((item) => writesToProject(item.action) || item.action === ACTIONS.INCOMING).length;
      return ['s', 'sim'].includes(await answerTo(`\ncontinuar? ${changes} arquivo(s) serão gravados [s/N]: `));
    },

    showResult(result) {
      const { status, kit, items, backupDir, snippet } = result;
      if (json) {
        out(
          JSON.stringify(
            {
              status,
              version: kit.version,
              commit: kit.commit,
              scopes: kit.resolved.map((name) => ({ name, dependency: !kit.requested.includes(name) })),
              files: items.map(({ scope, path, state, action }) => ({ scope, path, state, action })),
              backup: backupDir,
              warnings,
              claude: snippet,
            },
            null,
            2,
          ),
        );
        return;
      }
      if (status === 'plan') return;
      log(`\ninstalado · kit ${kit.version} · commit ${kit.commit}`);
      for (const scope of new Set([...kit.resolved, ...items.map((item) => item.scope)])) {
        const own = items.filter((item) => item.scope === scope);
        const written = own.filter((item) => writesToProject(item.action)).length;
        const incoming = own.filter((item) => item.action === ACTIONS.INCOMING).length;
        log(`  ${scope}: ${written} gravado(s), ${own.length - written - incoming} mantido(s), ${incoming} em incoming`);
      }
      if (backupDir) log(`backup: ${backupDir}`);
      if (items.some((item) => item.action === ACTIONS.INCOMING)) log('versões do kit para revisar: .zhinan/incoming/');
      if (snippet) {
        log('\ninclua no seu CLAUDE.md o trecho abaixo:');
        out(snippet);
      }
    },

    showList(kit) {
      log(`kit ${kit.version} · commit ${kit.commit}`);
      const rows = [...kit.manifest.scopes.values()].map((scope) => [
        scope.name,
        scope.requires.length > 0 ? `requer ${scope.requires.join(', ')}` : '-',
        scope.description,
      ]);
      out(table([['scope', 'dependências', 'descrição'], ...rows]));
    },

    showStatus(rows) {
      if (rows === null) {
        out('nada foi instalado neste projeto');
        return;
      }
      const describe = (row) => {
        if (!row.installed) return 'não instalado';
        const parts = [
          row.edited && `${row.edited} editado(s) por você`,
          row.missing && `${row.missing} ausente(s)`,
          row.kept && `${row.kept} mantido(s) do projeto`,
        ].filter(Boolean);
        return parts.join(', ') || 'intacto';
      };
      out(table([['scope', 'versão', 'estado'], ...rows.map((row) => [row.name, sanitizeText(row.version ?? '-'), describe(row)])]));
    },
  };
}
