# Spec Delta

## ADDED Requirements

### Requirement: Atualização para a versão da CLI
`update` SHALL levar os scopes indicados, ou todos os instalados, à versão do kit incluído na CLI executada, junto com suas dependências.

#### Scenario: Atualização de versão
- **WHEN** o usuário executa `update` com uma CLI mais nova
- **THEN** arquivos intactos são atualizados e o lock registra a nova versão

#### Scenario: Retorno a uma versão anterior
- **WHEN** o usuário executa `update` com uma CLI anterior à versão instalada, capaz de ler o lock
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

### Requirement: Comparação com o original instalado
`diff` SHALL mostrar, sem alterar o projeto e sem acessar a rede, as diferenças entre cada arquivo e a versão em `incoming`, quando houver, ou a cópia do original instalado em `.zhinan/base/`.

#### Scenario: Há versão nova pendente
- **WHEN** existe versão em `.zhinan/incoming/` para um arquivo
- **THEN** o diff compara o arquivo com ela

#### Scenario: CLI mais nova que a instalação
- **WHEN** o arquivo foi editado e a CLI executada é mais nova que a versão instalada
- **THEN** o diff compara com a cópia do original instalado

#### Scenario: Sem diferenças
- **WHEN** os arquivos são iguais
- **THEN** a CLI informa que não há diferenças e termina com código zero

#### Scenario: Original indisponível
- **WHEN** a cópia não existe ou não confere com o hash registrado
- **THEN** a CLI termina com erro que informa o arquivo e a versão instalada

### Requirement: Limpeza das cópias originais
Depois de aplicar `install`, `update` ou `remove`, a CLI SHALL apagar de `.zhinan/base/` as cópias que o lock não usa mais e MUST manter as que outro registro ainda usa.

#### Scenario: Remoção de um scope
- **WHEN** `remove` retira um scope
- **THEN** as cópias usadas somente por ele são apagadas

#### Scenario: Conteúdo compartilhado
- **WHEN** outro scope ainda registra o mesmo conteúdo
- **THEN** a cópia permanece

### Requirement: Renomeação somente de maiúsculas
Quando o kit renomear um arquivo mudando somente maiúsculas, `update` e `install` MUST NOT apagá-lo. O arquivo SHALL ficar com o nome novo se foi instalado pela CLI, preservando edições.

#### Scenario: Arquivo intacto
- **WHEN** `Foo.md` passa a ser `foo.md` no kit
- **THEN** o projeto fica com `foo.md` na versão nova e o lock registra somente `foo.md`

#### Scenario: Arquivo editado
- **WHEN** o arquivo renomeado foi editado
- **THEN** o conteúdo do usuário permanece sob o nome novo

#### Scenario: Nome novo ocupado depois do plano
- **WHEN** outro arquivo aparece com o nome novo antes da aplicação
- **THEN** a aplicação falha sem substituí-lo

#### Scenario: Falha na aplicação
- **WHEN** a aplicação falha depois da renomeação
- **THEN** o nome e o conteúdo anteriores são restaurados

## MODIFIED Requirements

### Requirement: Atualização com as garantias da instalação
`update` SHALL exibir o plano e as versões antes de aplicar, e MUST seguir as mesmas regras de confirmação, conflito, árvore suja, backup, restauração e validação do kit usadas na instalação.

#### Scenario: Somente o plano
- **WHEN** o usuário usa `update --plan`
- **THEN** nada é alterado

#### Scenario: Conflito sem decisão em CI
- **WHEN** um arquivo novo do kit conflita com um estranho, sem terminal e sem política
- **THEN** a atualização falha sem escrita

## REMOVED Requirements

### Requirement: Atualização de scopes
**Reason**: O texto vinculava a atualização ao repositório oficial e à fonte registrada no lock.
**Migration**: Substituído por "Atualização para a versão da CLI".

### Requirement: Comparação com o kit
**Reason**: A comparação não busca mais a versão instalada em uma fonte remota.
**Migration**: Substituído por "Comparação com o original instalado".

### Requirement: Renomeação apenas de maiúsculas
**Reason**: Um cenário dependia de fontes diferentes registradas no lock.
**Migration**: Substituído por "Renomeação somente de maiúsculas".

### Requirement: Migração dos docs para .zhinan/docs
**Reason**: Só se aplicava a instalações cujo lock não é mais lido.
**Migration**: Apagar `.zhinan/lock.json`, executar `install` e remover `docs/standards/` manualmente.
