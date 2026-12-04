# Git e Pull Requests

## COD-040 — Nunca trabalhe direto na branch principal (MUST)
**Regra:** use `feature/<TICKET>-<slug>` (ou `fix/`, `chore/`). Exemplo:
`feature/PROJ-123-filtro-de-perfil`.
**Verificação:** Branch protection no GitHub.

## COD-041 — Commits pequenos e semânticos (SHOULD)
**Regra:** Conventional Commits, com o ticket no escopo ou corpo, um assunto
por commit.
**Exemplo:** `feat(perfil): adiciona filtro por equipe (PROJ-123)`
**Tipos:** `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`.
**Verificação:** CI (commitlint) ou Revisão.

## COD-042 — PRs pequenos e focados (SHOULD)
**Regra:** um PR por ticket, idealmente com menos de ~400 linhas alteradas.
Mudanças grandes são divididas em PRs sequenciais.
**Verificação:** Revisão.

## COD-043 — Descrição completa do PR (MUST)
**Regra:** todo PR usa o template: link do ticket, resumo e motivação, o que
mudou, como testar, impacto de segurança e checklist.
**Verificação:** Template do PR + Revisão.

## COD-044 — Checks obrigatórios antes do merge (MUST)
**Regra:** build, testes, lint, scan de segredos e de dependências passam.
Pelo menos uma aprovação humana; áreas sensíveis (CODEOWNERS) exigem
aprovação do responsável.
**Verificação:** Branch protection + CODEOWNERS.

## COD-045 — Sem force-push em branches compartilhadas (MUST)
**Regra:** não reescreva histórico de branches de outras pessoas nem da
principal. Em branch própria, só antes de pedir revisão.
**Verificação:** Branch protection.

## COD-046 — Merge só por humanos (MUST)
**Regra:** agentes de IA podem abrir PRs, mas o merge é decisão humana.
O PR menciona o agente e o modelo usados quando houver código gerado por IA.
**Verificação:** Branch protection + Revisão.
