import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DestinationError } from '../domain/errors.js';
import { sanitizeText } from '../domain/text.js';
import { runGit } from './git.js';

export async function diffContents(path, current, incoming, gitOptions = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'zhinan-diff-'));
  try {
    const name = basename(path);
    const sides = [['seu', current], ['kit', incoming]];
    for (const [side, content] of sides) {
      await mkdir(join(dir, side));
      await writeFile(join(dir, side, name), content);
    }
    const result = await runGit(
      ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--no-color', '--', `seu/${name}`, `kit/${name}`],
      { ...gitOptions, cwd: dir },
    );
    // Para o `git diff --no-index`, o código 1 significa "há diferenças".
    if (result.code > 1) throw new DestinationError('não foi possível gerar o diff');
    return sanitizeText(result.stdout.toString('utf8'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
