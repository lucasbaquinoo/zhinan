# Proposal

## Why

Hoje `zn-analista` e `zn-release` só falam com o Jira pelo MCP `atlassian`. Sem o MCP habilitado, o fluxo `/zn-ticket` não consegue ler o ticket nem registrar o PR. O Jira também precisa de credenciais (URL, e-mail, token), e o kit não tem onde guardá-las sem arriscar que vão para o git (SEC-020, SEC-021).

Ao mesmo tempo, os padrões em `docs/standards` e o estado da CLI passam a morar juntos em `.zhinan/`, uma pasta local que nunca sobe para o repositório.

## What Changes

- Novo scope `jira`, que instala o script `.claude/scripts/zn-jira.mjs` (Node ≥ 20, sem dependências) e cria o config `.zhinan/jira.json` a partir de um modelo com valores fictícios.
- O script faz `get`, `comment`, `transitions` e `transition` pela REST API do Jira e cobre Cloud (Basic, `email:token`) e Server/Data Center (Bearer, PAT). O token vem de `JIRA_API_TOKEN` ou do config, com a variável de ambiente tendo precedência.
- `zn-analista` e `zn-release` continuam usando o MCP quando ele está ativo e passam a usar o script quando não está. `zn-analista` ganha `Bash` restrito ao script.
- Os docs passam de `docs/standards` para `.zhinan/docs/standards`. As referências em `kit.json`, `claude/docs.md`, `zn-arquiteto`, `zn-dev`, `zn-revisor` e no README são atualizadas. Os agentes avisam e param se `.zhinan/docs/` não existir.
- Toda aplicação (`install` e `update`) garante que o `.gitignore` da raiz do projeto ignore `.zhinan/`: acrescenta a linha se o arquivo existir e cria o arquivo só com ela se não existir. A operação é idempotente e preserva o resto do arquivo.
- O config do Jira é um arquivo do usuário: criado só se não existir, com modo `0600`, e nunca atualizado, comparado nem removido pela CLI.
- `.claude/agents` e `.claude/commands` continuam em `.claude/` e versionados. `lock.json` continua em `.zhinan/` e passa a ser ignorado junto.
- **BREAKING**: os docs saem de `docs/standards`. Em projetos já instalados, `update` remove com backup os arquivos intactos do local antigo e mantém os editados.
- **BREAKING**: `.zhinan/` inteira deixa de ser versionada, inclusive o `lock.json`. O estado da instalação passa a ser por máquina, e os padrões só existem em quem rodou `zhinan install`.

## Capabilities

### New Capabilities
- `integracao-jira`: acesso ao Jira pela REST API quando o MCP não está habilitado, incluindo o config, a autenticação Cloud e Server/Data Center, a precedência do token e o comportamento dos agentes.

### Modified Capabilities
- `cli-escopos`: destinos permitidos passam a incluir `.zhinan/docs/` e `.claude/scripts/`, com o estado da CLI continuando protegido. O manifesto ganha destino distinto da origem e arquivo de configuração do usuário. A CLI passa a manter `.zhinan/` no `.gitignore` da raiz.
- `ciclo-de-vida-scopes`: `update` e `remove` MUST NOT alterar nem apagar o config do usuário, e a mudança de local dos docs segue as regras de arquivos retirados.

## Impact

- Código: `src/domain/paths.js`, `src/domain/manifest.js`, `src/infra/apply.js` (hoje grava `.zhinan/.gitignore`), `src/app/install.js`, `update.js` e `remove.js`.
- Kit distribuído: `kit.json` (scope `jira`, novos destinos), `claude/docs.md`, `.claude/agents/*`, `.claude/commands/zn-ticket.md`, novo `.claude/scripts/zn-jira.mjs`, README.
- Segurança: SEC-010 (allowlist de destinos), SEC-020 e SEC-021 (segredo fora do git), SEC-024 e SEC-025 (token fora de logs e erros). O script faz chamadas de rede e precisa de HTTPS obrigatório e limite de redirects.
- Fora do escopo: criação ou edição de tickets, busca por JQL, anexos, OAuth, e guardar o token em cofre do sistema.
