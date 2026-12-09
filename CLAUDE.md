# Diretrizes do projeto

Este repositório é a CLI `zhinan` e a fonte oficial do kit que ela distribui.
O `kit.json` define o que é distribuído; os fragmentos ficam em `claude/`.

## Padrões obrigatórios
Antes de projetar, implementar ou revisar qualquer mudança, consulte o índice
e abra os arquivos dos temas relevantes. Cite o ID da regra (ex.: SEC-011,
ARQ-001) ao justificar decisões e em achados de revisão.

@docs/standards/README.md

## Usar os agentes neste repositório
Os agentes em `.claude/agents/` leem os padrões em `.zhinan/docs/standards/`, e
param se eles faltarem. Antes de usá-los aqui, rode `zhinan install docs` (a
pasta `.zhinan/` já é ignorada). A cópia instalada vem da versão publicada: o
fonte dos padrões continua em `docs/standards/`, e é lá que se edita.

## Fluxo de trabalho
- Tickets são executados com `/zn-ticket PROJ-123` (subagentes em `.claude/agents/`).
- Nunca trabalhe direto em `main`; nunca faça push, PR ou altere o Jira sem aprovação explícita.
- Comandos: não há build; lint com `npm run lint`; testes com `npm test`.
