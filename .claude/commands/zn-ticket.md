---
description: Executa o fluxo completo de um ticket do Jira (análise, plano, implementação, QA, revisão e PR)
argument-hint: PROJ-123
allowed-tools: Task, Read, Grep, Glob, Bash, Edit, Write, mcp__atlassian__*, mcp__github__*, mcp__gitlab__*
---

Execute o fluxo completo para o ticket **$ARGUMENTS** usando os subagentes
`zn-analista`, `zn-arquiteto`, `zn-dev`, `zn-qa`, `zn-revisor` e `zn-release`.

Se `$ARGUMENTS` estiver vazio, peça o ID do ticket e pare.

## Regras do orquestrador

- Delegue cada etapa ao subagente indicado. Não faça o trabalho dele.
- Repasse ao próximo agente o resultado do anterior (caminhos e resumos).
- Nos pontos marcados com PAUSA, pare e espere a resposta do usuário.
- Nunca faça push, abra PR ou altere o Jira sem a aprovação da etapa 7.
- Se um agente parar porque `.zhinan/docs/standards/README.md` não existe, pare
  o fluxo e diga ao usuário para executar `zhinan install docs`.
- O Jira é acessado pelo MCP `atlassian` ou, sem ele, por
  `.claude/scripts/zn-jira.mjs`. Nunca leia `.zhinan/jira.json`.
- O PR (GitHub) ou Merge Request (GitLab) é aberto pelo `zn-release`, pelo MCP
  do provedor ou, sem ele, por `.claude/scripts/zn-git.mjs`. Nunca leia
  `.zhinan/git.json`.
- Limite de 3 ciclos entre `zn-dev` e `zn-qa`, e 2 entre `zn-dev` e `zn-revisor`.
  Se estourar, pare e reporte o impasse.
- Mantenha uma lista de tarefas com as etapas e atualize o status.

## Etapas

1. **Análise** — chame `zn-analista` com o ticket $ARGUMENTS.
   - Se o veredito for BLOQUEADO: **PAUSA**. Mostre as perguntas ao usuário,
     colete as respostas e chame `zn-analista` de novo com elas.
   - Repita até PRONTO PARA DESIGN.

2. **Plano** — chame `zn-arquiteto` com o resultado da análise e as respostas.
   - **PAUSA**: mostre o resumo do plano (decisões, desvios de padrão,
     riscos) e peça aprovação. Se pedirem ajustes, volte ao `zn-arquiteto`.

3. **Branch** — crie `feature/$ARGUMENTS-<slug>` a partir da base atualizada.
   Não prossiga se houver alterações não commitadas que não sejam suas.

4. **Implementação** — chame `zn-dev` com o caminho da change em
   `openspec/changes/`.

5. **Testes** — chame `zn-qa`.
   - Se REPROVADO: devolva os defeitos ao `zn-dev` e repita a etapa 5.

6. **Revisão** — chame `zn-revisor`.
   - Se REPROVADO: devolva os achados CRÍTICOS e ALTOS ao `zn-dev`, depois
     rode `zn-qa` e `zn-revisor` de novo.

7. **Aprovação final** — **PAUSA**. Apresente ao usuário: resumo da mudança,
   resultado de testes, veredito do zn-revisor e ressalvas. Pergunte:
   "Posso fazer push, abrir o PR e comentar no Jira?"
   Se for sim, pergunte também se deve mover o status do ticket.

8. **Entrega** — chame `zn-release` informando as autorizações dadas.

9. **Encerramento** — responda com a URL do PR, o que foi feito no Jira e
   as pendências para o revisor humano. Não recapitule as etapas.
