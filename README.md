# zhinan

> 指南 (zhǐnán): "guia". A CLI `zhinan` instala o engineering-kit por **scopes**,
> sem quebrar projetos existentes. Este repositório é a CLI e a fonte do kit.

## Pré-requisitos

- Node 20.12 ou superior e `git`.
- Os agentes distribuídos pressupõem OpenSpec no projeto, Jira (MCP `atlassian`)
  e GitHub (`gh`). A CLI não instala nem configura essas ferramentas.

## Instalação

O pacote do npm traz somente a CLI; o conteúdo do kit é lido do repositório
indicado em `--source`, na versão de `--ref`. Na raiz do projeto de destino:

```sh
npx zhinan install --source https://github.com/lucasbaquinoo/zhinan-kit.git --ref v1.0.0
```

Para ter o comando `zhinan` sempre disponível:

```sh
npm install -g zhinan
```

Para usar a partir de um clone, rode `npm link` nele ou execute
`node /caminho/para/zhinan-kit/bin/zhinan.js`.

Em fontes SSH, vale a sua configuração (`GIT_SSH_COMMAND`, `core.sshCommand`
da configuração global ou do sistema, ou `GIT_SSH`). Exceto com `GIT_SSH`, a
conexão é feita em modo não interativo.

## Confie na fonte

O que o kit entrega vira instrução para agentes com acesso a Bash. Use somente
fontes em que você confia, fixe a versão, leia o plano e revise o diff antes de
fazer commit. Uma tag pode ser movida; para reprodutibilidade, use o hash
completo do commit.

## Comandos

Execute na raiz do projeto de destino. `--source` aceita URL HTTPS ou SSH, ou um
caminho local. `--ref` é o nome de uma tag ou o hash completo de um commit;
branches não são aceitas. Os dois são obrigatórios em `list`, `claude` e
`install`; nos demais comandos, veja [Depois de instalar](#depois-de-instalar).

```sh
zhinan                       # abertura e uso
zhinan install --source <repo> --ref <tag>   # escolhe os scopes no terminal
zhinan list --source <repo> --ref <tag>
zhinan install docs agents --source <repo> --ref <tag>
zhinan install commands --source <repo> --ref <tag> --plan
zhinan install docs agents --source <repo> --ref <tag> --yes --on-conflict=skip --json
zhinan claude docs commands --source <repo> --ref <tag>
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

## Depois de instalar

```sh
zhinan update --ref <tag> --plan
zhinan update --ref <tag> --yes --on-conflict=skip
zhinan update agents --ref <tag> --source <repo>
zhinan diff
zhinan diff agents --ref <tag>
zhinan remove commands
zhinan remove docs --cascade --yes
zhinan doctor
```

A fonte vem do lock; use `--source` para trocá-la, quando os scopes vieram de
fontes diferentes ou quando a URL exigia um token (credenciais não são
gravadas).

### `update`

Leva os scopes indicados, ou todos os instalados, à versão de `--ref`
(obrigatório), junto com suas dependências, inclusive as novas. Aceita as mesmas
opções do `install` e segue as mesmas regras de plano, confirmação, conflito,
árvore suja e backup. Voltar para uma versão anterior é permitido.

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

Não altera nada. Avisa quando a diferença é somente de fim de linha. Compara cada arquivo com a pendência em `.zhinan/incoming/`,
quando houver, ou com a versão instalada; com `--ref`, com aquela versão. A
fonte só é acessada quando a comparação precisa dela. Sem diferenças, informa e
termina com código `0`.

### `remove`

Funciona sem rede, a partir do lock. Apaga, com backup, somente o que a CLI
instalou e continua intacto; o resto permanece e é listado. Um scope exigido por
outro só sai com `--cascade`, que remove também os dependentes. Remover
`claude-md` retira o bloco e os marcadores; remover um scope com fragmento
recompõe o bloco. Aceita `--plan` e `--yes`.

### `doctor`

Mostra a presença e a versão de `git` e `openspec`, e se o `gh` está
autenticado, sem exibir tokens. Só a falta do `git` gera código `1`.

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
zhinan install docs --source <repo> --ref <tag> --plain
NO_COLOR=1 zhinan status
```

## Scopes

| Scope | Conteúdo | Requer |
|---|---|---|
| `docs` | `docs/standards/` | |
| `agents` | `.claude/agents/zn-*.md` | `docs` |
| `commands` | `.claude/commands/zn-ticket.md` (`/zn-ticket`) | `agents` |
| `claude-md` | bloco delimitado no `CLAUDE.md` | |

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

| Caminho | Conteúdo | Versionar? |
|---|---|---|
| `lock.json` | origem, versão, commit e hash de cada arquivo | sim |
| `backup/<data>/` | cópia de tudo que foi substituído | não |
| `incoming/` | versões do kit para você revisar | não |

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
  "version": "1.0.0",
  "scopes": {
    "docs": { "description": "Padrões", "paths": ["docs/standards"], "onConflict": "skip", "claude": "claude/docs.md" },
    "claude-md": { "description": "Bloco no CLAUDE.md", "type": "claude-block" }
  }
}
```

`paths` aceita arquivos ou diretórios, sem globs, somente em `docs/`,
`.claude/agents/` e `.claude/commands/`. Links simbólicos são recusados, com
limites de 500 arquivos e 1 MiB por arquivo. Para lançar uma versão, atualize
`version` e crie uma tag.

## Desenvolvimento

```sh
npm run lint
npm test
```

## Licença

[MIT](LICENSE).
