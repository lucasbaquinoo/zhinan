#!/usr/bin/env node
import { run } from '../src/cli/main.js';
import { createPrompter } from '../src/cli/prompt.js';

const prompter = createPrompter(process.stdin, process.stderr);
try {
  process.exitCode = await run(process.argv.slice(2), {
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
