# Design

## Context

Parte do domínio, lockfile e adaptadores definidos em `criar-cli-de-escopos` (ver o `design.md` daquela change). Comportamento em `specs/ciclo-de-vida-scopes/spec.md`.

## Goals / Non-Goals

**Goals:** reutilizar o planejador e o aplicador reversível; funcionar sem rede sempre que o lock bastar.

**Non-Goals:** mesclagem de três vias, restauração automática de backups, integração com Jira ou MCP.

## Decisions

### `update` é um plano sobre o lock
Mesmo classificador da instalação, com o estado adicional "retirado do kit". `--ref` explícito mantém a versão fixada (SEC-031); alternativa descartada: buscar a tag mais recente automaticamente. Voltar para uma versão anterior é permitido e fica visível no plano.

### `diff` com `git`
`git diff --no-index --no-ext-diff --no-textconv`, com argumentos em lista, evita biblioteca de diff (COD-008, SEC-012). Código de saída `1` do `git` significa "há diferenças" e não é erro. A saída tem caracteres de controle removidos.

### `remove` funciona sem rede
Usa `requires`, `fragment`, hashes e `origin` gravados no lock. Diretórios só são apagados se ficarem vazios e estiverem dentro dos destinos permitidos.

### `doctor` com escopo reduzido
Somente `git`, `gh` e `openspec`. O documento cita token do Jira e `zhinan fetch`, que não estão definidos. A saída de `gh auth status` não é repassada.

## Ameaças e mitigações

| Ameaça | Mitigação | Regra |
|---|---|---|
| Lock adulterado apaga arquivos do projeto | validar caminhos contra a allowlist e links; exigir hash igual; plano e backup | SEC-010 |
| Lock adulterado redireciona a fonte | mesma validação de URL, fonte exibida no plano e confirmação | SEC-010, SEC-031 |
| Execução via configuração de diff | `--no-ext-diff`, `--no-textconv`, sem shell | SEC-012 |
| Token exposto pelo `doctor` | usar apenas o código de saída do `gh` | SEC-024 |

## Risks / Trade-offs

- Sem mesclagem, arquivos editados acumulam pendências em `incoming` → `diff` mostra a diferença e o usuário aplica à mão.
- `.zhinan/backup/` cresce → remoção manual, documentada.
- Um `incoming` antigo pode confundir o `diff` → cada `update` substitui as pendências dos scopes atualizados.

## Open Questions

Nenhuma.
