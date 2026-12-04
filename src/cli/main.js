import { parseArgs } from 'node:util';
import { diff } from '../app/diff.js';
import { doctor } from '../app/doctor.js';
import { install } from '../app/install.js';
import { loadKit } from '../app/kit.js';
import { remove } from '../app/remove.js';
import { status } from '../app/status.js';
import { update } from '../app/update.js';
import { composeFragments } from '../domain/claude-block.js';
import { UsageError, ZhinanError } from '../domain/errors.js';
import { CONFLICT_FLAGS } from '../domain/plan.js';
import { redactCredentials, sanitizeText } from '../domain/text.js';
import { bannerLines } from './banner.js';
import { createUi, themes } from './ui.js';

export const USAGE = `uso: zhinan <comando>

  list    --source <repo> --ref <tag|commit>
  claude  [scope...] --source <repo> --ref <tag|commit>
  install [scope...] --source <repo> --ref <tag|commit>
          [--plan] [--yes] [--on-conflict=${CONFLICT_FLAGS.join('|')}] [--allow-dirty] [--json]
  update  [scope...] --ref <tag|commit> [--source <repo>]
          [mesmas opções de install]
  diff    [scope] [--ref <tag|commit>] [--source <repo>]
  remove  <scope> [--cascade] [--plan] [--yes]
  status
  doctor

  --plain  em qualquer comando: texto simples, sem cor, desenho ou animação`;

const SOURCE_OPTIONS = { source: { type: 'string' }, ref: { type: 'string' } };
const INSTALL_OPTIONS = {
  ...SOURCE_OPTIONS,
  plan: { type: 'boolean' },
  yes: { type: 'boolean' },
  'on-conflict': { type: 'string' },
  'allow-dirty': { type: 'boolean' },
  json: { type: 'boolean' },
};

const REMOVE_OPTIONS = { cascade: { type: 'boolean' }, plan: { type: 'boolean' }, yes: { type: 'boolean' } };

function parse(args, options, { positionals = true } = {}) {
  try {
    return parseArgs({ args, options, allowPositionals: positionals, strict: true });
  } catch (error) {
    if (error.code?.startsWith('ERR_PARSE_ARGS')) throw new UsageError(error.message);
    throw error;
  }
}

function requireOptions(values, ...names) {
  for (const name of names) {
    if (values[name] === undefined) throw new UsageError(`parâmetro obrigatório ausente: --${name}`);
  }
}

function requireSource(values) {
  requireOptions(values, 'source', 'ref');
  return { source: values.source, ref: values.ref };
}

/** Interatividade exigida por comandos que alteram o projeto. */
function interactiveFor(values, io) {
  if (values.json && !values.yes && !values.plan) throw new UsageError('--json exige --yes ou --plan');
  // Com --json nenhuma pergunta é feita.
  const interactive = io.interactive && !values.json;
  if (!interactive && !values.yes && !values.plan) {
    throw new UsageError('sem terminal interativo: use --yes para aplicar ou --plan para simular');
  }
  return interactive;
}

/** Opções comuns a `install` e `update`, já validadas, mais a porta de apresentação. */
function changeOptions(values, positionals, io) {
  const flag = values['on-conflict'];
  if (flag !== undefined && !CONFLICT_FLAGS.includes(flag)) {
    throw new UsageError(`--on-conflict aceita: ${CONFLICT_FLAGS.join(', ')}`);
  }
  const interactive = interactiveFor(values, io);
  return {
    root: io.cwd,
    scopes: positionals,
    flag,
    planOnly: Boolean(values.plan),
    yes: Boolean(values.yes),
    allowDirty: Boolean(values['allow-dirty']),
    interactive,
    ui: createUi({ ...io, json: values.json, canRemove: Object.hasOwn(COMMANDS, 'remove') }),
    gitOptions: io.gitOptions,
    now: io.now?.(),
    beforeWrite: io.beforeWrite,
  };
}

const COMMANDS = {
  async list(args, io) {
    const { values } = parse(args, SOURCE_OPTIONS, { positionals: false });
    const kit = await loadKit({ ...requireSource(values), cwd: io.cwd, gitOptions: io.gitOptions });
    createUi(io).showList(kit);
  },

  async claude(args, io) {
    const { values, positionals } = parse(args, SOURCE_OPTIONS);
    const kit = await loadKit(
      { ...requireSource(values), cwd: io.cwd, gitOptions: io.gitOptions },
      { requested: positionals.length > 0 ? positionals : null },
    );
    const snippet = composeFragments(kit.resolved.map((name) => kit.fragments.get(name)));
    const presenter = createUi(io);
    if (snippet) presenter.out(snippet);
    else presenter.log('nenhum dos scopes tem trecho para o CLAUDE.md');
  },

  async install(args, io) {
    const { values, positionals } = parse(args, INSTALL_OPTIONS);
    const source = requireSource(values);
    if (positionals.length === 0 && (!io.interactive || values.json)) {
      throw new UsageError('informe ao menos um scope; veja `zhinan list`');
    }
    const options = changeOptions(values, positionals, io);
    options.ui.banner();
    options.ui.showResult(await install({ ...source, ...options }));
  },

  async update(args, io) {
    const { values, positionals } = parse(args, INSTALL_OPTIONS);
    requireOptions(values, 'ref');
    const options = changeOptions(values, positionals, io);
    options.ui.showResult(await update({ source: values.source, ref: values.ref, ...options }));
  },

  async diff(args, io) {
    const { values, positionals } = parse(args, SOURCE_OPTIONS);
    if (positionals.length > 1) throw new UsageError('diff aceita no máximo um scope');
    const entries = await diff({ ...values, root: io.cwd, scopes: positionals, gitOptions: io.gitOptions });
    createUi(io).showDiff(entries);
  },

  async remove(args, io) {
    const { values, positionals } = parse(args, REMOVE_OPTIONS);
    if (positionals.length !== 1) throw new UsageError('informe um scope para remover');
    const interactive = interactiveFor(values, io);
    const ui = createUi(io);
    ui.showRemovalResult(
      await remove({
        root: io.cwd,
        scope: positionals[0],
        cascade: Boolean(values.cascade),
        planOnly: Boolean(values.plan),
        yes: Boolean(values.yes),
        interactive,
        ui,
        now: io.now?.(),
        beforeWrite: io.beforeWrite,
      }),
    );
  },

  async status(args, io) {
    parse(args, {}, { positionals: false });
    createUi(io).showStatus(await status(io.cwd));
  },

  async doctor(args, io) {
    parse(args, {}, { positionals: false });
    const report = await doctor({ cwd: io.cwd, env: io.env });
    createUi(io).showDoctor(report);
    return report.healthy ? 0 : 1;
  },
};

/** Abertura: banner e uso. */
function showOpening(io) {
  const { data } = themes(io);
  io.stdout.write(`${bannerLines(data).join('\n')}\n\n${USAGE}\n`);
}

/** Borda da CLI: traduz argumentos, erros e códigos de saída (ARQ-004, SEC-025). */
export async function run(argv, context) {
  const io = { ...context, plain: argv.includes('--plain') };
  const [command, ...args] = argv.filter((arg) => arg !== '--plain');
  if (command === undefined) {
    showOpening(io);
    return 0;
  }
  if (command === '--help' || command === '-h') {
    io.stdout.write(`${USAGE}\n`);
    return 0;
  }
  try {
    if (!Object.hasOwn(COMMANDS, command)) throw new UsageError(`comando desconhecido: ${command}`);
    return (await COMMANDS[command](args, io)) ?? 0;
  } catch (error) {
    const prefix = error instanceof ZhinanError ? 'erro' : 'erro inesperado';
    const { glyphs, paint, style } = themes(io).err;
    const mark = style.rich ? `${paint('red', glyphs.error)} ` : '';
    io.stderr.write(`${mark}${prefix}: ${redactCredentials(sanitizeText(error.message))}\n`);
    if (error instanceof UsageError) io.stderr.write(`\n${USAGE}\n`);
    return 1;
  }
}
