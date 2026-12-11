# zhinan

> 指南 (zhǐnán): "guia". A CLI `zhinan` instala o engineering-kit por **scopes**,
> sem quebrar projetos existentes. Este repositório é a CLI e a fonte do kit.

## Pré-requisitos

- Node 20.12 ou superior e `git`.
- Os agentes distribuídos pressupõem OpenSpec no projeto, Jira (MCP `atlassian`
  ou o scope `jira`) e GitHub ou GitLab (MCP do provedor ou o scope `git`). A
  CLI não instala nem configura essas ferramentas.

## Instalação

Na raiz do projeto de destino:

```sh
npx zhinan@latest install
```

O kit vem dentro do pacote do npm: a CLI não busca nada no GitHub e, depois de
baixada, funciona sem rede. A versão do kit é a versão do pacote executado:

```sh
npx zhinan@latest install     # a mais recente
npx zhinan@3.2.0 install      # uma versão específica
```

Sem `@latest` ou `@X.Y.Z`, o `npx` pode usar uma cópia local antiga. Para ter o
comando `zhinan` sempre disponível, rode `npm install -g zhinan`; a versão fica
fixa até você atualizar com `npm install -g zhinan@latest`. Os exemplos abaixo
usam `zhinan`.

> **Vindo da 3.0.0:** o formato do `lock.json` mudou e não é convertido. Apague
> `.zhinan/lock.json` e execute `install` com os scopes que você usa. Arquivos
> que diferirem do kit aparecem como conflito; `--on-conflict=backup` os
> substitui, com backup. Para voltar à 3.0.0, apague o lock de novo e execute
> `npx zhinan@3.0.0 install`.
>
> Se os padrões ainda estão em `docs/standards/` (antes da 3.0.0), a instalação
> nova não os remove: apague a pasta e troque `@docs/standards/README.md` por
> `@.zhinan/docs/standards/README.md` onde você o tiver colado.

## Confie no kit

O que o kit entrega vira instrução para agentes com acesso a Bash. Leia o plano
e revise o diff antes de fazer commit. Para repetir uma instalação, use
`npx zhinan@X.Y.Z`; o lock registra a versão instalada.

## Comandos

Execute na raiz do projeto de destino.

```sh
zhinan                       # abertura e uso
zhinan install               # escolhe os scopes no terminal
zhinan list
zhinan install docs agents
zhinan install commands --plan
zhinan install docs agents --yes --on-conflict=skip --json
zhinan claude docs commands
zhinan status
```

| Opção de `install` | Efeito |
|---|---|
| `--plan` | mostra o plano e não altera nada |
| `--yes` | dispensa a confirmação do plano; não resolve conflitos |
| `--on-conflict=ask\|skip\|new\|backup` | decisão para conflitos |
| `--allow-dirty` | permite instalar com alterações não commitadas |
| `--json` | imprime plano ou resultado em JSON; exige `--yes` ou `--plan` |

Sem terminal interativo é preciso usar `--yes` ou `--plan`. O stdout carrega
somente dados (listagem, trecho, estado ou JSON); o restante vai para o stderr.
O código de saída é `0` em sucesso e `1` em erro, recusa ou cancelamento.

## Entrar em um projeto que já usa o kit

Os padrões de engenharia ficam em `.zhinan/docs/standards/`, que não vai para o
git. Depois de clonar, cada pessoa instala o seu:

```sh
npx zhinan@latest install docs
```

Sem isso, os agentes avisam que os padrões faltam e param. Os agentes e o
comando em `.claude/` continuam versionados.

Como o `lock.json` também é local, um clone não sabe que esses arquivos vieram
do zhinan. Para passar a atualizá-los nessa máquina, inclua os scopes no
`install` (`install docs agents commands`); se a versão do kit for outra, eles
aparecem como conflito, e `--on-conflict=backup` os substitui com backup.

## Depois de instalar

```sh
npx zhinan@latest update --plan
npx zhinan@latest update --yes --on-conflict=skip
npx zhinan@latest update agents
zhinan diff
zhinan diff agents
zhinan remove commands
zhinan remove docs --cascade --yes
zhinan doctor
```

### `update`

Leva os scopes indicados, ou todos os instalados, à versão da CLI executada,
junto com suas dependências, inclusive as novas. Aceita as mesmas opções do
`install` e segue as mesmas regras de plano, confirmação, conflito, árvore suja
e backup. Para voltar a uma versão anterior, execute aquela versão; atenção: uma
CLI antiga, em cache ou global, também volta a versão, e o plano mostra a
transição.

- Arquivo editado por você nunca é sobrescrito sem `--on-conflict=backup`: a
  versão nova vai para `.zhinan/incoming/`. As pendências dos scopes atualizados
  que deixaram de valer são apagadas.
- Arquivo retirado do kit é apagado, com backup, se estiver intacto. Se foi
  editado ou não foi instalado pela CLI, permanece e deixa de ser gerenciado.
- Se o kit mudar somente maiúsculas no nome, o arquivo não é apagado; o que a
  CLI instalou passa a usar o nome novo, com as suas edições.
- Quando um scope renomeado é instalado, quem exigia o antigo passa a exigir o
  novo.
- Arquivo que passou para um scope fora da execução, por exemplo em um scope
  renomeado, continua registrado e há um aviso com o scope a instalar.
- Um arquivo declarado por vários scopes só é apagado quando nenhum outro o usa.
- Um arquivo que você mantém no lugar do arquivo do kit continua sendo um
  conflito: a cada atualização vale a política, e sem terminal é preciso
  `--on-conflict`.

### `diff`

Não altera nada. Compara cada arquivo com a pendência em `.zhinan/incoming/`,
quando houver, ou com o original instalado, guardado em `.zhinan/base/`. Por
isso funciona sem rede e com qualquer versão da CLI. Se a cópia faltar ou tiver
sido alterada, o comando falha e indica como recriá-la. Sem diferenças, informa
e termina com código `0`. Avisa quando a diferença é somente de fim de linha.
Para ver o que outra versão mudaria, use `npx zhinan@X.Y.Z update --plan`.

### `remove`

Funciona a partir do lock. Apaga, com backup, somente o que a CLI
instalou e continua intacto; o resto permanece e é listado. Um scope exigido por
outro só sai com `--cascade`, que remove também os dependentes. Remover
`claude-md` retira o bloco e os marcadores; remover um scope com fragmento
recompõe o bloco. Aceita `--plan` e `--yes`.

### `doctor`

Mostra a presença e a versão de `git` e `openspec`, sem exibir tokens. Só a
falta do `git` gera código `1`.

## No terminal

Em um terminal, a CLI mostra telas guiadas; elas vão para o stderr, e o stdout
continua carregando somente dados.

**Seleção de scopes** (`install` sem scopes):

| Tecla | Efeito |
|---|---|
| `↑` `↓` (ou `k` `j`) | mover |
| `espaço` | marcar ou desmarcar; as dependências são marcadas junto |
| `enter` | continuar |
| `esc` ou `Ctrl+C` | cancelar sem alterar nada |

**Plano com conflitos:** `s` continua mantendo os seus arquivos, `r` resolve um
por um, `x` cancela. Com `--yes`, o menu é dispensado, mas cada conflito ainda é
perguntado.

| Situação | Apresentação |
|---|---|
| `--plain` (qualquer comando) ou `TERM=dumb` | texto simples, sem cor, desenho ou animação; a seleção vira uma pergunta por nomes ou números |
| saída redirecionada, CI | texto simples, sem sequências de escape |
| `NO_COLOR` definido | interface sem cores |
| menos de 60 colunas | banner de uma linha |
| `LC_ALL`, `LC_CTYPE` ou `LANG` sem `UTF-8` | caixas, marcas e setas em ASCII |

```sh
zhinan install docs --plain
NO_COLOR=1 zhinan status
```

## Scopes

| Scope | Conteúdo | Requer |
|---|---|---|
| `docs` | `.zhinan/docs/standards/` | |
| `agents` | `.claude/agents/zn-*.md` e `.claude/scripts/zn-bash-guard.mjs` | `docs` |
| `jira` | `.claude/scripts/zn-jira.mjs` e `.zhinan/jira.json` | |
| `git` | `.claude/scripts/zn-git.mjs` e `.zhinan/git.json` | |
| `commands` | `.claude/commands/zn-ticket.md` (`/zn-ticket`) | `agents` |
| `claude-md` | bloco delimitado no `CLAUDE.md` | |

## Jira sem o MCP

Os agentes usam o MCP `atlassian` quando ele está habilitado. Sem ele, usam o
script do scope `jira`:

```sh
zhinan install jira
```

Preencha `.zhinan/jira.json`:

| Campo | Valor |
|---|---|
| `url` | endereço do Jira, somente `https://` |
| `auth` | `basic` (Jira Cloud) ou `bearer` (Server/Data Center, com PAT) |
| `email` | e-mail da conta; só em `basic` |
| `token` | token de API ou PAT |
| `project` | chave do projeto, como `PROJ`; opcional, pode ser removido |

Prefira informar o token por variável de ambiente, que tem precedência sobre o
campo `token`:

```sh
export JIRA_API_TOKEN=...
```

Com a variável definida, o arquivo continua necessário para `url`, `auth` e
`email`. O config é seu: a CLI só o cria quando não existe, com modo `0600`
(não aplicado no Windows), e não o atualiza nem remove. O token fica em texto
puro, legível por outros processos do seu usuário.

```sh
node .claude/scripts/zn-jira.mjs get PROJ-123
node .claude/scripts/zn-jira.mjs transitions PROJ-123
node .claude/scripts/zn-jira.mjs comment PROJ-123 < texto.txt
node .claude/scripts/zn-jira.mjs transition PROJ-123 "Em revisão"
```

Os agentes só comentam ou movem tickets com a sua aprovação. O `zn-analista`
recebe `Bash` apenas para `get` e `transitions`: o hook `zn-bash-guard.mjs`
bloqueia qualquer outro comando. O Claude Code só executa o hook em pasta
confiável (aceite o diálogo de confiança ao abrir o projeto); fora disso, a
restrição é só instrução do agente.

## GitHub e GitLab sem o MCP

O `zn-release` abre o Pull Request ou Merge Request pelo MCP `github` ou
`gitlab`, conforme o repositório. Sem ele, usa o script do scope `git`:

```sh
zhinan install git
```

Preencha `.zhinan/git.json`:

| Campo | Valor |
|---|---|
| `provider` | `github` ou `gitlab` |
| `url` | endereço que você usa no navegador, somente `https://`: `https://github.com`, `https://gitlab.com` ou o da sua instância, inclusive com subcaminho |
| `token` | token de acesso |
| `repository` | `dono/projeto` ou `grupo/subgrupo/projeto`; opcional, lido do remote `origin` |

O token vai somente ao host de `url`, qualquer que seja o remote.

### Gerar o token com o menor privilégio

O script só lista e cria pedidos. Ele não faz merge, não lê o código e não faz
push (o `git push` usa as suas credenciais do git, não este token). Em qualquer
provedor, limite o token a um repositório e defina uma validade curta.

**GitHub:** em *Settings → Developer settings → Personal access tokens →
Fine-grained tokens*:

| Opção | Valor |
|---|---|
| Resource owner | o dono do repositório (a organização pode exigir aprovação) |
| Repository access | *Only select repositories*, só o do projeto |
| Repository permissions → Pull requests | *Read and write* |
| Repository permissions → Metadata | *Read-only* (marcada automaticamente) |

Não conceda mais nada. Se a criação responder 403, acrescente *Contents:
Read-only*. Evite o token clássico: o escopo `repo` dá leitura e escrita em
todos os repositórios que você acessa. Use-o somente se a sua instância não
oferecer o fine-grained.

**GitLab:** use a primeira opção disponível na sua instância.

1. **Token pessoal granular** (GitLab 19.2 ou superior, em qualquer plano): em
   *Access → Personal access tokens → Generate token → Fine-grained token*,
   selecione só o projeto e, no recurso *Merge Request*, as ações *Read* e
   *Create*.
2. **Token de projeto** (qualquer licença em instância própria; Premium ou
   Ultimate no gitlab.com): em *Settings → Access tokens* do projeto, papel
   *Developer* e escopo `api`.
3. **Token pessoal com escopo `api`:** último recurso, porque dá leitura e
   escrita em tudo que a sua conta acessa.

Os escopos `read_api` e `write_repository` não servem: nenhum dos dois cria
Merge Request.

### Onde guardar o token

Prefira informá-lo por variável de ambiente, que tem precedência sobre o campo
`token`: `GITHUB_TOKEN` ou `GITLAB_TOKEN`, conforme o provedor. O config segue
as mesmas regras do config do Jira: é seu, criado com modo `0600` e nunca
atualizado ou removido pela CLI.

```sh
node .claude/scripts/zn-git.mjs find --head feature/PROJ-123-x --base main
node .claude/scripts/zn-git.mjs create --head feature/PROJ-123-x --base main --draft < texto.txt
```

Em `create`, a primeira linha do texto é o título e o restante, a descrição. Se
já houver um pedido aberto para as mesmas branches, ele é devolvido e nada é
criado.

### Instância própria

- **Certificado de uma CA interna:** aponte o Node para ela com
  `export NODE_EXTRA_CA_CERTS=/caminho/ca.pem`.
- **Proxy:** o Node ignora `HTTPS_PROXY` por padrão. Versões recentes aceitam
  `NODE_USE_ENV_PROXY=1`; nas demais, use o MCP.

## CLAUDE.md

- Sem o scope `claude-md`, o `CLAUDE.md` nunca é gravado: o `install` imprime no
  stdout o trecho para você colar. `zhinan claude [scope...]` faz o mesmo sem
  instalar nada.
- Com `claude-md`, a CLI grava apenas entre `<!-- zhinan:begin -->` e
  `<!-- zhinan:end -->` e recompõe o bloco quando outros scopes são instalados.
  Um bloco editado por você é preservado.

O fragmento de `commands` contém `<PREENCHER>` nos comandos de build, lint e
teste. Dentro do bloco, preencher esse campo conta como edição; se preferir,
informe os comandos fora do bloco.

## Estados e conflitos

| Estado | Significado | Ação padrão |
|---|---|---|
| novo | não existe no projeto | instalar |
| idêntico | igual ao do kit | manter |
| gerenciado intacto | instalado pelo zhinan, sem edição | atualizar, com backup |
| gerenciado editado | instalado pelo zhinan e alterado por você | preservar; versão nova em `.zhinan/incoming/` |
| estranho | existe e não é do zhinan | conflito |

A política de um conflito vem de `--on-conflict`, depois do `onConflict` do
scope no kit (`skip` ou `ask`), depois `ask`. Em um terminal, `ask` pergunta por
arquivo: `k` manter o seu (padrão), `d` ver diff, `n` salvar o do kit em
`.zhinan/incoming/`, `b` substituir com backup. Sem terminal ou com `--json`, a
instalação falha sem gravar. Um arquivo editado só é substituído com
`--on-conflict=backup`.

## A pasta `.zhinan/`

| Caminho | Conteúdo |
|---|---|
| `lock.json` | versão e hash de cada arquivo instalado |
| `base/` | original de cada arquivo instalado, usado pelo `diff` |
| `docs/standards/` | padrões de engenharia do scope `docs` |
| `jira.json` | o seu config do Jira |
| `git.json` | o seu config do GitHub ou GitLab |
| `backup/<data>/` | cópia de tudo que foi substituído |
| `incoming/` | versões do kit para você revisar |

Nada disso é versionado: `install` e `update` garantem a linha `.zhinan/` no
`.gitignore` da raiz, criando o arquivo se preciso. O estado da instalação é,
portanto, de cada máquina.

Se a aplicação falhar, o estado anterior é restaurado. Se o processo for morto
no meio, os originais substituídos estão em `backup/`. Depois de instalar, faça
commit antes da próxima execução, ou use `--allow-dirty`.

Não há comando para restaurar backups: copie os arquivos de `backup/` ou use o
git. A pasta só cresce; apague manualmente o que não precisar mais.

## Manter o kit

O `kit.json` declara os scopes:

```json
{
  "schema": 1,
  "version": "3.0.0",
  "scopes": {
    "docs": { "description": "Padrões", "paths": [{ "from": "docs/standards", "to": ".zhinan/docs/standards" }], "onConflict": "skip", "claude": "claude/docs.md" },
    "claude-md": { "description": "Bloco no CLAUDE.md", "type": "claude-block" }
  }
}
```

`paths` aceita arquivos ou diretórios, sem globs. Um texto indica origem igual
ao destino; `{ "from": "docs/standards", "to": ".zhinan/docs/standards" }`
separa os dois. Os destinos permitidos são `.zhinan/docs/`, `.claude/agents/`,
`.claude/commands/` e `.claude/scripts/`. Links simbólicos são recusados, com
limites de 500 arquivos e 1 MiB por arquivo.

`userConfig` `{ "from": ..., "to": ".zhinan/jira.json" }` declara um arquivo do
usuário, criado a partir de um modelo que só pode ter valores fictícios.

Para lançar uma versão, mesmo que só o kit tenha mudado:

1. defina a mesma `version` em `package.json` e `kit.json`;
2. publique no npm;
3. crie e envie a tag `vX.Y.Z`, para registrar o que foi publicado.

Um caminho novo no `kit.json` também precisa estar em `files` no
`package.json`; um teste confere o conteúdo do pacote.

## Desenvolvimento

```sh
npm run lint
npm test
```

`node bin/zhinan.js` em um clone usa o kit do próprio clone.

## Licença

[MIT](LICENSE).
