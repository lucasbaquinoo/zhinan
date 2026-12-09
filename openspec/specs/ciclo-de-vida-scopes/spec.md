# ciclo-de-vida-scopes Specification

## Purpose

Mantém os scopes já instalados em um projeto: atualiza, compara, remove e diagnostica o ambiente, sem descartar edições do usuário.

## Requirements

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

### Requirement: Renomeação apenas de maiúsculas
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

#### Scenario: Outra fonte
- **WHEN** a versão com o nome novo vem de outra fonte no `update`
- **THEN** a renomeação vale da mesma forma

#### Scenario: Falha na aplicação
- **WHEN** a aplicação falha depois da renomeação
- **THEN** o nome e o conteúdo anteriores são restaurados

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
