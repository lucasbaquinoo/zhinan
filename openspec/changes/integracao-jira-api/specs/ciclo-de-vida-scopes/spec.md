# Spec Delta

## ADDED Requirements

### Requirement: Configuração do usuário fora de update e remove
`update`, `remove` e `diff` MUST NOT alterar, substituir, apagar nem comparar o arquivo de configuração do usuário de um scope, e MUST NOT incluí-lo em backup, `incoming` ou na lista de arquivos editados.

#### Scenario: Atualização do scope jira
- **WHEN** o usuário executa `update jira` com `.zhinan/jira.json` já preenchido
- **THEN** o script é atualizado conforme as regras de arquivos gerenciados e o config permanece byte a byte igual

#### Scenario: Remoção do scope jira
- **WHEN** o usuário executa `remove jira`
- **THEN** o script intacto é removido com backup e `.zhinan/jira.json` permanece

#### Scenario: Config apagado pelo usuário
- **WHEN** o usuário apagou `.zhinan/jira.json` e executa `install jira` ou `update jira`
- **THEN** o arquivo é recriado a partir do modelo, como novo

#### Scenario: Status e diff
- **WHEN** o usuário edita `.zhinan/jira.json`
- **THEN** `status` não mostra o scope `jira` como editado e `diff` não lista o arquivo

### Requirement: Migração dos docs para .zhinan/docs
`update` de uma instalação anterior, com os docs em `docs/standards`, SHALL instalar os docs em `.zhinan/docs/standards`, retirar do local antigo os arquivos intactos, com backup, e manter os editados, listando-os. O fragmento do `CLAUDE.md` MUST passar a apontar para o novo local quando `claude-md` estiver instalado.

#### Scenario: Docs antigos intactos
- **WHEN** os arquivos em `docs/standards` não foram editados
- **THEN** eles são copiados para o backup e removidos, e os novos aparecem em `.zhinan/docs/standards`

#### Scenario: Docs antigos editados
- **WHEN** o usuário editou um arquivo em `docs/standards`
- **THEN** ele permanece no local antigo, é listado como não mais gerenciado e a versão nova é instalada em `.zhinan/docs/standards`

#### Scenario: Bloco do CLAUDE.md intacto
- **WHEN** o bloco do `CLAUDE.md` não foi editado e `claude-md` está instalado
- **THEN** o bloco é recomposto com a referência a `.zhinan/docs/standards/README.md`

#### Scenario: Bloco do CLAUDE.md editado
- **WHEN** o usuário editou o bloco
- **THEN** o bloco é preservado e a nova composição é salva em `.zhinan/incoming/`

#### Scenario: Pasta antiga vazia
- **WHEN** todos os arquivos de `docs/standards` foram retirados
- **THEN** a CLI remove as pastas vazias que ela criou e não toca em outros arquivos de `docs/`

#### Scenario: Migração em CI
- **WHEN** não há terminal e o usuário usa `update --yes`
- **THEN** a migração segue as mesmas regras sem fazer perguntas
