# Proposal

## Why

Depois de instalar, o projeto precisa receber versões novas do kit, entender o que difere e desfazer instalações, sem perder edições locais.

## What Changes

- `update [scope...]`: atualiza para a versão em `--ref`, preservando arquivos editados.
- `diff [scope]`: mostra as diferenças entre o projeto e a versão do kit.
- `remove <scope> [--cascade]`: remove somente o que a CLI instalou e não foi editado.
- `doctor`: confere `git`, `gh` e `openspec`.

Depende da change `criar-cli-de-escopos`, que deve estar implementada antes.

Fora do escopo: comando para restaurar backups, token do Jira, `fetch`, MCP e apresentação rica.

## Capabilities

### New Capabilities

- `ciclo-de-vida-scopes`: atualização, comparação, remoção de scopes instalados e diagnóstico do ambiente.

### Modified Capabilities

Nenhuma.

## Impact

- Novos comandos sobre o domínio, o lockfile e os adaptadores existentes.
- `update` e `remove` alteram e apagam arquivos no destino.
- `doctor` usa `gh` e `openspec` apenas se presentes; nenhuma dependência nova.
