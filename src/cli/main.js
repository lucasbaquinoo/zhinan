import { parseArgs } from 'node:util';
import { install } from '../app/install.js';
import { loadKit } from '../app/kit.js';
import { status } from '../app/status.js';
import { composeFragments } from '../domain/claude-block.js';
import { UsageError, ZhinanError } from '../domain/errors.js';
import { CONFLICT_FLAGS } from '../domain/plan.js';
import { redactCredentials, sanitizeText } from '../domain/text.js';
import { createPresenter } from './presenter.js';

export const USAGE = `uso: zhinan <comando>

  list    --source <repo> --ref <tag|commit>
  claude  [scope...] --source <repo> --ref <tag|commit>
  install <scope...> --source <repo> --ref <tag|commit>
          [--plan] [--yes] [--on-conflict=${CONFLICT_FLAGS.join('|')}] [--allow-dirty] [--json]
  status`;

const SOURCE_OPTIONS = { source: { type: 'string' }, ref: { type: 'string' } };
const INSTALL_OPTIONS = {
  ...SOURCE_OPTIONS,
  plan: { type: 'boolean' },
  yes: { type: 'boolean' },
  'on-conflict': { type: 'string' },
  'allow-dirty': { type: 'boolean' },
  json: { type: 'boolean' },
};

function parse(args, options, { positionals = true } = {}) {
  try {
    return parseArgs({ args, options, allowPositionals: positionals, strict: true });
  } catch (error) {
    if (error.code?.startsWith('ERR_PARSE_ARGS')) throw new UsageError(error.message);
    throw error;
  }
}

function requireSource(values) {
  for (const name of ['source', 'ref']) {
    if (values[name] === undefined) throw new UsageError(`parâmetro obrigatório ausente: --${name}`);
  }
  return { source: values.source, ref: values.ref };
}

const COMMANDS = {
  async list(args, io) {
    const { values } = parse(args, SOURCE_OPTIONS, { positionals: false });
    const kit = await loadKit({ ...requireSource(values), cwd: io.cwd, gitOptions: io.gitOptions });
    createPresenter(io).showList(kit);
  },

  async claude(args, io) {
    const { values, positionals } = parse(args, SOURCE_OPTIONS);
    const kit = await loadKit(
      { ...requireSource(values), cwd: io.cwd, gitOptions: io.gitOptions },
      { requested: positionals.length > 0 ? positionals : null },
    );
    const snippet = composeFragments(kit.resolved.map((name) => kit.fragments.get(name)));
    const presenter = createPresenter(io);
    if (snippet) presenter.out(snippet);
    else presenter.log('nenhum dos scopes tem trecho para o CLAUDE.md');
  },

  async install(args, io) {
    const { values, positionals } = parse(args, INSTALL_OPTIONS);
    const source = requireSource(values);
    const flag = values['on-conflict'];
    if (flag !== undefined && !CONFLICT_FLAGS.includes(flag)) {
      throw new UsageError(`--on-conflict aceita: ${CONFLICT_FLAGS.join(', ')}`);
    }
    if (positionals.length === 0) throw new UsageError('informe ao menos um scope; veja `zhinan list`');
    if (values.json && !values.yes && !values.plan) throw new UsageError('--json exige --yes ou --plan');

    // Com --json nenhuma pergunta é feita.
    const interactive = io.interactive && !values.json;
    if (!interactive && !values.yes && !values.plan) {
      throw new UsageError('sem terminal interativo: use --yes para aplicar ou --plan para simular');
    }

    const presenter = createPresenter({ ...io, json: values.json });
    const result = await install({
      ...source,
      root: io.cwd,
      scopes: positionals,
      flag,
      planOnly: Boolean(values.plan),
      yes: Boolean(values.yes),
      allowDirty: Boolean(values['allow-dirty']),
      interactive,
      ui: presenter,
      gitOptions: io.gitOptions,
      now: io.now?.(),
      beforeWrite: io.beforeWrite,
    });
    presenter.showResult(result);
  },

  async status(args, io) {
    parse(args, {}, { positionals: false });
    createPresenter(io).showStatus(await status(io.cwd));
  },
};

/** Borda da CLI: traduz argumentos, erros e códigos de saída (ARQ-004, SEC-025). */
export async function run(argv, io) {
  const [command, ...args] = argv;
  if (command === undefined || command === '--help' || command === '-h') {
    io.stdout.write(`${USAGE}\n`);
    return 0;
  }
  try {
    if (!Object.hasOwn(COMMANDS, command)) throw new UsageError(`comando desconhecido: ${command}`);
    await COMMANDS[command](args, io);
    return 0;
  } catch (error) {
    const prefix = error instanceof ZhinanError ? 'erro' : 'erro inesperado';
    io.stderr.write(`${prefix}: ${redactCredentials(sanitizeText(error.message))}\n`);
    if (error instanceof UsageError) io.stderr.write(`\n${USAGE}\n`);
    return 1;
  }
}
