# Testes

## COD-020 — Todo cenário da spec tem teste (MUST)
**Regra:** cada `#### Scenario` em `openspec/changes/**/specs/` tem pelo menos
um teste automatizado. Comportamento novo sem teste não passa na revisão.
**Verificação:** Revisão (matriz cenário → teste) + CI.

## COD-021 — Pirâmide de testes (SHOULD)
**Regra:** muitos testes unitários rápidos, alguns de integração (banco, filas,
APIs), poucos ponta a ponta para fluxos críticos.
**Verificação:** Revisão.

## COD-022 — Casos de borda e de erro (MUST)
**Regra:** além do caminho feliz, teste: vazio/nulo, limites, entradas
inválidas, falha de dependências e timeouts.
**Verificação:** Revisão.

## COD-023 — Testes de segurança básicos (MUST)
**Regra:** para endpoints novos, teste: sem autenticação, com permissão
insuficiente, acesso ao recurso de outro usuário/tenant (SEC-001 a SEC-003) e
entradas maliciosas simples (SEC-010 a SEC-013).
**Verificação:** Teste + Revisão.

## COD-024 — Testes determinísticos e isolados (MUST)
**Regra:** sem dependência de ordem, relógio real, rede externa ou dados
compartilhados. Use fakes/mocks nas bordas e dados criados pelo próprio teste.
**Verificação:** CI (execução repetida/aleatória) + Revisão.

## COD-025 — Nunca enfraquecer testes para passar (MUST)
**Regra:** não use `skip`, `xfail`, `.only` nem relaxe asserts para fazer o
build passar. Se o teste está errado, corrija e explique no PR.
**Verificação:** CI (lint que proíbe `.only`) + Revisão.

## COD-026 — Dados de teste sem informações reais (MUST)
**Regra:** use dados fictícios; nunca CPFs, e-mails, tokens ou segredos reais.
**Verificação:** CI (scan de segredos) + Revisão.
