# zhinan

> 指南 (zhǐnán): "guia". A CLI `zhinan` instala o engineering-kit por **scopes**,
> sem quebrar projetos existentes. Este repositório é a CLI e a fonte do kit.

## Pré-requisitos

- Node 20.12 ou superior e `git`.
- Os agentes distribuídos pressupõem OpenSpec no projeto, Jira (MCP `atlassian`)
  e GitHub (`gh`). A CLI não instala nem configura essas ferramentas.

O pacote ainda não foi publicado. Para usar a partir de um clone:

```sh
npm link              # disponibiliza o comando `zhinan`
# ou: node /caminho/para/zhinan-kit/bin/zhinan.js
```

## Confie na fonte

O que o kit entrega vira instrução para agentes com acesso a Bash. Use somente
fontes em que você confia, fixe a versão, leia o plano e revise o diff antes de
fazer commit. Uma tag pode ser movida; para reprodutibilidade, use o hash
completo do commit.

## Comandos

Execute na raiz do projeto de destino. `--source` aceita URL HTTPS ou SSH, ou um
caminho local. `--ref` é o nome de uma tag ou o hash completo de um commit;
branches não são aceitas. Os dois são obrigatórios, exceto em `status`.

```sh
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

Ainda não há `update`, `diff`, `remove` nem `doctor`.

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
