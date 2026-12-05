# Design

## Context

Ver proposal.md. O pacote ainda não foi publicado; não há locks de terceiros a migrar.

## Goals / Non-Goals

**Goals:** corrigir os achados com o lock compatível (somente campos opcionais) e sem dependências novas (COD-008).

**Non-Goals:** renomear diretórios que mudam somente de maiúsculas; instalar automaticamente um scope novo.

## Decisions

- **Renomeação conferida em disco.** Caminhos iguais após NFC e minúsculas são renomeação se apontam para o mesmo arquivo ou se só o antigo existe, o que cobre sistemas que distinguem maiúsculas. Se existem dois arquivos distintos, vale o fluxo normal.
- **Registro com versão de origem.** `commit` e `source` são opcionais e só aparecem quando diferem dos do scope. Alternativa descartada: gravar em todos os registros.
- **Registro do lock em uma única função de domínio** (ARQ-001), usada por `install` e `update`, para compartilhados e mudanças de dono não divergirem.
- **Mudança de scope não instala nada sozinha.** O registro fica no scope antigo, sem fragmento, e há aviso. Alternativa descartada: incluir o novo dono no `update`, que gravaria arquivos que o usuário não pediu.
- **Mudança de dono exige a mesma fonte.** Com fontes diferentes o registro permanece nos dois, para que remover um não apague o arquivo do outro.
- **SSH:** `core.sshCommand` é lido no repositório temporário, portanto só da configuração global ou do sistema, nunca do kit (SEC-010).
- **Lock é entrada não confiável** (SEC-010): fragmentos passam pelas mesmas regras do kit.

## Risks / Trade-offs

- [Diretório que muda só de maiúsculas mantém o nome antigo em disco no macOS] → o arquivo não é apagado; limitação aceita.
- [`GIT_SSH` sem modo não interativo pode pedir senha] → o tempo limite do git encerra a execução.
