# integracao-jira Specification

## Purpose

Permite que os agentes do fluxo de tickets leiam e atualizem o Jira pela REST API quando o MCP não está habilitado, usando credenciais guardadas localmente fora do git, em Jira Cloud ou Server/Data Center.

## Requirements

### Requirement: MCP tem prioridade
Os agentes que acessam o Jira SHALL usar o MCP `atlassian` quando ele estiver habilitado e MUST recorrer ao script de acesso por API somente quando não estiver.

#### Scenario: MCP habilitado
- **WHEN** o MCP `atlassian` está disponível na sessão
- **THEN** o agente o usa e não executa o script nem lê o config do Jira

#### Scenario: MCP indisponível
- **WHEN** o MCP `atlassian` não está habilitado
- **THEN** o agente acessa o Jira pelo script

### Requirement: Operações pela REST API
O script `.claude/scripts/zn-jira.mjs` SHALL oferecer as operações `get` (ticket com título, descrição, critérios, comentários, links e subtarefas), `comment`, `transitions` (listar) e `transition` (mover), e imprimir o resultado em JSON no stdout.

#### Scenario: Ler um ticket
- **WHEN** o agente executa `get PROJ-123` com config válido
- **THEN** o stdout contém um JSON com os dados do ticket

#### Scenario: Comentar
- **WHEN** o agente executa `comment PROJ-123` com o texto informado
- **THEN** o comentário é criado no ticket e o stdout confirma o resultado

#### Scenario: Mover o ticket
- **WHEN** o agente executa `transition PROJ-123` com o nome de uma transição disponível
- **THEN** o ticket muda de status

#### Scenario: Transição inexistente
- **WHEN** o nome informado não está entre as transições do ticket
- **THEN** o script termina com erro, lista as transições disponíveis e não altera o ticket

#### Scenario: Ticket inexistente ou sem permissão
- **WHEN** o Jira responde que o ticket não existe ou o acesso é negado
- **THEN** o script termina com código diferente de zero e mensagem que indica o motivo sem repetir o corpo da resposta

### Requirement: Configuração em .zhinan/jira.json
O script SHALL ler `.zhinan/jira.json`, na raiz do projeto, com a URL base do Jira, o modo de autenticação (`basic` ou `bearer`), o e-mail (somente em `basic`), o token e a chave do projeto.

#### Scenario: Config completo
- **WHEN** o arquivo traz URL HTTPS, modo `basic`, e-mail e token
- **THEN** o script o aceita e executa a operação

#### Scenario: Config ausente
- **WHEN** `.zhinan/jira.json` não existe e `JIRA_API_TOKEN` não está definido
- **THEN** o script termina com erro que indica o caminho esperado e `zhinan install jira`

#### Scenario: Campo obrigatório ausente ou inválido
- **WHEN** falta um campo obrigatório para o modo escolhido ou o modo é desconhecido
- **THEN** o script termina com erro que nomeia o campo, sem exibir o token

#### Scenario: Modelo não preenchido
- **WHEN** o arquivo ainda contém os valores fictícios do modelo
- **THEN** o script recusa executar e diz o que preencher

### Requirement: Precedência do token
O token SHALL vir de `JIRA_API_TOKEN` quando definido e não vazio, e do campo `token` do config caso contrário.

#### Scenario: Variável de ambiente definida
- **WHEN** `JIRA_API_TOKEN` está definido e o config também tem um token
- **THEN** o script usa o da variável

#### Scenario: Somente o config
- **WHEN** a variável não está definida
- **THEN** o script usa o token do config

#### Scenario: Config sem token e variável ausente
- **WHEN** nenhuma das duas fontes tem token
- **THEN** o script termina com erro que cita as duas fontes

### Requirement: Autenticação Cloud e Server/Data Center
O script SHALL autenticar com `Authorization: Basic` formado por `e-mail:token` no modo `basic` (Jira Cloud) e com `Authorization: Bearer` e o token no modo `bearer` (Server/Data Center).

#### Scenario: Jira Cloud
- **WHEN** o modo é `basic`
- **THEN** a requisição usa Basic com e-mail e token

#### Scenario: Server ou Data Center
- **WHEN** o modo é `bearer`
- **THEN** a requisição usa Bearer com o token e não exige e-mail

### Requirement: Transporte seguro
O script MUST aceitar somente URL base HTTPS, SHALL enviar a credencial apenas ao host configurado e MUST NOT seguir redirecionamento para outro host.

#### Scenario: URL sem HTTPS
- **WHEN** a URL base usa `http://` ou outro protocolo
- **THEN** o script termina com erro antes de qualquer requisição

#### Scenario: Redirecionamento para outro host
- **WHEN** o Jira responde com redirecionamento para um host diferente do configurado
- **THEN** o script não reenvia a credencial e termina com erro

#### Scenario: Tempo limite
- **WHEN** o Jira não responde dentro do tempo limite
- **THEN** o script termina com erro, sem ficar aguardando indefinidamente

### Requirement: Token fora das saídas
O script MUST NOT imprimir o token nem o cabeçalho de autenticação em stdout, stderr ou mensagens de erro, e SHALL receber textos e identificadores sem expô-los na linha de comando do sistema.

#### Scenario: Erro de autenticação
- **WHEN** o Jira responde 401 ou 403
- **THEN** a mensagem orienta a verificar modo, e-mail e token sem exibir nenhum deles

#### Scenario: Falha com detalhes da resposta
- **WHEN** a resposta do Jira traz um corpo de erro
- **THEN** a saída traz somente o código HTTP e uma descrição genérica

### Requirement: Escrita no Jira depende de aprovação
Os agentes MUST NOT executar `comment` nem `transition` sem aprovação do usuário nesta sessão, pelo MCP ou pelo script.

#### Scenario: Comentário sem aprovação
- **WHEN** `zn-release` precisa comentar o PR no ticket e o usuário não autorizou
- **THEN** o agente prepara o texto, não executa `comment` e devolve ao orquestrador

#### Scenario: Leitura
- **WHEN** `zn-analista` executa `get`
- **THEN** a leitura não exige aprovação

### Requirement: Bash do analista restrito à leitura
Em pasta confiável, o `zn-analista` MUST conseguir executar com Bash somente `get` e `transitions` do script, e qualquer outro comando SHALL ser bloqueado antes de rodar.

#### Scenario: Leitura do ticket
- **WHEN** o `zn-analista` executa `node .claude/scripts/zn-jira.mjs get PROJ-123`
- **THEN** o comando é liberado

#### Scenario: Outro comando
- **WHEN** o `zn-analista` tenta outro comando, uma escrita no Jira ou acrescenta algo a uma leitura
- **THEN** o comando é bloqueado e não é executado

### Requirement: Instalação do scope jira
O scope `jira` SHALL instalar o script em `.claude/scripts/zn-jira.mjs` e criar `.zhinan/jira.json` a partir do modelo somente se o arquivo não existir, com leitura e escrita restritas ao dono do arquivo, e valores fictícios óbvios.

#### Scenario: Primeira instalação
- **WHEN** o usuário instala `jira` e `.zhinan/jira.json` não existe
- **THEN** o arquivo é criado com o modelo, sem segredo real, e a saída diz o que preencher

#### Scenario: Config já preenchido
- **WHEN** o usuário reinstala ou atualiza `jira` e o arquivo já existe
- **THEN** o conteúdo do arquivo permanece byte a byte igual

#### Scenario: Instalação em Windows
- **WHEN** o sistema não suporta permissões de arquivo no estilo POSIX
- **THEN** o arquivo é criado mesmo assim e a saída avisa que a restrição de acesso não foi aplicada
