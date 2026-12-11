# Spec Delta

## ADDED Requirements

### Requirement: Kit incluído no pacote da CLI
Os comandos `list`, `claude`, `install` e `update` SHALL ler o kit incluído no pacote da CLI executada, sem acessar a rede. Argumentos, variáveis de ambiente e o conteúdo do projeto MUST NOT alterar essa origem.

#### Scenario: Instalação sem rede
- **WHEN** o usuário instala um scope sem acesso à rede
- **THEN** os arquivos correspondem ao kit da versão da CLI
- **AND** a saída informa a versão do kit

#### Scenario: Consulta ao kit
- **WHEN** o usuário executa `list` ou `claude`
- **THEN** o conteúdo vem do pacote e nada é gravado

#### Scenario: Tentativa de desviar a origem
- **WHEN** há variáveis de ambiente ou um lock apontando para outra fonte
- **THEN** `install` continua usando o kit do pacote

#### Scenario: Pacote publicado completo
- **WHEN** o pacote da CLI é gerado
- **THEN** ele contém o manifesto e todos os arquivos que o manifesto declara
- **AND** não contém outros arquivos de `.claude/`

### Requirement: Falhas na leitura do kit
Quando o kit não puder ser lido ou interpretado, a CLI SHALL terminar com código diferente de zero e mensagem sem stack trace, e MUST NOT alterar o destino.

#### Scenario: Manifesto ausente ou inválido
- **WHEN** não há `kit.json`, o `schema` é desconhecido, falta `version` ou algum campo é inválido
- **THEN** a CLI termina com erro que descreve o problema

#### Scenario: Pacote incompleto
- **WHEN** um caminho declarado no manifesto não existe no pacote
- **THEN** a CLI termina com erro que informa o caminho

#### Scenario: git indisponível
- **WHEN** o `git` não está instalado e o comando precisa dele
- **THEN** a CLI termina com erro informando o pré-requisito

### Requirement: Limites do conteúdo do kit
A CLI MUST NOT executar conteúdo do kit e SHALL limitar a quantidade e o tamanho dos arquivos lidos.

#### Scenario: Limite excedido
- **WHEN** um arquivo ou a quantidade de arquivos excede o limite
- **THEN** a CLI termina com erro e não grava nada

### Requirement: Cópia do original instalado
Ao aplicar `install` ou `update`, a CLI SHALL guardar em `.zhinan/base/` o conteúdo correspondente ao hash registrado de cada arquivo. A cópia MUST ser conferida contra esse hash antes de ser usada. O bloco do `CLAUDE.md` não precisa de cópia.

#### Scenario: Instalação guarda o original
- **WHEN** uma instalação termina com sucesso
- **THEN** cada arquivo instalado tem em `.zhinan/base/` uma cópia igual ao conteúdo registrado

#### Scenario: Cópia alterada
- **WHEN** a cópia não confere com o hash do lock
- **THEN** a CLI não a usa como original

#### Scenario: Falha na aplicação
- **WHEN** a aplicação falha
- **THEN** o lock e as cópias usadas por ele permanecem válidos

#### Scenario: Link no lugar da pasta
- **WHEN** `.zhinan/base/` passa por um link simbólico
- **THEN** a CLI termina com erro e não grava nada

### Requirement: Destinos aceitos do manifesto
A CLI SHALL aceitar, do manifesto e do lock, somente destinos em `.zhinan/docs/`, `.claude/agents/`, `.claude/commands/` e `.claude/scripts/`, além do arquivo de configuração `.zhinan/jira.json` declarado no manifesto. Qualquer outro destino MUST invalidar a operação inteira.

#### Scenario: Travessia de diretório
- **WHEN** o manifesto referencia caminho absoluto ou com `..`
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Destino sensível
- **WHEN** o manifesto referencia `.claude/settings.json`, `.git/hooks/`, `CLAUDE.md`, `.zhinan/lock.json`, `.zhinan/backup/`, `.zhinan/incoming/` ou outro caminho em `.zhinan/` fora de `.zhinan/docs/` e do arquivo de configuração
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Docs no local antigo
- **WHEN** o manifesto ou o lock referencia `docs/standards`
- **THEN** a CLI termina com erro e não grava nada

## MODIFIED Requirements

### Requirement: Lockfile
Após aplicar, a CLI SHALL registrar em `.zhinan/lock.json`, no `schema` 2, cada scope, sua versão e dependências, e para cada arquivo o hash, a origem (instalado, preexistente ou mantido) e a versão do conteúdo quando diferir da do scope. Outro `schema` MUST ser recusado.

#### Scenario: Registro da instalação
- **WHEN** uma instalação termina com sucesso
- **THEN** o lock descreve os scopes e arquivos, sem fonte, referência ou commit

#### Scenario: Lock inválido
- **WHEN** o lock existente está corrompido, tem `schema` desconhecido ou referencia caminho não permitido
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Lock do formato anterior
- **WHEN** o projeto tem um lock do `schema` 1
- **THEN** a CLI termina com erro que orienta apagar `.zhinan/lock.json` e executar `install`, sem alterar o projeto

## REMOVED Requirements

### Requirement: Falhas na obtenção do kit
**Reason**: O kit não é mais obtido de um repositório remoto.
**Migration**: Substituído por "Falhas na leitura do kit".

### Requirement: Fonte tratada como entrada não confiável
**Reason**: Nenhuma URL ou fonte é acessada.
**Migration**: Os limites passam para "Limites do conteúdo do kit"; links simbólicos continuam cobertos por "Proteção contra links simbólicos".

### Requirement: Versão de origem de cada registro
**Reason**: O lock não registra mais commit nem fonte.
**Migration**: A versão por registro está em "Lockfile" e a comparação usa a "Cópia do original instalado".

### Requirement: Configuração de SSH do usuário
**Reason**: O kit não é mais obtido por SSH.
**Migration**: Nenhuma ação; a configuração do usuário deixa de ser usada.

### Requirement: Fonte e versão vinculadas à CLI
**Reason**: O conteúdo vem do próprio pacote, não do repositório oficial.
**Migration**: Substituído por "Kit incluído no pacote da CLI". A versão continua escolhida por `npx zhinan@X.Y.Z`.

### Requirement: Aviso de troca de fonte
**Reason**: O lock não registra mais a fonte.
**Migration**: Nenhuma; o plano continua mostrando a transição de versões no `update`.

### Requirement: Destinos permitidos
**Reason**: Aceitava caminhos em `docs/` registrados por instalações cujo lock não é mais lido.
**Migration**: Substituído por "Destinos aceitos do manifesto".
