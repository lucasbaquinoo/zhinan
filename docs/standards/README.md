# Padrões de Engenharia

Índice das diretrizes obrigatórias. Abra o arquivo do tema relevante antes de
projetar, implementar ou revisar. Cada regra tem um ID estável: cite-o em
specs, commits, PRs e revisões.

**Níveis:** `MUST` = obrigatório (bloqueia PR) · `SHOULD` = esperado (exige
justificativa para desviar) · `MAY` = recomendado.

**Desvios:** registre a justificativa em `design.md` e marque como "requer
aprovação humana".

## Arquitetura — `arquitetura/`
| Arquivo | Regras | Tema |
|---|---|---|
| [principios.md](arquitetura/principios.md) | ARQ-001 a ARQ-008 | Camadas, dependências, contratos, erros, observabilidade |
| [adr-template.md](arquitetura/adr-template.md) | — | Modelo de Architecture Decision Record |

## Segurança — `seguranca/`
| Arquivo | Regras | Tema |
|---|---|---|
| [autenticacao-autorizacao.md](seguranca/autenticacao-autorizacao.md) | SEC-001 a SEC-006 | Identidade, sessões, permissões, multi-tenant |
| [entrada-saida.md](seguranca/entrada-saida.md) | SEC-010 a SEC-016 | Validação, injeções, XSS, SSRF, uploads |
| [dados-segredos.md](seguranca/dados-segredos.md) | SEC-020 a SEC-026 | Segredos, dados pessoais, criptografia, logs |
| [dependencias-infra.md](seguranca/dependencias-infra.md) | SEC-030 a SEC-035 | Dependências, containers, CI/CD, configuração |

## Código — `codigo/`
| Arquivo | Regras | Tema |
|---|---|---|
| [convencoes.md](codigo/convencoes.md) | COD-001 a COD-008 | Legibilidade, erros, escopo, dependências |
| [testes.md](codigo/testes.md) | COD-020 a COD-026 | Estratégia e qualidade dos testes |
| [git-e-pr.md](codigo/git-e-pr.md) | COD-040 a COD-046 | Branches, commits, Pull Requests |

## Como estas regras são verificadas
Cada regra indica o campo **Verificação**: `CI` (automático), `Revisão`
(humana ou agente revisor) ou `Teste`. Regras só em `Revisão` dependem de
atenção: prefira automatizá-las com o tempo.
