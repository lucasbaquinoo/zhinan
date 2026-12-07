import { run } from './main.js';
import { createPrompter } from './prompt.js';

/** Liga a CLI ao processo. `origin` diz de onde vem o kit; só o código o define. */
export async function start(origin) {
  const prompter = createPrompter(process.stdin, process.stderr);
  try {
    process.exitCode = await run(process.argv.slice(2), {
      origin,
      cwd: process.cwd(),
      stdout: process.stdout,
      stderr: process.stderr,
      stdin: process.stdin,
      interactive: Boolean(process.stdin.isTTY && process.stderr.isTTY),
      ask: prompter.ask,
    });
  } finally {
    prompter.close();
  }
}
