## ADDED Requirements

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
