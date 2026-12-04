# Convenções de Código

## COD-001 — Siga as convenções existentes (MUST)
**Regra:** antes de criar um padrão novo, imite o estilo, a estrutura e os
nomes do código ao redor. Formatação e lint do projeto passam sem exceções
silenciosas (`eslint-disable`, `noqa`, `@SuppressWarnings` exigem justificativa em comentário).
**Verificação:** CI (formatter + linter).

## COD-002 — Nomes que revelam intenção (SHOULD)
**Regra:** nomes descrevem o que algo é ou faz. Evite abreviações obscuras
e nomes genéricos (`data`, `tmp`, `handle`).
**Verificação:** Revisão.

## COD-003 — Funções pequenas e coesas (SHOULD)
**Regra:** cada função faz uma coisa. Evite aninhamento profundo (use
retorno antecipado) e listas longas de parâmetros (agrupe em objeto).
**Verificação:** Revisão + CI (limite de complexidade ciclomática).

## COD-004 — Tratamento de erros explícito (MUST)
**Regra:** nunca engula exceções. Trate, propague ou registre com contexto.
Use os tipos de erro definidos em ARQ-004.
**Errado:** `try { ... } catch (e) {}`
**Certo:** tratar com ação clara ou propagar com contexto.
**Verificação:** CI (lint) + Revisão.

## COD-005 — Escopo restrito à tarefa (MUST)
**Regra:** a mudança implementa o que foi aprovado na spec. Refatorações e
correções fora do escopo viram outro ticket ou PR separado.
**Verificação:** Revisão.

## COD-006 — Comentários explicam o porquê (SHOULD)
**Regra:** comente decisões não óbvias, restrições e armadilhas, não o que o
código já diz. Remova código comentado e TODOs sem ticket associado.
**Verificação:** Revisão.

## COD-007 — Sem números e textos mágicos (SHOULD)
**Regra:** valores com significado (limites, timeouts, status) viram constantes
ou configuração nomeadas.
**Verificação:** Revisão.

## COD-008 — Dependências novas justificadas (MUST)
**Regra:** não adicione biblioteca se a plataforma ou uma dependência já
existente resolve. Justifique na mensagem de commit e siga SEC-030.
**Verificação:** Revisão + CI.
