# Proposal

## Why

Instalar o kit exige digitar `--source <repo> --ref <tag>`, embora o caso de uso seja sempre o repositório oficial na versão que corresponde à CLI. A versão já é escolhida no npm (`npx zhinan@latest` ou `npx zhinan@X.Y.Z`), então as duas opções são redundantes.

## What Changes

- **BREAKING**: `--source` e `--ref` são removidas de todos os comandos. Usá-las gera um erro que explica a nova forma.
- A fonte passa a ser o repositório oficial declarado no pacote, e a versão, a tag `v<versão da CLI>`.
- `list`, `claude`, `install` e `update` funcionam sem parâmetros de fonte ou versão.
- `update` leva os scopes à versão da CLI executada. Para atualizar ou voltar, escolhe-se a versão do pacote.
- **BREAKING**: `diff` deixa de comparar com uma versão arbitrária; compara com a versão instalada ou com a pendência em `.zhinan/incoming/`. Para ver o efeito de outra versão, usa-se `update --plan` com ela.
- **BREAKING**: deixa de ser possível instalar de fork, kit privado, clone local ou commit específico.
- Projetos instalados de outra fonte passam para a oficial no próximo `install` ou `update`, com aviso.
- A versão do pacote e do kit passa a `2.0.0`.

Fora do escopo: `--ref latest`, `--ref zhinan@X.Y.Z`, consulta ao registry do npm, embutir o kit no pacote, aviso de downgrade e mudança no formato do lock.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `cli-escopos`: a fonte e a versão deixam de ser informadas pelo usuário e passam a ser vinculadas à CLI; as opções antigas são recusadas; a troca de fonte registrada no lock é avisada.
- `ciclo-de-vida-scopes`: `update` usa a origem da CLI em vez de `--ref` e do lock; `diff` perde a comparação com outra versão.

## Impact

- Código: `src/cli/main.js`, `src/app/` (`install`, `update`, `diff`, `kit`) e um novo ponto que deriva a origem do `package.json`.
- Testes: os que passam `--source`/`--ref` passam a injetar a origem por código.
- Documentação: `README.md`, texto de uso e um ADR-002 que revisa o ADR-001.
- Publicação: cada versão no npm passa a depender da tag `vX.Y.Z` correspondente no repositório oficial. Mudar o conteúdo do kit exige publicar nova versão.
- Dependências: nenhuma nova.
