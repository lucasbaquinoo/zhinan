# Princípios de Arquitetura

## ARQ-001 — Dependências apontam para dentro (MUST)
**Regra:** a regra de negócio (domínio) não depende de framework, banco,
HTTP ou serviços externos. Camadas externas dependem das internas, nunca o contrário.
**Errado:** entidade de domínio importando o cliente HTTP ou o ORM.
**Certo:** domínio define uma interface (porta); infraestrutura a implementa.
**Verificação:** CI (teste de arquitetura / regra de imports) + Revisão.

## ARQ-002 — Separação em camadas (MUST)
**Regra:** controllers/handlers só traduzem entrada/saída; a lógica fica em
serviços/casos de uso; acesso a dados fica em repositórios.
**Errado:** regra de negócio ou SQL dentro do controller.
**Certo:** controller → caso de uso → repositório.
**Verificação:** Revisão + regra de imports no CI.

## ARQ-003 — Contratos explícitos e versionados (MUST)
**Regra:** APIs e eventos públicos têm contrato documentado (OpenAPI, schema)
e mudanças incompatíveis exigem nova versão.
**Errado:** renomear um campo da resposta sem versionar.
**Certo:** adicionar campo novo (compatível) ou publicar `/v2`.
**Verificação:** CI (diff de contrato) + Revisão.

## ARQ-004 — Tratamento de erros consistente (MUST)
**Regra:** erros têm tipos/códigos definidos, são tratados na borda e retornam
resposta padronizada, sem expor stack trace, SQL ou detalhes internos.
**Errado:** `catch (e) { return e.message }` ou engolir exceção silenciosamente.
**Certo:** mapear exceção de domínio → código HTTP + mensagem segura; logar o detalhe internamente.
**Verificação:** Teste + Revisão.

## ARQ-005 — Operações externas com timeout, retry e idempotência (MUST)
**Regra:** toda chamada a serviço externo define timeout; retries usam backoff
e só para operações idempotentes; operações de escrita críticas aceitam chave de idempotência.
**Errado:** chamada HTTP sem timeout; retry infinito em POST de pagamento.
**Certo:** timeout curto, no máximo N tentativas com backoff exponencial, chave de idempotência.
**Verificação:** Revisão.

## ARQ-006 — Observabilidade (SHOULD)
**Regra:** logs estruturados com correlation-id, métricas de latência e erro, e
health checks. Logs não contêm dados sensíveis (ver SEC-024).
**Verificação:** Revisão.

## ARQ-007 — Configuração fora do código (MUST)
**Regra:** configuração por ambiente vem de variáveis de ambiente ou serviço de
configuração; segredos nunca ficam no repositório (ver SEC-020).
**Verificação:** CI (scan de segredos) + Revisão.

## ARQ-008 — Simplicidade e decisões registradas (SHOULD)
**Regra:** prefira a solução mais simples que atenda aos critérios de aceite.
Decisões arquiteturais relevantes (nova tecnologia, padrão, integração)
viram um ADR usando [adr-template.md](adr-template.md).
**Verificação:** Revisão.
