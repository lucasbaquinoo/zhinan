// Porta de apresentação em texto simples, sem cor nem desenho. Dados vão para o stdout;
// o resto, para o stderr.
import { CancelledError } from '../domain/errors.js';
import { ACTIONS, STATES, changesProject, writesToProject } from '../domain/plan.js';
import { sanitizeText } from '../domain/text.js';
import { diffContents } from '../infra/diff.js';

const CHOICES = { n: 'new', b: 'backup' };

export const table = (rows) => {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
  return rows.map((row) => row.map((cell, i) => cell.padEnd(widths[i])).join('  ').trimEnd()).join('\n');
};

export function createPlainPresenter({ stdout, stderr, ask, json = false, gitOptions }) {
  const out = (text) => stdout.write(`${text}\n`);
  const log = (text) => stderr.write(`${text}\n`);
  const warnings = [];

  const answerTo = async (question) => {
    const answer = await ask(question);
    if (answer === null) throw new CancelledError('cancelado: nada foi alterado');
    return answer.trim().toLowerCase();
  };

  const logItems = (items) => {
    if (items.length === 0) log('nenhum arquivo afetado');
    else log(table(items.map((item) => [`  ${item.scope}`, item.state, item.action, sanitizeText(item.path)])));
  };

  const askConflict = async (item, question) => {
    for (;;) {
      const answer = await answerTo(question);
      if (answer === '') return 'skip';
      if (answer === 'k') return 'skip';
      if (Object.hasOwn(CHOICES, answer)) return CHOICES[answer];
      if (answer === 'd') {
        const current = item.kind === 'block' ? item.block : item.current;
        log(await diffContents(item.path, current, item.content, gitOptions));
      }
    }
  };

  return {
    out,
    log,
    answerTo,
    askConflict,
    warn(message, shown = `aviso: ${message}`) {
      warnings.push(message);
      log(shown);
    },

    banner() {},
    startProgress: () => null,
    reviewConflicts: async () => 'resolve',

    /** Sem desenho nem leitura de teclas: nomes ou números em uma linha. */
    async selectScopes({ manifest }) {
      const scopes = [...manifest.scopes.values()];
      log(table(scopes.map((scope, index) => [`  ${index + 1}`, scope.name, scope.description.replace(/\s+/g, ' ')])));
      for (;;) {
        const answer = await answerTo('scopes (nomes ou números separados por espaço; vazio cancela): ');
        if (answer === '') throw new CancelledError('cancelado: nada foi alterado');
        const names = answer.split(/[\s,]+/).map((item) => scopes[Number(item) - 1]?.name ?? item);
        if (names.every((name) => manifest.scopes.has(name))) return [...new Set(names)];
        log('scope inexistente');
      }
    },

    showPlan(kit, items) {
      if (json) return;
      log('plano - nada foi alterado ainda');
      log(`kit ${kit.version} - commit ${kit.commit} - ${sanitizeText(kit.source)}`);
      const dependencies = kit.resolved.filter((name) => !kit.requested.includes(name));
      if (dependencies.length > 0) log(`adicionados por dependência: ${dependencies.join(', ')}`);
      if (kit.previous) {
        const versions = Object.entries(kit.previous).map(([name, previous]) => {
          const next = kit.dropped.includes(name) ? 'retirado do kit' : kit.version;
          return `  ${name}: ${sanitizeText(previous ?? 'não instalado')} -> ${next}`;
        });
        log(['versões', ...versions].join('\n'));
      }
      logItems(items);
    },

    async resolveConflict(item) {
      log(`\nconflito - ${item.scope}\n${sanitizeText(item.path)} existe e não é do zhinan`);
      return askConflict(item, '[k] manter o seu (padrão)  [d] ver diff  [n] salvar o do kit em .zhinan/incoming  [b] substituir, com backup: ');
    },

    async confirm(items) {
      const changes = items.filter((item) => changesProject(item.action) || item.action === ACTIONS.INCOMING).length;
      return ['s', 'sim'].includes(await answerTo(`\ncontinuar? ${changes} arquivo(s) serão alterados [s/N]: `));
    },

    showResult(result) {
      const { verb, status, kit, items, backupDir, snippet, notes = [] } = result;
      if (json) {
        out(
          JSON.stringify(
            {
              status,
              version: kit.version,
              commit: kit.commit,
              scopes: kit.resolved.map((name) => ({
                name,
                dependency: !kit.requested.includes(name),
                ...(kit.previous ? { previous: kit.previous[name] } : {}),
              })),
              files: items.map(({ scope, path, state, action }) => ({ scope, path, state, action })),
              backup: backupDir,
              warnings,
              notes,
              claude: snippet,
            },
            null,
            2,
          ),
        );
        return;
      }
      if (status === 'plan') return;
      log(`\n${verb} - kit ${kit.version} - commit ${kit.commit}`);
      for (const scope of new Set([...kit.resolved, ...items.map((item) => item.scope)])) {
        const own = items.filter((item) => item.scope === scope);
        const written = own.filter((item) => writesToProject(item.action)).length;
        const incoming = own.filter((item) => item.action === ACTIONS.INCOMING);
        const removed = own.filter((item) => item.action === ACTIONS.REMOVE).length;
        const kept = own.length - written - incoming.length - removed;
        const extra = removed > 0 ? `, ${removed} removido(s)` : '';
        log(`  ${scope}: ${written} gravado(s), ${kept} mantido(s), ${incoming.length} em incoming${extra}`);
        for (const item of incoming) log(`    nova versão em .zhinan/incoming/: ${sanitizeText(item.path)}`);
      }
      for (const item of items.filter((entry) => entry.state === STATES.RETIRED && entry.action === ACTIONS.RELEASE && !entry.missing)) {
        log(`retirado do kit e mantido no projeto, sem gerenciamento: ${sanitizeText(item.path)}`);
      }
      if (backupDir) log(`backup: ${backupDir}`);
      for (const note of notes) log(note);
      if (items.some((item) => item.action === ACTIONS.INCOMING)) log('compare com: zhinan diff');
      if (snippet) {
        log('\ninclua no seu CLAUDE.md o trecho abaixo:');
        out(snippet);
      }
    },

    showList(kit) {
      log(`kit ${kit.version} - commit ${kit.commit}`);
      const rows = [...kit.manifest.scopes.values()].map((scope) => [
        scope.name,
        scope.requires.length > 0 ? `requer ${scope.requires.join(', ')}` : '-',
        scope.description,
      ]);
      out(table([['scope', 'dependências', 'descrição'], ...rows]));
    },

    showRemovalPlan(scopes, requested, items) {
      log('plano - nada foi alterado ainda');
      log(`remover: ${scopes.join(', ')}`);
      const dependents = scopes.filter((name) => name !== requested);
      if (dependents.length > 0) log(`incluídos por --cascade: ${dependents.join(', ')}`);
      logItems(items);
    },

    showRemovalResult({ status, scopes, items, backupDir }) {
      if (status === 'plan') return;
      log(`\nremovido: ${scopes.join(', ')}`);
      const removed = items.filter((item) => item.action === ACTIONS.REMOVE).length;
      log(`  ${removed} item(ns) apagado(s)`);
      const remaining = items.filter((item) => item.action === ACTIONS.RELEASE && item.state !== STATES.MISSING && !item.shared);
      if (remaining.length > 0) log('permanecem no projeto, sem gerenciamento:');
      for (const item of remaining) log(`  ${sanitizeText(item.path)} (${item.state})`);
      for (const item of items.filter((entry) => entry.action === ACTIONS.INCOMING)) {
        log(`bloco editado preservado; nova composição em .zhinan/incoming/${item.path}`);
      }
      if (backupDir) log(`backup: ${backupDir}`);
    },

    showDiff(entries) {
      if (entries.length === 0) {
        log('sem diferenças');
        return;
      }
      for (const { scope, path, against, notes, text } of entries) {
        const detail = [`comparado com ${sanitizeText(against)}`, ...notes].join(', ');
        out(`### ${scope} ${sanitizeText(path)} (${detail})`);
        out(text.trimEnd());
      }
    },

    showDoctor({ healthy, rows }) {
      const mark = (row) => {
        if (row.ok) return 'ok';
        return row.name === 'git' ? 'erro' : 'aviso';
      };
      out(table(rows.map((row) => [mark(row), row.name, row.detail])));
      if (!healthy) log('erro: o git é obrigatório para usar o zhinan');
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
