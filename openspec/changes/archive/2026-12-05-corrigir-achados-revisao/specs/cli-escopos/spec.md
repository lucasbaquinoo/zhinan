## ADDED Requirements

### Requirement: Versão de origem de cada registro
Quando o hash de um registro vier de uma versão diferente da do scope, o lock SHALL guardar o commit e a fonte de origem, e `diff` MUST comparar com essa versão.

#### Scenario: Compartilhado atualizado por outro scope
- **WHEN** `diff` examina um scope cujo arquivo compartilhado foi atualizado por outro
- **THEN** a comparação usa a versão da qual veio o hash registrado

### Requirement: Arquivos declarados por vários scopes
Um arquivo declarado por mais de um scope instalado SHALL ser gravado uma vez e registrado no lock em todos eles, com o mesmo hash.

#### Scenario: Instalação conjunta
- **WHEN** dois scopes que declaram o mesmo arquivo são instalados
- **THEN** o lock registra o arquivo nos dois

#### Scenario: Atualização por um deles
- **WHEN** `install` atualiza um arquivo registrado também em outro scope que o declara
- **THEN** o outro scope não aparece como editado

### Requirement: Pendências substituídas na instalação
`install` SHALL apagar de `.zhinan/incoming/` as pendências dos arquivos planejados que deixaram de valer.

#### Scenario: Instalação repetida substitui o arquivo
- **WHEN** um arquivo com pendência é substituído pela versão nova
- **THEN** a pendência antiga é apagada

### Requirement: Fragmento do lock não confiável
A CLI MUST recusar um lock cujo fragmento contenha marcadores do zhinan ou caracteres de controle, sem alterar o projeto.

#### Scenario: Marcador no fragmento
- **WHEN** um fragmento do lock contém um marcador do zhinan
- **THEN** o comando falha e o `CLAUDE.md` permanece igual

### Requirement: Configuração de SSH do usuário
Ao obter o kit por SSH, a CLI SHALL usar o comando configurado pelo usuário, na precedência `GIT_SSH_COMMAND`, `core.sshCommand` e `GIT_SSH`, e MUST pedir modo não interativo a comandos OpenSSH que não venham de `GIT_SSH`.

#### Scenario: core.sshCommand
- **WHEN** o usuário configurou `core.sshCommand`
- **THEN** a CLI executa esse comando com o modo não interativo

#### Scenario: Programa que não é OpenSSH
- **WHEN** o comando configurado é o PuTTY, ou a variante declarada não é `ssh`
- **THEN** a CLI executa o comando sem acrescentar opções

#### Scenario: GIT_SSH
- **WHEN** somente `GIT_SSH` está definido
- **THEN** a CLI executa esse programa sem acrescentar opções
