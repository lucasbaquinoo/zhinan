# Spec Delta

## ADDED Requirements

### Requirement: Destino distinto da origem
O manifesto SHALL poder declarar, para um caminho do kit, um destino diferente no projeto. A CLI MUST validar o destino contra os destinos permitidos e MUST NOT aceitar destino fora deles, com a origem sendo sempre um caminho dentro do kit.

#### Scenario: Docs instalados em .zhinan/docs
- **WHEN** o scope `docs` declara origem `docs/standards` e destino `.zhinan/docs/standards`
- **THEN** os arquivos são gravados em `.zhinan/docs/standards/` no projeto
- **AND** o lock registra o caminho de destino

#### Scenario: Destino fora da lista
- **WHEN** o manifesto declara um destino não permitido, absoluto ou com `..`
- **THEN** a CLI termina com erro e não grava nada

### Requirement: Arquivo de configuração do usuário
O manifesto SHALL poder declarar um arquivo de configuração do usuário com um modelo do kit. A CLI MUST criá-lo somente se não existir e MUST NOT registrá-lo como gerenciado, atualizá-lo, compará-lo, substituí-lo nem removê-lo depois de criado.

#### Scenario: Arquivo ausente
- **WHEN** o destino do arquivo de configuração não existe
- **THEN** a CLI o cria com o conteúdo do modelo e o plano o lista como novo e não gerenciado

#### Scenario: Arquivo existente
- **WHEN** o destino já existe, com qualquer conteúdo
- **THEN** a CLI o mantém byte a byte, mesmo com `--on-conflict=backup`, e o plano indica que foi preservado

#### Scenario: Modelo com segredo
- **WHEN** o modelo do kit contém algo que não seja valor fictício óbvio
- **THEN** a CLI termina com erro e não grava nada

### Requirement: .zhinan/ ignorada pelo git do projeto
Ao aplicar `install` ou `update`, a CLI SHALL garantir que o `.gitignore` da raiz do projeto contenha a linha `.zhinan/`, acrescentando-a ao final se o arquivo existir e criando o arquivo somente com ela se não existir, preservando o restante byte a byte e sem duplicar a linha.

#### Scenario: .gitignore existente sem a linha
- **WHEN** o projeto tem `.gitignore` sem `.zhinan/`
- **THEN** a linha é acrescentada ao final e o conteúdo anterior permanece igual

#### Scenario: .gitignore inexistente
- **WHEN** o projeto não tem `.gitignore`
- **THEN** o arquivo é criado contendo somente `.zhinan/`

#### Scenario: Linha já presente
- **WHEN** o `.gitignore` já ignora `.zhinan/`, com ou sem barra inicial
- **THEN** o arquivo não é alterado

#### Scenario: Instalação repetida
- **WHEN** `install` é executado duas vezes
- **THEN** o `.gitignore` tem a linha uma única vez

#### Scenario: Plano e falha na aplicação
- **WHEN** o plano é exibido, ou a aplicação falha
- **THEN** o plano lista a alteração do `.gitignore` e, em caso de falha, o arquivo volta ao estado anterior ou é removido se foi criado pela CLI

#### Scenario: Somente o plano
- **WHEN** o usuário usa `--plan`
- **THEN** o `.gitignore` não é criado nem alterado

### Requirement: Padrões locais ausentes
Os agentes do kit que dependem dos padrões de engenharia SHALL verificar se `.zhinan/docs/` existe antes de trabalhar e, se não existir, MUST parar e orientar o usuário a executar `zhinan install docs`.

#### Scenario: Clone sem instalação
- **WHEN** um agente roda em um clone em que `.zhinan/docs/` não existe
- **THEN** o agente informa a falta, indica `zhinan install docs` e não prossegue

#### Scenario: Padrões instalados
- **WHEN** `.zhinan/docs/standards/README.md` existe
- **THEN** o agente segue o fluxo e cita as regras desse caminho

## MODIFIED Requirements

### Requirement: Aplicação reversível
Todo arquivo existente que for substituído MUST ter cópia em `.zhinan/backup/<data>/`. Se a aplicação falhar, a CLI SHALL restaurar o estado anterior e não atualizar o lock. A pasta `.zhinan/` inteira, incluindo `backup/`, `incoming/` e `lock.json`, SHALL ser ignorada pelo git do projeto.

#### Scenario: Falha no meio
- **WHEN** uma escrita falha após outras já feitas
- **THEN** arquivos criados são removidos, substituídos são restaurados e o lock permanece como antes

#### Scenario: Estado local fora do git
- **WHEN** uma instalação termina com sucesso
- **THEN** `git status` não lista nenhum arquivo dentro de `.zhinan/`

### Requirement: Destinos permitidos
A CLI SHALL aceitar do manifesto somente destinos em `.zhinan/docs/`, `.claude/agents/`, `.claude/commands/` e `.claude/scripts/`, além do arquivo de configuração `.zhinan/jira.json`. Qualquer outro destino MUST invalidar a operação inteira. Caminhos em `docs/` registrados no lock por versões anteriores SHALL ser aceitos somente para retirada.

#### Scenario: Travessia de diretório
- **WHEN** o manifesto referencia caminho absoluto ou com `..`
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Destino sensível
- **WHEN** o manifesto referencia `.claude/settings.json`, `.git/hooks/`, `CLAUDE.md`, `.zhinan/lock.json`, `.zhinan/backup/`, `.zhinan/incoming/` ou outro caminho em `.zhinan/` fora de `.zhinan/docs/` e do arquivo de configuração
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Docs no local antigo
- **WHEN** o manifesto declara `docs/standards` como destino
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Lock de versão anterior
- **WHEN** o lock registra arquivos em `docs/standards/` de uma instalação anterior
- **THEN** a CLI aceita o lock e usa esses caminhos somente para retirar ou manter os arquivos antigos
