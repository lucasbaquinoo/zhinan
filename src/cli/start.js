import { run } from './main.js';
import { createPrompter } from './prompt.js';

/** Liga a CLI ao processo. `kitRoot` é o diretório do kit; só o código o define. */
export async function start(kitRoot) {
  const prompter = createPrompter(process.stdin, process.stderr);
  try {
    process.exitCode = await run(process.argv.slice(2), {
      kitRoot,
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
