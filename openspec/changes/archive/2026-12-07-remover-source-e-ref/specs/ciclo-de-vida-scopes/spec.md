# Spec Delta

## MODIFIED Requirements

### Requirement: Atualização de scopes
`update` SHALL levar os scopes indicados, ou todos os instalados, à versão da CLI executada, obtida do repositório oficial, junto com suas dependências. A fonte registrada no lock MUST NOT determinar de onde vem a atualização.

#### Scenario: Atualização de versão
- **WHEN** o usuário executa `update` com uma CLI mais nova
- **THEN** arquivos intactos são atualizados e o lock registra a nova versão

#### Scenario: Retorno a uma versão anterior
- **WHEN** o usuário executa `update` com uma CLI anterior à versão instalada
- **THEN** o plano mostra a transição e, confirmada, os scopes voltam àquela versão

#### Scenario: Arquivo editado
- **WHEN** um arquivo editado mudou no kit
- **THEN** ele permanece e a versão nova é salva em `.zhinan/incoming/`

#### Scenario: Dependência nova
- **WHEN** a versão nova de um scope exige outro ainda não instalado
- **THEN** o plano inclui a dependência

#### Scenario: Scope não instalado
- **WHEN** o usuário pede atualização de um scope ausente do lock
- **THEN** a CLI termina com erro e sugere `install`

#### Scenario: Scopes de fontes diferentes
- **WHEN** os scopes instalados registram fontes diferentes entre si
- **THEN** `update` traz todos do repositório oficial

### Requirement: Comparação com o kit
`diff` SHALL mostrar, sem alterar o projeto, as diferenças entre cada arquivo e a versão em `incoming`, quando houver, ou a versão instalada, obtida da fonte e do commit registrados no lock.

#### Scenario: Há versão nova pendente
- **WHEN** existe versão em `.zhinan/incoming/` para um arquivo
- **THEN** o diff compara o arquivo com ela

#### Scenario: Sem diferenças
- **WHEN** os arquivos são iguais
- **THEN** a CLI informa que não há diferenças e termina com código zero

#### Scenario: Fonte indisponível
- **WHEN** a comparação exige a fonte e ela não pode ser obtida
- **THEN** a CLI termina com erro
