// Interface guiada: substitui, em terminal, as telas do apresentador simples.
import { ACTIONS, STATES, writesToProject } from '../domain/plan.js';
import { sanitizeText } from '../domain/text.js';
import { bannerLines } from './banner.js';
import { createProgress } from './progress.js';
import { selectWithKeyboard } from './select.js';
import { createPlainPresenter, table } from './presenter.js';

const MARKS = {
  [ACTIONS.INSTALL]: ['+', 'green'],
  [ACTIONS.UPDATE]: ['~', 'cyan'],
  [ACTIONS.REPLACE]: ['!', 'yellow'],
  [ACTIONS.INCOMING]: ['>', 'yellow'],
  [ACTIONS.REMOVE]: ['-', 'red'],
  [ACTIONS.ASK]: ['?', 'yellow'],
  [ACTIONS.KEEP]: ['=', 'gray'],
  [ACTIONS.RELEASE]: ['=', 'gray'],
};

// Ação, rótulo no singular e no plural.
const SUMMARY = [
  [ACTIONS.INSTALL, 'novo', 'novos'],
  [ACTIONS.UPDATE, 'a atualizar'],
  [ACTIONS.REPLACE, 'a substituir'],
  [ACTIONS.REMOVE, 'a remover'],
  [ACTIONS.INCOMING, 'em incoming'],
  [ACTIONS.KEEP, 'mantido', 'mantidos'],
  [ACTIONS.RELEASE, 'liberado', 'liberados'],
];

const byScope = (items) => {
  const groups = new Map();
  for (const item of items) groups.set(item.scope, [...(groups.get(item.scope) ?? []), item]);
  return groups;
};

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** `err` é o tema do stderr (telas); `data` é o do stdout (status, doctor). */
export function createRichPresenter(options) {
  const { err, data, input, stderr, proc, canRemove } = options;
  const plain = createPlainPresenter({ ...options, symbols: err.glyphs });
  const { log, out } = plain;
  const { glyphs, paint, box, rule } = err;
  const lines = (list) => log(list.join('\n'));

  const planBody = (items) => {
    if (items.length === 0) return [' nenhum arquivo afetado'];
    const groups = byScope(items);
    const width = Math.max(...[...groups.keys()].map((name) => name.length));
    const body = [` ${rule()}`];
    for (const [scope, own] of groups) {
      const counts = SUMMARY.map(([action, one, many = one]) => {
        const count = own.filter((item) => item.action === action).length;
        return count > 0 ? plural(count, one, many) : null;
      }).filter(Boolean);
      const conflicts = own.filter((item) => item.action === ACTIONS.ASK).length;
      if (conflicts > 0) counts.push(paint('yellow', `${glyphs.warn} ${plural(conflicts, 'conflito', 'conflitos')}`));
      body.push(` ${paint('bold', scope.padEnd(width))}  ${counts.join(`  `)}`);
      for (const item of own) {
        const [mark, color] = MARKS[item.action];
        body.push(`   ${paint(color, mark)} ${sanitizeText(item.path)}  ${paint('gray', `${item.state}, ${item.action}`)}`);
      }
    }
    const foreign = items.filter((item) => item.action === ACTIONS.ASK);
    if (foreign.length > 0) {
      body.push('', paint('yellow', ` ${glyphs.warn} já existem no projeto`));
      for (const item of foreign) body.push(`   ${sanitizeText(item.path)}  não é do zhinan`);
    }
    return body;
  };

  const title = (text) => paint('bold', ` ${text} ${glyphs.dot} nada foi alterado ainda`);

  const resultRows = (result) => {
    const { kit, items } = result;
    const scopes = [...new Set([...kit.resolved, ...items.map((item) => item.scope)])];
    const width = Math.max(...scopes.map((name) => name.length));
    return scopes.flatMap((scope) => {
      const own = items.filter((item) => item.scope === scope);
      const written = own.filter((item) => writesToProject(item.action)).length;
      const incoming = own.filter((item) => item.action === ACTIONS.INCOMING);
      const removed = own.filter((item) => item.action === ACTIONS.REMOVE).length;
      const kept = own.length - written - incoming.length - removed;
      const parts = [plural(written, 'arquivo', 'arquivos')];
      if (removed > 0) parts.push(plural(removed, 'removido', 'removidos'));
      if (kept > 0) parts.push(plural(kept, 'mantido', 'mantidos'));
      if (incoming.length > 0) parts.push(`${glyphs.edited} ${incoming.length} em incoming`);
      let version = '';
      if (kit.previous && Object.hasOwn(kit.previous, scope)) {
        const next = kit.dropped.includes(scope) ? 'retirado' : kit.version;
        version = `${sanitizeText(kit.previous[scope] ?? 'novo')} ${glyphs.arrow} ${next}  `;
      }
      const row = `${scope.padEnd(width)}  ${version}${parts.join(` ${glyphs.dot} `)}`;
      return [row, ...incoming.map((item) => `  ${sanitizeText(item.path)}`)];
    });
  };

  /** Scopes pedidos que nenhum outro desta execução exige: o ponto de partida para desfazer. */
  const undoTargets = ({ resolved, requested, manifest }) =>
    resolved.filter(
      (name) => requested.includes(name) && !resolved.some((other) => manifest.scopes.get(other).requires.includes(name)),
    );

  return {
    ...plain,

    banner() {
      lines(bannerLines(err));
    },

    warn(message) {
      plain.warn(message, paint('yellow', `${glyphs.warn} aviso: ${message}`));
    },

    async selectScopes({ manifest, root, git }) {
      const tree = { clean: `git limpo ${glyphs.ok}`, dirty: `git com alterações ${glyphs.warn}`, none: 'sem git' }[git];
      lines([paint('bold', ` ${glyphs.logo} zhinan ${glyphs.dot} install`), ` projeto  ${sanitizeText(root)}   ${tree}`, '']);
      return selectWithKeyboard(manifest.scopes, { input, output: stderr, theme: err, proc });
    },

    showPlan(kit, items) {
      lines([
        title('plano'),
        ` kit ${kit.version} ${glyphs.dot} commit ${kit.commit}`,
        ` fonte ${sanitizeText(kit.source)}`,
      ]);
      const dependencies = kit.resolved.filter((name) => !kit.requested.includes(name));
      if (dependencies.length > 0) log(` adicionados por dependência: ${dependencies.join(', ')}`);
      for (const [name, previous] of Object.entries(kit.previous ?? {})) {
        const next = kit.dropped.includes(name) ? 'retirado do kit' : kit.version;
        log(` ${name}: ${sanitizeText(previous ?? 'não instalado')} ${glyphs.arrow} ${next}`);
      }
      lines(planBody(items));
    },

    /** Menu do plano com conflitos: `keep` mantém os arquivos do projeto. */
    async reviewConflicts() {
      for (;;) {
        const answer = await plain.answerTo(
          `\n continuar? [s] sim, mantendo os seus ${glyphs.dot} [r] resolver conflitos ${glyphs.dot} [x] cancelar: `,
        );
        if (answer === 's') return 'keep';
        if (answer === 'r') return 'resolve';
        if (answer === 'x') return 'cancel';
      }
    },

    async resolveConflict(item) {
      const screen = box(`conflito ${glyphs.dot} ${item.scope}`, [
        sanitizeText(item.path),
        'existe e não é do zhinan',
        '',
        '[k] manter o seu (padrão)',
        '[d] ver diff',
        '[n] salvar o do kit em .zhinan/incoming',
        '[b] substituir, com backup',
      ]);
      lines(['', ...screen]);
      return plain.askConflict(item, ' opção [k]: ');
    },

    // A animação é só para terminal interativo.
    startProgress(items) {
      return options.interactive ? createProgress(items, { output: stderr, theme: err, proc }) : null;
    },

    showResult(result) {
      if (result.status === 'plan') return;
      const undo = canRemove && result.verb === 'instalado' ? undoTargets(result.kit) : [];
      lines([
        '',
        ...box(result.verb, [
          ...resultRows(result),
          '',
          ...undo.map((name) => `desfazer  zhinan remove ${name}`),
          `backup    ${result.backupDir ?? 'nenhum (nada foi substituído)'}`,
        ]).map((line) => paint('green', line)),
      ]);
      for (const item of result.items.filter((entry) => entry.state === STATES.RETIRED && entry.action === ACTIONS.RELEASE && !entry.missing)) {
        log(` retirado do kit e mantido no projeto: ${sanitizeText(item.path)}`);
      }
      for (const scope of new Set(result.items.filter((item) => item.action === ACTIONS.INCOMING).map((item) => item.scope))) {
        log(` veja a diferença: zhinan diff ${scope}`);
      }
      for (const note of result.notes ?? []) log(` ${sanitizeText(note)}`);
      if (result.snippet) {
        log('\n inclua no seu CLAUDE.md o trecho abaixo:');
        out(result.snippet);
      }
    },

    showRemovalPlan(scopes, requested, items) {
      lines([title('plano'), ` remover: ${scopes.join(', ')}`]);
      const dependents = scopes.filter((name) => name !== requested);
      if (dependents.length > 0) log(` incluídos por --cascade: ${dependents.join(', ')}`);
      lines(planBody(items));
    },

    showRemovalResult({ status, scopes, items, backupDir }) {
      if (status === 'plan') return;
      const removed = items.filter((item) => item.action === ACTIONS.REMOVE).length;
      const remaining = items.filter((item) => item.action === ACTIONS.RELEASE && item.state !== STATES.MISSING && !item.shared);
      const incoming = items.filter((item) => item.action === ACTIONS.INCOMING);
      lines([
        '',
        ...box('removido', [
          scopes.join(', '),
          plural(removed, 'item apagado', 'itens apagados'),
          `backup    ${backupDir ?? 'nenhum (nada foi apagado)'}`,
        ]).map((line) => paint('green', line)),
      ]);
      if (remaining.length > 0) log(' permanecem no projeto, sem gerenciamento:');
      for (const item of remaining) log(`   ${sanitizeText(item.path)} (${item.state})`);
      for (const item of incoming) log(` bloco editado preservado; nova composição em .zhinan/incoming/${item.path}`);
    },

    showStatus(rows) {
      if (!data.style.rich || rows === null) return plain.showStatus(rows);
      const state = (row) => {
        if (!row.installed) return `${data.glyphs.pending} não instalado`;
        const parts = [
          row.edited && `${data.glyphs.edited} ${plural(row.edited, 'editado', 'editados')} por você`,
          row.missing && `${data.glyphs.error} ${plural(row.missing, 'ausente', 'ausentes')}`,
          row.kept && `${plural(row.kept, 'mantido', 'mantidos')} do projeto`,
        ].filter(Boolean);
        return parts.join(', ') || `${data.glyphs.ok} intacto`;
      };
      const body = rows.map((row) => [` ${row.name}`, sanitizeText(row.version ?? data.glyphs.none), state(row)]);
      const [header, ...rest] = table([[' scope', 'versão', 'estado'], ...body]).split('\n');
      out([data.paint('bold', header), ...rest].join('\n'));
    },

    showDoctor(report) {
      if (!data.style.rich) return plain.showDoctor(report);
      const mark = (row) => {
        if (row.ok) return data.paint('green', data.glyphs.ok);
        if (row.name === 'git') return data.paint('red', data.glyphs.error);
        return data.paint('yellow', data.glyphs.warn);
      };
      const width = Math.max(...report.rows.map((row) => row.name.length));
      out([' verificando o ambiente', ...report.rows.map((row) => ` ${mark(row)} ${row.name.padEnd(width)}  ${row.detail}`)].join('\n'));
      if (!report.healthy) log(' erro: o git é obrigatório para usar o zhinan');
    },
  };
}
