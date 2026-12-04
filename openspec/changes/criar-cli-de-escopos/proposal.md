# Proposal

## Why

O conteúdo deste projeto (padrões de engenharia, subagentes e comandos do Claude Code) só chega a outros projetos por cópia manual, sujeita a esquecer dependências, sobrescrever arquivos locais e misturar versões. A CLI `zhinan` torna essa instalação repetível, sem quebrar projetos existentes.

## What Changes

- Nova CLI `zhinan`, em Node, que baixa o kit de um repositório git (`--source`) em uma tag ou commit (`--ref`).
- Scopes `docs`, `agents`, `commands` e `claude-md`, declarados em um manifesto `kit.json` com formato (`schema`), versão do conteúdo (`version`), dependências e política de conflito.
- Comando `install <scope...>`: mostra o plano de cada arquivo e só aplica após confirmação (`--plan`, `--yes`, `--json`).
- Conflitos tratados por `--on-conflict=ask|skip|new|backup`; sem terminal e sem decisão definida, a instalação falha.
- Lockfile `.zhinan/lock.json` com origem, versão e hash de cada arquivo; backup das substituições e restauração em caso de falha.
- Proteção de repositório com alterações não commitadas, liberada por `--allow-dirty`.
- Scope opcional `claude-md`, que insere ou atualiza apenas um bloco delimitado no `CLAUDE.md`.
- Comandos `list`, `claude [scope...]` (imprime o trecho sem gravar) e `status`.
- A pasta `zhinan-kit/` passa a ser um projeto próprio: raiz do repositório git, fonte oficial do kit e lugar do código e das changes.
- O conteúdo necessário é copiado para `zhinan-kit/`; na cópia, agentes e comando recebem o prefixo `zn-` (`/zn-ticket`, `zn-dev` e demais). Os originais ficam intactos.

Fora do escopo desta change:

- `update`, `diff`, `remove` e `doctor`: change `ciclo-de-vida-scopes`.
- Menu, banner, caixas, cores e animação: change `interface-terminal`.
- Variantes por plataforma (GitHub, GitLab ou nenhuma) e parametrização do Jira.
- Geração de pipelines de CI e instalação do OpenSpec.
- Publicação do pacote em um registro e criação do repositório remoto.

## Capabilities

### New Capabilities

- `cli-escopos`: obtenção do kit versionado, instalação de scopes com plano, conflitos e lockfile, bloco do `CLAUDE.md`, consulta de estado e proteções contra fonte maliciosa.

### Modified Capabilities

Nenhuma.

## Impact

- Código novo, `kit.json` e fragmentos do `CLAUDE.md` em `zhinan-kit/`.
- Nenhum arquivo original fora de `zhinan-kit/` é alterado; as changes do OpenSpec são movidas para `zhinan-kit/openspec/`.
- Passam a existir duas cópias dos agentes e padrões; a de `zhinan-kit/` é a oficial.
- Sem dependências de runtime além do Node e do `git` (COD-008).
- Projetos de destino recebem arquivos em `docs/`, `.claude/agents/`, `.claude/commands/` e `.zhinan/`, e um bloco no `CLAUDE.md` somente com o scope `claude-md`.
- O conteúdo baixado vira instrução para agentes com acesso a Bash (SEC-010, SEC-031).
