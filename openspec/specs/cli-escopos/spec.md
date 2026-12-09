# cli-escopos Specification

## Purpose

Permite instalar em outros projetos, por scopes, o conteúdo versionado de um kit de engenharia hospedado em git, sem destruir arquivos locais nem confiar cegamente na fonte.

## Requirements

### Requirement: Falhas na obtenção do kit
Quando o kit não puder ser obtido ou interpretado, a CLI SHALL terminar com código diferente de zero e mensagem sem stack trace, e MUST NOT alterar o destino.

#### Scenario: Fonte inacessível ou sem resposta
- **WHEN** o repositório não existe, exige autenticação indisponível ou excede o tempo limite
- **THEN** a CLI termina com erro sem aguardar entrada

#### Scenario: Manifesto ausente ou inválido
- **WHEN** não há `kit.json`, o `schema` é desconhecido, falta `version` ou algum campo é inválido
- **THEN** a CLI termina com erro que descreve o problema

#### Scenario: git indisponível
- **WHEN** o `git` não está instalado
- **THEN** a CLI termina com erro informando o pré-requisito

### Requirement: Listagem de scopes
O comando `list` SHALL exibir os scopes do manifesto, com descrição e dependências, sem gravar nada.

#### Scenario: Listar scopes
- **WHEN** o usuário executa `list`
- **THEN** cada scope aparece com sua descrição e dependências

### Requirement: Resolução de scopes e dependências
O comando `install` SHALL incluir os scopes solicitados e suas dependências diretas e transitivas, processando cada arquivo uma única vez e mantendo os caminhos relativos.

#### Scenario: Dependências transitivas
- **WHEN** o usuário executa `install commands`, que depende de `agents`, que depende de `docs`
- **THEN** os três scopes são instalados
- **AND** a saída indica os adicionados por dependência

#### Scenario: Scope inexistente
- **WHEN** um scope solicitado não está no manifesto
- **THEN** a CLI termina com erro, lista os disponíveis e não grava nada

#### Scenario: Nenhum scope informado
- **WHEN** o usuário executa `install` sem scopes
- **THEN** a CLI termina com erro de uso

#### Scenario: Dependência circular
- **WHEN** o manifesto declara dependências em ciclo
- **THEN** a CLI termina com erro e não grava nada

### Requirement: Plano antes de aplicar
`install` SHALL listar cada arquivo afetado, com seu estado e ação, antes de qualquer escrita, e MUST aplicar somente após confirmação ou com `--yes`.

#### Scenario: Confirmação recusada
- **WHEN** o usuário recusa o plano
- **THEN** nada é alterado

#### Scenario: Somente o plano
- **WHEN** o usuário usa `--plan`
- **THEN** o plano é exibido, nada é alterado e nenhuma pergunta é feita

#### Scenario: Sem terminal e sem confirmação
- **WHEN** não há terminal interativo e não foi usado `--yes` nem `--plan`
- **THEN** a CLI termina com erro e não grava nada

### Requirement: Estados dos arquivos
A CLI SHALL classificar cada arquivo como novo, idêntico, gerenciado intacto, gerenciado editado ou estranho. Novos SHALL ser instalados, idênticos mantidos e gerenciados intactos atualizados.

#### Scenario: Gerenciado intacto com conteúdo novo
- **WHEN** um arquivo instalado não foi editado e o kit tem outra versão dele
- **THEN** ele é atualizado e a versão anterior vai para o backup

#### Scenario: Idêntico preexistente
- **WHEN** um arquivo que a CLI não instalou é igual ao do kit
- **THEN** ele não é regravado e é registrado como preexistente

#### Scenario: Arquivo instalado e depois apagado
- **WHEN** um arquivo registrado não existe mais no destino
- **THEN** ele é tratado como novo

### Requirement: Arquivos editados pelo usuário
Um arquivo gerenciado e editado MUST ser preservado, salvo com `--on-conflict=backup`. Se o kit tiver versão diferente da instalada, ela SHALL ser salva em `.zhinan/incoming/`.

#### Scenario: Edição local e versão nova
- **WHEN** o usuário editou um arquivo instalado e o kit o alterou
- **THEN** o arquivo permanece e a versão do kit é salva em `.zhinan/incoming/`

#### Scenario: Edição local sem versão nova
- **WHEN** o usuário editou o arquivo e o kit não o alterou
- **THEN** o arquivo permanece e nada é salvo em `incoming`

### Requirement: Conflito com arquivos estranhos
Arquivo existente, diferente e não instalado pela CLI SHALL passar por uma decisão: manter, ver o diff, salvar a versão do kit em `.zhinan/incoming/` (`new`) ou substituir com backup (`backup`). O padrão MUST ser manter.

#### Scenario: Decisão interativa
- **WHEN** há conflito em um terminal com política `ask`
- **THEN** a CLI pergunta por arquivo e, sem escolha explícita, mantém o existente

#### Scenario: Instalar ao lado
- **WHEN** a decisão é `new`
- **THEN** o arquivo existente permanece e nenhum arquivo é criado ao lado dele no diretório original

#### Scenario: Substituir com backup
- **WHEN** a decisão é `backup`
- **THEN** o original é copiado para `.zhinan/backup/` antes da substituição

### Requirement: Política de conflito
A política SHALL vir de `--on-conflict`, depois do `onConflict` do scope, depois `ask`. O manifesto MUST aceitar apenas `skip` ou `ask`. Conflito com política `ask` sem terminal MUST encerrar a instalação sem escrita.

#### Scenario: Flag prevalece
- **WHEN** o scope declara `skip` e o usuário usa `--on-conflict=backup`
- **THEN** o conflito é resolvido com backup e substituição

#### Scenario: Skip do manifesto em CI
- **WHEN** não há terminal, o usuário usa `--yes` e o scope em conflito declara `skip`
- **THEN** o arquivo é mantido e a instalação prossegue

#### Scenario: Conflito sem decisão em CI
- **WHEN** não há terminal, há conflito com política `ask` e o usuário usa `--yes`
- **THEN** a CLI termina com erro, lista os conflitos e não grava nada

#### Scenario: Manifesto pede substituição
- **WHEN** o manifesto declara `onConflict` como `backup` ou `new`
- **THEN** o manifesto é rejeitado

### Requirement: Lockfile
Após aplicar, a CLI SHALL registrar em `.zhinan/lock.json` cada scope, sua fonte, referência, commit, versão e dependências, e para cada arquivo o hash e a origem (instalado, preexistente ou mantido).

#### Scenario: Registro da instalação
- **WHEN** uma instalação termina com sucesso
- **THEN** o lock descreve os scopes e arquivos, sem credenciais da fonte

#### Scenario: Lock inválido
- **WHEN** o lock existente está corrompido ou referencia caminho não permitido
- **THEN** a CLI termina com erro e não grava nada

### Requirement: Aplicação reversível
Todo arquivo existente que for substituído MUST ter cópia em `.zhinan/backup/<data>/`. Se a aplicação falhar, a CLI SHALL restaurar o estado anterior e não atualizar o lock. A pasta `.zhinan/` inteira, incluindo `backup/`, `incoming/` e `lock.json`, SHALL ser ignorada pelo git do projeto.

#### Scenario: Falha no meio
- **WHEN** uma escrita falha após outras já feitas
- **THEN** arquivos criados são removidos, substituídos são restaurados e o lock permanece como antes

#### Scenario: Estado local fora do git
- **WHEN** uma instalação termina com sucesso
- **THEN** `git status` não lista nenhum arquivo dentro de `.zhinan/`

### Requirement: Proteção de alterações não commitadas
Em um repositório git com alterações não commitadas, `install` MUST recusar a aplicação, salvo com `--allow-dirty`.

#### Scenario: Árvore suja
- **WHEN** há alterações não commitadas e o usuário não usa `--allow-dirty`
- **THEN** a CLI avisa e termina com erro sem escrever

#### Scenario: Destino sem git
- **WHEN** o destino não é um repositório git
- **THEN** a CLI avisa que não haverá diff do git e segue o fluxo normal

### Requirement: Bloco do CLAUDE.md
Somente com o scope `claude-md` instalado a CLI SHALL gravar no `CLAUDE.md`, e apenas entre `<!-- zhinan:begin -->` e `<!-- zhinan:end -->`, com os fragmentos dos scopes instalados. Conteúdo fora do bloco MUST permanecer byte a byte igual.

#### Scenario: CLAUDE.md sem bloco
- **WHEN** o usuário instala `claude-md` em um projeto com `CLAUDE.md`
- **THEN** o bloco é acrescentado ao final

#### Scenario: CLAUDE.md inexistente
- **WHEN** não há `CLAUDE.md`
- **THEN** ele é criado contendo o bloco

#### Scenario: Scope instalado depois
- **WHEN** `claude-md` está instalado e outro scope com fragmento é instalado
- **THEN** o bloco intacto é recomposto

#### Scenario: Bloco editado
- **WHEN** o usuário editou o conteúdo do bloco
- **THEN** ele é tratado como arquivo gerenciado editado

#### Scenario: Marcadores inconsistentes
- **WHEN** há marcador sem par ou duplicado
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Scope não instalado
- **WHEN** `claude-md` nunca foi instalado
- **THEN** nenhum `CLAUDE.md` é criado ou alterado, mesmo com `--on-conflict=backup`

### Requirement: Trecho do CLAUDE.md como saída
O comando `claude` SHALL imprimir no stdout os fragmentos dos scopes solicitados e de suas dependências, sem repetição e sem gravar nada. Sem scopes, SHALL incluir todos.

#### Scenario: Trecho de scopes selecionados
- **WHEN** o usuário executa `claude docs`
- **THEN** o stdout contém somente o fragmento de `docs`

#### Scenario: Instalação sem o scope claude-md
- **WHEN** um `install` sem `claude-md` termina
- **THEN** o trecho dos scopes instalados vai para o stdout e o relatório para o stderr

### Requirement: Saída para automação
Com `--json`, `install` SHALL imprimir no stdout um único documento JSON com plano ou resultado. `--json` MUST exigir `--yes` ou `--plan`.

#### Scenario: Instalação em CI
- **WHEN** o usuário executa `install docs agents --yes --on-conflict=skip --json`
- **THEN** o stdout é um JSON válido e nenhuma pergunta é feita

#### Scenario: JSON sem confirmação
- **WHEN** `--json` é usado sem `--yes` nem `--plan`
- **THEN** a CLI termina com erro de uso

### Requirement: Estado dos scopes
O comando `status` SHALL mostrar, sem acessar a fonte, a versão e o estado de cada scope conhecido: intacto, editado, com arquivos mantidos ou não instalado.

#### Scenario: Arquivo editado
- **WHEN** um arquivo instalado foi alterado
- **THEN** o scope aparece como editado, com a quantidade de arquivos

#### Scenario: Projeto sem instalação
- **WHEN** não há lockfile
- **THEN** a CLI informa que nada foi instalado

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

### Requirement: Proteção contra links simbólicos
A CLI MUST NOT instalar links simbólicos da fonte nem gravar através de links simbólicos existentes no destino.

#### Scenario: Link na fonte
- **WHEN** um scope contém um link simbólico
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Link no destino
- **WHEN** um caminho a gravar, inclusive em `.zhinan/` ou o `CLAUDE.md`, passa por um link simbólico
- **THEN** a CLI termina com erro e não grava nada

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
