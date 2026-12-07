# Spec Delta

## ADDED Requirements

### Requirement: Fonte e versão vinculadas à CLI
Os comandos `list`, `claude`, `install` e `update` SHALL obter o kit do repositório oficial declarado no pacote da CLI, na tag `v<versão da CLI>`, sem parâmetros. Argumentos, variáveis de ambiente lidas pela CLI e o conteúdo do projeto MUST NOT alterar essa origem. A configuração de transporte do git do usuário (proxy, certificados, SSH, `url.<base>.insteadOf`) continua valendo e não é controlada pela CLI. O lock SHALL registrar a tag e o commit resolvidos.

#### Scenario: Instalação sem parâmetros de origem
- **WHEN** o usuário instala um scope informando somente o nome
- **THEN** os arquivos correspondem à tag da versão da CLI no repositório oficial
- **AND** a saída informa a fonte, a versão do kit e o commit resolvido
- **AND** o lock registra a fonte, a tag e o commit

#### Scenario: Consulta sem parâmetros de origem
- **WHEN** o usuário executa `list` ou `claude`
- **THEN** o conteúdo vem da mesma origem e nada é gravado

#### Scenario: Tag da versão ausente
- **WHEN** o repositório oficial não tem a tag da versão da CLI
- **THEN** a CLI termina com erro que informa a tag e a fonte e não grava nada

#### Scenario: Branch com o nome da tag
- **WHEN** existe somente uma branch com o nome da tag esperada
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Tentativa de desviar a origem
- **WHEN** há variáveis de ambiente ou um lock apontando para outra fonte
- **THEN** `install` continua obtendo o kit do repositório oficial

### Requirement: Opções de fonte e versão recusadas
A CLI MUST recusar `--source` e `--ref` em qualquer comando, com erro de uso que explica que a versão é escolhida por `npx zhinan@X.Y.Z`. A mensagem MUST NOT repetir o valor informado.

#### Scenario: Opção antiga
- **WHEN** o usuário passa `--source` ou `--ref`, com o valor separado ou unido por `=`
- **THEN** a CLI termina com erro que indica a nova forma, sem executar o `git` nem gravar

#### Scenario: Credencial no valor recusado
- **WHEN** o valor recusado é uma URL com senha
- **THEN** a saída não contém a credencial

### Requirement: Aviso de troca de fonte
Quando `install` ou `update` afetar um scope registrado no lock com fonte diferente da oficial, a CLI SHALL avisar, junto do plano, que ele passará a vir do repositório oficial.

#### Scenario: Projeto instalado de outra fonte
- **WHEN** o usuário atualiza um scope cuja fonte no lock é outra
- **THEN** o aviso aparece antes da confirmação, sem credenciais
- **AND** após aplicar, o lock registra a fonte oficial para o scope

#### Scenario: Fonte já oficial
- **WHEN** todos os scopes afetados vieram da fonte oficial
- **THEN** nenhum aviso de troca é exibido

## MODIFIED Requirements

### Requirement: Listagem de scopes
O comando `list` SHALL exibir os scopes do manifesto, com descrição e dependências, sem gravar nada.

#### Scenario: Listar scopes
- **WHEN** o usuário executa `list`
- **THEN** cada scope aparece com sua descrição e dependências

### Requirement: Fonte tratada como entrada não confiável
A CLI SHALL acessar somente URLs HTTPS ou SSH e caminhos locais, inclusive quando a fonte vem do lock, MUST NOT executar conteúdo obtido, SHALL limitar quantidade e tamanho dos arquivos e MUST NOT exibir credenciais.

#### Scenario: Protocolo ou argumento malicioso
- **WHEN** a fonte registrada no lock começa com `-` ou usa um protocolo não permitido
- **THEN** a CLI rejeita o valor sem executar o `git`

#### Scenario: Limite excedido
- **WHEN** um arquivo ou a quantidade de arquivos excede o limite
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Credencial na URL
- **WHEN** a URL contém senha e a operação falha
- **THEN** a mensagem não contém a credencial

## REMOVED Requirements

### Requirement: Fonte e versão explícitas
**Reason**: A origem passa a ser determinada pela versão da CLI executada.
**Migration**: Trocar `zhinan <comando> --source <repo> --ref vX.Y.Z` por `npx zhinan@X.Y.Z <comando>`. Fork, kit privado, clone local e commit específico deixam de ser suportados.
