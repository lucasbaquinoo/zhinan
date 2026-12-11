# ciclo-de-vida-scopes Specification

## Purpose

Mantém os scopes já instalados em um projeto: atualiza, compara, remove e diagnostica o ambiente, sem descartar edições do usuário.

## Requirements

### Requirement: Atualização com as garantias da instalação
`update` SHALL exibir o plano e as versões antes de aplicar, e MUST seguir as mesmas regras de confirmação, conflito, árvore suja, backup, restauração e validação do kit usadas na instalação.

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

### Requirement: Arquivos que mudam de scope
Um arquivo que continua no kit, mas só em scopes fora da execução, SHALL permanecer registrado no scope atual, e a CLI MUST avisar qual scope instalar ou atualizar. Quando o novo dono for aplicado, o registro SHALL passar para ele.

#### Scenario: Scope renomeado
- **WHEN** a versão nova troca o nome de um scope instalado
- **THEN** os arquivos continuam registrados e o aviso indica o scope novo

#### Scenario: Novo dono instalado
- **WHEN** o usuário instala o scope novo
- **THEN** os arquivos intactos são atualizados e o scope antigo sai do lock

#### Scenario: Dependentes do scope assumido
- **WHEN** outro scope exigia o scope antigo
- **THEN** ele passa a exigir o novo dono, que não pode ser removido sem `--cascade`

#### Scenario: Sobra sem novo dono
- **WHEN** parte dos arquivos do scope antigo não é assumida
- **THEN** eles continuam registrados e o fragmento antigo sai do bloco

### Requirement: Retirada de arquivos compartilhados
`update` MUST NOT apagar um arquivo retirado que ainda esteja registrado em um scope instalado fora da execução.

#### Scenario: Outro scope ainda registra
- **WHEN** um scope atualizado deixa de declarar o arquivo e outro, não atualizado, o registra
- **THEN** o arquivo permanece registrado somente no outro

#### Scenario: Instalado em versão anterior
- **WHEN** a versão nova deixa o arquivo só no scope atualizado e outro, não atualizado, ainda está instalado
- **THEN** os dois continuam registrando o arquivo

#### Scenario: Remoção de um dos scopes
- **WHEN** `remove` retira um scope que compartilha um arquivo
- **THEN** a pendência e o gerenciamento desse arquivo são preservados

### Requirement: Retirados já ausentes
A CLI MUST NOT informar como mantido no projeto um arquivo retirado que já não existe.

#### Scenario: Apagado antes da atualização
- **WHEN** o usuário apagou um arquivo que a versão nova retira
- **THEN** o resultado não o lista como mantido

### Requirement: Fim de linha na comparação
`diff` SHALL informar quando as versões diferem no fim de linha.

#### Scenario: Somente CRLF
- **WHEN** o arquivo difere apenas por usar CRLF
- **THEN** o resultado diz que a diferença é somente de fim de linha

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
