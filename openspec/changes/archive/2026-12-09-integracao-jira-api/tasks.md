# Tasks

## 1. Destinos permitidos e manifesto

- [x] 1.1 Em `src/domain/paths.js`, trocar `docs` por `.zhinan/docs` em `ALLOWED_ROOTS`, acrescentar `.claude/scripts` e abrir exceção em `assertNotSensitive` só para o prefixo `.zhinan/docs/` e o destino exato `.zhinan/jira.json`. Verificar com testes em `test/domain.test.js`: aceita `.zhinan/docs/x`, rejeita `.zhinan/lock.json`, `.zhinan/backup/x`, `.zhinan/incoming/x`, `docs/x`, `..` e caminho absoluto.
- [x] 1.2 Em `src/domain/manifest.js`, aceitar em `paths` objetos `{ from, to }` (texto continua origem = destino) e o campo `userConfig` `{ from, to }` somente com destino `.zhinan/jira.json`; rejeitar campos extras. Verificar com testes de manifesto válido e inválido em `test/kit.test.js`.
- [x] 1.3 Aceitar no parser do lock os caminhos `docs/` de instalações anteriores apenas como legado, para retirada ou manutenção, nunca para gravação. Verificar com um lock v1 de fixture que carrega sem erro, e um teste de que nenhum plano grava em `docs/`.

## 2. Origem e destino distintos na instalação

- [x] 2.1 Propagar `from`/`to` pela leitura do kit, resolução de scopes, plano e lock (`src/app/kit.js`, `install.js`, `src/domain/plan.js`, `records.js`), lendo da origem e gravando e registrando o destino. Verificar com teste em que `docs/standards` do kit é instalado em `.zhinan/docs/standards` e o lock registra o destino.
- [x] 2.2 Garantir que `diff` e `update` leiam a versão antiga da origem correta e comparem com o destino (`src/app/diff.js`, `update.js`). Verificar com teste de `diff` em um scope com origem ≠ destino.

## 3. Arquivo de configuração do usuário

- [x] 3.1 Implementar a criação do `userConfig` só se o destino não existir, com modo `0600`, sem registrá-lo no lock, e aviso quando o modo não puder ser aplicado (Windows). Verificar com testes: cria quando ausente, mantém byte a byte quando existe (inclusive com `--on-conflict=backup`) e permissão `0600` em POSIX.
- [x] 3.2 Validar na leitura do kit que o modelo contém só valores fictícios óbvios e rejeitar o kit caso contrário. Verificar com teste que um modelo com token de aparência real falha e não grava nada.
- [x] 3.3 Garantir que `update`, `remove`, `diff` e `status` ignoram o config (sem backup, `incoming` nem "editado"). Verificar com testes de `update jira`, `remove jira`, config apagado e reinstalado, e `status` após edição do config.
- [x] 3.4 Fazer o plano e a saída listarem o config como "novo, não gerenciado" ou "preservado" e dizerem o que preencher. Verificar no teste do plano e da saída `--json`.

## 4. `.gitignore` da raiz

- [x] 4.1 Criar a função pura que calcula o `.gitignore` (detecta `.zhinan`, `.zhinan/`, `/.zhinan`, `/.zhinan/`; acrescenta ao final preservando conteúdo e fim de linha, sem colar na última linha quando falta a quebra final; cria o arquivo se não existir). Verificar com testes unitários: sem arquivo, com arquivo, linha já presente, CRLF, sem quebra final, idempotência.
- [x] 4.2 Integrar em `applyChanges` (`src/infra/apply.js`) como uma escrita do mesmo plano, antes da saída antecipada de "sem mudanças", com backup e restauração em caso de falha. Verificar com testes: arquivo criado é removido se a aplicação falha, `.gitignore` existente volta ao conteúdo anterior, `--plan` não grava, link simbólico no `.gitignore` aborta.
- [x] 4.3 Listar a alteração do `.gitignore` no plano e na saída `--json`. Verificar no teste do plano.
- [x] 4.4 Avisar quando `git ls-files .zhinan` não for vazio (arquivos já rastreados). Verificar com um repositório de teste que rastreou `.zhinan/lock.json`.
- [x] 4.5 Verificar o efeito: em um repositório git de teste, `git status --porcelain` não lista nada em `.zhinan/` depois de `install docs jira`.

## 5. Docs em `.zhinan/docs` e migração

- [x] 5.1 Atualizar `kit.json` (scope `docs` com `{ from: docs/standards, to: .zhinan/docs/standards }`, scope `jira` com o script e o `userConfig`) e `claude/docs.md` (`@.zhinan/docs/standards/README.md`). Verificar com `openspec`-style fixture: `list` mostra `jira` e o fragmento aponta para o novo caminho.
- [x] 5.2 Teste de migração em `test/update.test.js`: projeto instalado com o kit antigo, `update` leva os docs a `.zhinan/docs/standards`, remove os antigos intactos com backup, mantém e lista os editados, recompõe o bloco do `CLAUDE.md` intacto e preserva o editado em `incoming`. Verificar com o teste passando, inclusive com `--yes` sem terminal.
- [x] 5.3 Remover pastas vazias que a CLI criou em `docs/` após a migração sem tocar em outros arquivos. Verificar no teste 5.2.

## 6. Script `zn-jira.mjs`

- [x] 6.1 Criar `.claude/scripts/zn-jira.mjs` com leitura e validação do config e do token (`JIRA_API_TOKEN` antes do arquivo), modelo recusado, URL HTTPS obrigatória e validação do ID do ticket. Verificar com testes unitários dos erros (ausente, campo faltando, modelo não preenchido, `http://`, ID inválido), importando as funções sem rede.
- [x] 6.2 Implementar `get`, `comment` (texto pelo stdin), `transitions` e `transition` sobre `/rest/api/2`, com Basic e Bearer, `redirect: 'manual'` (até 3 no mesmo host, nunca com a credencial para outro), tempo limite de 15 s e erros sem corpo da resposta. Verificar com testes usando `fetch` injetado: cabeçalhos Basic e Bearer, redirecionamento para outro host recusado, 401, 403, 404, timeout e transição inexistente listando as disponíveis.
- [x] 6.3 Verificar que nem o token nem o cabeçalho aparecem em stdout, stderr ou mensagens de erro, em nenhum caminho de falha. Verificar com um teste que roda o script como processo e procura o token na saída.
- [x] 6.4 Criar o modelo `claude/jira.template.json` com valores fictícios óbvios e verificar que o script o recusa.

## 7. Agentes, comando e documentação

- [x] 7.1 Verificar em uma sessão real se `tools: Bash(node .claude/scripts/zn-jira.mjs:*)` é respeitado no frontmatter de subagente e registrar o resultado em `design.md` (D12). Se não for, manter a restrição no prompt do agente e anotar a limitação.
- [x] 7.2 Atualizar `zn-analista` e `zn-release` (MCP primeiro, script se o MCP estiver desligado, escrita só com aprovação) e `zn-ticket` (`allowed-tools`). Verificar lendo o texto final contra os cenários de `integracao-jira`.
- [x] 7.3 Atualizar `zn-analista`, `zn-arquiteto`, `zn-dev`, `zn-revisor` e `zn-release` com a verificação de `.zhinan/docs/standards/README.md` (parar e indicar `zhinan install docs`) e trocar as referências `docs/standards` por `.zhinan/docs/standards`. Verificar com `grep -rn "docs/standards" .claude claude` sem resultados fora de `.zhinan/docs/standards`.
- [x] 7.4 Atualizar o `README.md` (tabela de scopes, `.zhinan/docs`, scope `jira`, configuração e `JIRA_API_TOKEN`, onboarding `zhinan install docs`, migração via `update`). Verificar que os comandos documentados rodam como escritos em um projeto de teste.
- [x] 7.5 No `CLAUDE.md` do próprio kit, documentar que trabalhar neste repositório com os agentes exige `zhinan install docs` local. Verificar lendo o trecho.

## 8. Integração

- [x] 8.1 Rodar `npm run lint` e `npm test` e verificar que passam, incluindo as suítes existentes de `cli-escopos` e `ciclo-de-vida-scopes`.
- [x] 8.2 Rodar `openspec validate integracao-jira-api --strict`. Verificar que passa.
- [x] 8.3 Fluxo ponta a ponta em um projeto temporário, sem `.gitignore`: `install docs jira` cria `.gitignore` com `.zhinan/`, `.zhinan/docs/`, `.zhinan/jira.json` (0600), e o script recusa o modelo. Repetir com `.gitignore` existente. Verificar a saída de cada passo.

## Workflow follow-up

- Revisar a change com `zn-revisor` (SEC-010, SEC-020, SEC-021, SEC-024, SEC-025).
- Arquivar a change depois da aprovação da revisão.

## 9. Ajustes após a verificação

- [x] 9.1 Restringir o `Bash` do `zn-analista` com o hook `zn-bash-guard.mjs`, instalado pelo scope `agents`. Verificar com `test/bash-guard.test.js` e em uma sessão real.
- [x] 9.2 Subir `package.json` e `kit.json` para `3.0.0` (mudanças incompatíveis). Verificar com `npm test`.
