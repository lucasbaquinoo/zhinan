# Spec Delta

## Purpose

Permite que o fluxo de tickets abra Pull Requests no GitHub e Merge Requests no GitLab, inclusive em instâncias próprias, pelo MCP ou pela REST API, com credenciais guardadas localmente fora do git.

## ADDED Requirements

### Requirement: MCP tem prioridade
O agente que abre o PR ou MR SHALL usar o MCP do provedor do remote `origin` quando ele estiver habilitado e MUST recorrer ao script somente quando não estiver. O `gh` e o `glab` MUST NOT ser usados.

#### Scenario: MCP do provedor habilitado
- **WHEN** o repositório está no GitHub e o MCP `github` está disponível
- **THEN** o agente o usa e não executa o script nem lê o config

#### Scenario: MCP de outro provedor
- **WHEN** o repositório está no GitLab e só o MCP `github` está disponível
- **THEN** o agente usa o script

#### Scenario: MCP indisponível
- **WHEN** não há MCP do provedor, ou ele não conectou
- **THEN** o agente usa o script

#### Scenario: Falha na criação pelo MCP
- **WHEN** a chamada de criação pelo MCP falha
- **THEN** o agente reporta o erro e não tenta criar por outro caminho

### Requirement: Operações pela REST API
O script `.claude/scripts/zn-git.mjs` SHALL oferecer `find` (PR ou MR aberto de uma branch para a base) e `create` (com opção de rascunho), com o título na primeira linha do stdin e a descrição no restante, e imprimir o resultado em JSON.

#### Scenario: Criar no GitHub
- **WHEN** o provedor é `github` e não há PR aberto da branch
- **THEN** o script cria o Pull Request e informa URL e número

#### Scenario: Criar no GitLab
- **WHEN** o provedor é `gitlab` e não há MR aberto da branch
- **THEN** o script cria o Merge Request e informa URL e número

#### Scenario: Rascunho
- **WHEN** `create` recebe a opção de rascunho
- **THEN** o PR ou MR é criado como rascunho

#### Scenario: Entrada inválida
- **WHEN** falta o título, a branch ou a base, ou o nome de uma branch é inválido
- **THEN** o script termina com erro antes de qualquer requisição

### Requirement: Criação sem duplicar
`create` SHALL verificar se já existe PR ou MR aberto da branch para a base e, existindo, MUST devolvê-lo sem criar outro.

#### Scenario: Já existe
- **WHEN** há um PR aberto da mesma branch para a mesma base
- **THEN** o script o informa, indica que nada foi criado e termina com sucesso

### Requirement: Configuração em .zhinan/git.json
O script SHALL ler `.zhinan/git.json`, na raiz do projeto, com o provedor (`github` ou `gitlab`), a URL da instância, o token e, opcionalmente, o repositório.

#### Scenario: Config ausente
- **WHEN** o arquivo não existe
- **THEN** o script termina com erro que indica o caminho e `zhinan install git`

#### Scenario: Campo ausente ou inválido
- **WHEN** falta um campo obrigatório ou o provedor é desconhecido
- **THEN** o script termina com erro que nomeia o campo, sem exibir o token

#### Scenario: Modelo não preenchido
- **WHEN** o arquivo ainda contém os valores fictícios do modelo
- **THEN** o script recusa executar e diz o que preencher

### Requirement: Instâncias públicas e próprias
O script SHALL derivar o endereço da API a partir da URL da instância, para github.com, GitHub Enterprise Server e GitLab público ou próprio, inclusive instalado em um subcaminho.

#### Scenario: github.com
- **WHEN** a URL é `https://github.com`
- **THEN** as requisições vão para `api.github.com`

#### Scenario: GitHub Enterprise Server
- **WHEN** o provedor é `github` e a URL é de um host próprio
- **THEN** as requisições vão para a API em `/api/v3` desse host

#### Scenario: GitLab próprio em subcaminho
- **WHEN** a URL é `https://host.exemplo/gitlab`
- **THEN** as requisições vão para `https://host.exemplo/gitlab/api/v4`

#### Scenario: Certificado de CA interna não reconhecido
- **WHEN** a verificação do certificado falha
- **THEN** o script termina com erro que orienta usar `NODE_EXTRA_CA_CERTS`, sem desativar a verificação

### Requirement: Identificação do repositório
O repositório SHALL vir do campo `repository` do config ou, na falta dele, do caminho do remote `origin`, nos formatos HTTPS e SSH, incluindo subgrupos do GitLab. O remote MUST NOT alterar o host de destino.

#### Scenario: Remote SSH
- **WHEN** o remote é `git@host.exemplo:grupo/sub/projeto.git`
- **THEN** o repositório é `grupo/sub/projeto`

#### Scenario: Remote apontando para outro host
- **WHEN** o host do remote difere do host do config
- **THEN** as requisições e o token vão somente para o host do config

#### Scenario: Repositório não identificável
- **WHEN** não há `repository` no config nem remote `origin` utilizável
- **THEN** o script termina com erro que pede o campo `repository`

### Requirement: Precedência do token
O token SHALL vir de `GITHUB_TOKEN` ou `GITLAB_TOKEN`, conforme o provedor, quando definido e não vazio, e do campo `token` do config caso contrário.

#### Scenario: Variável de ambiente definida
- **WHEN** a variável do provedor está definida e o config também tem um token
- **THEN** o script usa o da variável

#### Scenario: Variável do outro provedor
- **WHEN** o provedor é `gitlab` e somente `GITHUB_TOKEN` está definido
- **THEN** o script não usa essa variável

### Requirement: Transporte seguro
O script MUST aceitar somente URL HTTPS sem credenciais embutidas, SHALL enviar o token apenas ao host da API derivado do config, MUST NOT seguir redirecionamento para outro host e SHALL aplicar tempo limite.

#### Scenario: URL sem HTTPS
- **WHEN** a URL usa `http://`
- **THEN** o script termina com erro antes de qualquer requisição

#### Scenario: Redirecionamento para outro host
- **WHEN** a API responde com redirecionamento para outro host
- **THEN** o script não reenvia o token e termina com erro

#### Scenario: Sem resposta
- **WHEN** a API não responde no tempo limite
- **THEN** o script termina com erro

### Requirement: Token fora das saídas
O script MUST NOT imprimir o token, cabeçalhos de autenticação nem o corpo de respostas de erro.

#### Scenario: Autenticação recusada
- **WHEN** a API responde 401 ou 403
- **THEN** a mensagem orienta verificar o token e suas permissões, sem exibi-lo

### Requirement: Abertura depende de aprovação
O agente MUST NOT criar PR ou MR, pelo MCP ou pelo script, sem a aprovação do usuário nesta sessão.

#### Scenario: Sem aprovação
- **WHEN** o usuário não autorizou a abertura
- **THEN** o agente prepara título e descrição, não cria nada e devolve ao orquestrador

### Requirement: Instalação do scope git
O scope `git` SHALL instalar o script e criar `.zhinan/git.json` a partir de um modelo com valores fictícios somente se o arquivo não existir, com acesso restrito ao dono quando o sistema permitir.

#### Scenario: Primeira instalação
- **WHEN** o usuário instala `git` e o config não existe
- **THEN** o arquivo é criado e a saída diz o que preencher

#### Scenario: Config já preenchido
- **WHEN** o usuário reinstala ou atualiza `git`
- **THEN** o config permanece byte a byte igual
