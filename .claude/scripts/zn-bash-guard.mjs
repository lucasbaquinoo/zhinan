#!/usr/bin/env node
// Hook PreToolUse do `zn-analista`: o campo `tools` do agente não restringe comandos,
// então só passam as duas leituras do Jira, escritas exatamente assim (SEC-011).
// Sair com código 2 bloqueia a chamada; qualquer dúvida bloqueia.

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ALLOWED = /^node \.claude\/scripts\/zn-jira\.mjs (get|transitions) [A-Z][A-Z0-9_]+-\d+$/;

export const isAllowed = (input) => typeof input?.tool_input?.command === 'string' && ALLOWED.test(input.tool_input.command);

// `import.meta.url` vem com os links resolvidos e `argv[1]` não: sem `realpathSync`, um projeto
// acessado por link simbólico pularia este bloco e liberaria tudo.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  let allowed = false;
  try {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    allowed = isAllowed(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch {
    allowed = false;
  }
  if (!allowed) {
    process.stderr.write('bloqueado: este agente só pode executar `node .claude/scripts/zn-jira.mjs get|transitions <ID>`\n');
    process.exitCode = 2;
  }
}
