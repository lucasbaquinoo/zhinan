# Proposal

## Why

A revisão de código anterior à publicação no npm encontrou falhas que apagam arquivos do usuário, perdem o gerenciamento sem aviso ou quebram a autenticação SSH. Publicar a 1.0.0 com elas é arriscado, porque uma versão publicada não pode ser reutilizada.

## What Changes

- `update` e `install` tratam renomeação apenas de maiúsculas sem apagar o arquivo.
- Arquivo declarado por mais de um scope é registrado em todos; só é apagado quando nenhum outro o usa.
- Arquivo que passa para um scope fora da execução continua registrado e é avisado.
- `install` apaga pendências de `incoming` que deixaram de valer.
- Fragmento do lock com marcadores ou caracteres de controle é recusado.
- A configuração de SSH do usuário (`GIT_SSH_COMMAND`, `core.sshCommand`, `GIT_SSH`) é respeitada.
- Correções de apresentação: retirado já ausente, `claude-md` em `update` parcial e diferença de fim de linha no `diff`.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `cli-escopos`: arquivos compartilhados, pendências, validação do lock e SSH.
- `ciclo-de-vida-scopes`: renomeação, arquivos movidos, compartilhados e retirados, e fim de linha no `diff`.
- `interface-terminal`: versões exibidas no resultado de `update` parcial.

## Impact

`src/domain`, `src/app`, `src/infra` e `src/cli`. Sem dependências novas. Os registros do lock ganham `commit` e `source` opcionais.
