# ciclo-de-vida-scopes Specification

## Purpose

Mantém os scopes já instalados em um projeto: atualiza, compara, remove e diagnostica o ambiente, sem descartar edições do usuário.

## Requirements

### Requirement: Atualização de scopes
`update` SHALL levar os scopes indicados, ou todos os instalados, à versão em `--ref`, junto com suas dependências. `--ref` MUST ser obrigatório; a fonte SHALL vir do lock, salvo com `--source`.

#### Scenario: Atualização de versão
- **WHEN** o usuário executa `update` com uma tag mais nova
- **THEN** arquivos intactos são atualizados e o lock registra a nova versão

#### Scenario: Arquivo editado
- **WHEN** um arquivo editado mudou no kit
- **THEN** ele permanece e a versão nova é salva em `.zhinan/incoming/`

#### Scenario: Dependência nova
- **WHEN** a versão nova de um scope exige outro ainda não instalado
- **THEN** o plano inclui a dependência

#### Scenario: Scope não instalado
- **WHEN** o usuário pede atualização de um scope ausente do lock
- **THEN** a CLI termina com erro e sugere `install`

### Requirement: Atualização com as garantias da instalação
`update` SHALL exibir o plano, a fonte e as versões antes de aplicar, e MUST seguir as mesmas regras de confirmação, conflito, árvore suja, backup, restauração e validação da fonte usadas na instalação.

#### Scenario: Somente o plano
- **WHEN** o usuário usa `update --plan`
- **THEN** nada é alterado

#### Scenario: Conflito sem decisão em CI
- **WHEN** um arquivo novo do kit conflita com um estranho, sem terminal e sem política
- **THEN** a atualização falha sem escrita

### Requirement: Arquivos retirados do kit
Quando um arquivo instalado deixar de existir no kit, `update` SHALL removê-lo, com backup, se estiver intacto, e MUST mantê-lo se estiver editado ou não tiver sido instalado pela CLI.

#### Scenario: Retirado e intacto
- **WHEN** o arquivo retirado está intacto
- **THEN** ele é copiado para o backup e removido

#### Scenario: Retirado e editado
- **WHEN** o arquivo retirado foi editado
- **THEN** ele permanece, é listado e deixa de ser gerenciado

### Requirement: Comparação com o kit
`diff` SHALL mostrar, sem alterar o projeto, as diferenças entre cada arquivo e a versão em `incoming`, quando houver, ou a versão instalada. Com `--ref`, SHALL comparar com essa versão.

#### Scenario: Há versão nova pendente
- **WHEN** existe versão em `.zhinan/incoming/` para um arquivo
- **THEN** o diff compara o arquivo com ela

#### Scenario: Sem diferenças
- **WHEN** os arquivos são iguais
- **THEN** a CLI informa que não há diferenças e termina com código zero

#### Scenario: Fonte indisponível
- **WHEN** a comparação exige a fonte e ela não pode ser obtida
- **THEN** a CLI termina com erro

### Requirement: Remoção segura
`remove` SHALL apagar somente arquivos instalados pela CLI cujo hash ainda é o registrado, com backup, após exibir o plano e obter confirmação ou `--yes`. Os demais MUST permanecer e ser listados.

#### Scenario: Remoção com arquivo editado
- **WHEN** o scope tem um arquivo editado
- **THEN** ele permanece e os intactos são removidos

#### Scenario: Arquivo preexistente ou mantido
- **WHEN** o arquivo já era do projeto
- **THEN** ele não é removido

#### Scenario: Remoção do claude-md
- **WHEN** o usuário remove `claude-md` com o bloco intacto
- **THEN** somente o bloco e os marcadores saem do `CLAUDE.md`

#### Scenario: Bloco recomposto
- **WHEN** um scope com fragmento é removido e `claude-md` continua instalado
- **THEN** o bloco intacto deixa de conter aquele fragmento

### Requirement: Remoção com dependentes
`remove` MUST recusar a remoção de um scope exigido por outro instalado, salvo com `--cascade`, que remove também os dependentes diretos e transitivos.

#### Scenario: Scope exigido
- **WHEN** o usuário executa `remove docs` com `agents` instalado
- **THEN** a CLI lista os dependentes, sugere `--cascade` e não altera nada

#### Scenario: Cascata
- **WHEN** o usuário executa `remove docs --cascade`
- **THEN** o plano inclui `docs` e todos os dependentes

### Requirement: Diagnóstico do ambiente
`doctor` SHALL informar a presença e a versão de `git` e `openspec` e a presença e autenticação do `gh`, sem exibir tokens. O código MUST ser diferente de zero somente se faltar o `git`.

#### Scenario: Ferramenta opcional ausente
- **WHEN** o `gh` não está instalado
- **THEN** a CLI mostra um aviso e termina com código zero

#### Scenario: git ausente
- **WHEN** o `git` não está instalado
- **THEN** a CLI aponta a falta e termina com erro
