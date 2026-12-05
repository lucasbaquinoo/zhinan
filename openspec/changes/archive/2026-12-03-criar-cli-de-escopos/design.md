# Design

## Context

O diretório `engineering-kit/` contém apenas conteúdo, sem código nem repositório git, e a pasta `zhinan-kit/` está vazia. `/ticket` chama os subagentes pelo nome, eles leem `docs/standards/`, e o `CLAUDE.md` importa o índice. O documento `zhinan-cli-install-ux.md` orienta a experiência de instalação; os desvios dele estão em "Decisions". Comportamento em `specs/cli-escopos/spec.md`.

## Goals / Non-Goals

**Goals:**

- Criar ou alterar scopes editando o kit, dentro dos destinos permitidos.
- Nunca perder conteúdo do projeto de destino sem decisão explícita.
- Deixar um lockfile suficiente para `update`, `diff` e `remove` futuros.
- Nenhuma dependência de runtime além de Node e `git`.

**Non-Goals:**

- Mesclar conteúdo de arquivos (exceto o bloco delimitado do `CLAUDE.md`).
- `update`, `diff`, `remove`, `doctor` e interface rica.

## Decisions

### Projeto autocontido em `zhinan-kit/`

```text
zhinan-kit/                  raiz do repositório git
  kit.json  package.json  README.md  CLAUDE.md
  bin/  src/  test/          código da CLI
  claude/                    fragmentos
  .claude/agents/zn-*.md     distribuído
  .claude/commands/zn-ticket.md   distribuído
  docs/standards/            distribuído
  docs/design/               zhinan-cli-install-ux.md (cópia)
  docs/adr/                  não distribuído
  openspec/                  inicializado aqui; recebe as changes
```

A CLI lê o `kit.json` na raiz da fonte, por isso `zhinan-kit/` é a raiz do repositório. O conteúdo é copiado, e os originais não mudam. Não são copiados `.github/` (não distribuído) nem `.agents/skills/` (gerado pelo `openspec init`). As changes são movidas, para não haver dois planos. Alternativa descartada: transformar `engineering-kit/` inteiro no repositório da CLI. Os demais caminhos deste documento são relativos a `zhinan-kit/`.

### Fonte git, lida sem checkout
Repositório temporário, `fetch --depth 1` de `refs/tags/<ref>` ou do hash de 40 caracteres, leitura com `ls-tree` e `cat-file`, remoção do temporário ao final. Sem checkout, links aparecem como modo `120000` e filtros não se aplicam; buscar `refs/tags/` impede branches (SEC-031). Alternativas: conteúdo embutido no pacote (cada ajuste exige publicação); `git clone --branch` (aceita branch); APIs de plataforma (prendem a um fornecedor).

### Manifesto

```json
{
  "schema": 1,
  "version": "1.2.0",
  "scopes": {
    "docs":      { "description": "...", "paths": ["docs/standards"], "onConflict": "skip", "claude": "claude/docs.md" },
    "agents":    { "description": "...", "paths": [".claude/agents"], "requires": ["docs"] },
    "commands":  { "description": "...", "paths": [".claude/commands/zn-ticket.md"], "requires": ["agents"], "claude": "claude/commands.md" },
    "claude-md": { "description": "...", "type": "claude-block" }
  }
}
```

`schema` é o formato (ARQ-003) e `version` o conteúdo (semver). `paths` aceita arquivos ou diretórios, sem os globs do documento: o efeito é o mesmo sem biblioteca ou API experimental (COD-008). `claude-md` não tem `paths`. `commands` aponta para o arquivo, e não para o diretório, para não distribuir comandos que o `openspec init` possa gerar em `.claude/commands/`.

### Prefixo aplicado na fonte
As cópias de agentes e comando em `zhinan-kit/` são renomeadas para `zn-*`, incluindo `name:` e referências. O campo `prefix` do documento foi descartado: aplicá-lo na instalação deixaria o `/ticket` chamando nomes inexistentes, ou exigiria reescrever texto.

### Conflitos
`--on-conflict` > `onConflict` do scope > `ask`. O manifesto não pode escolher `new` nem `backup`, porque a fonte não é confiável. `--yes` só dispensa a confirmação do plano; não resolve conflitos. As opções `k` (manter) e `s` (pular) do documento têm o mesmo efeito e viram uma só: `k`.

`new` grava em `.zhinan/incoming/<caminho>`, e não como `*.zhinan.md` ao lado, que criaria um segundo agente com o mesmo `name:`.

### Lockfile

```json
{
  "schema": 1,
  "available": ["docs", "agents", "commands", "claude-md"],
  "scopes": {
    "docs": {
      "source": "...", "ref": "v1.2.0", "commit": "...", "version": "1.2.0",
      "requires": [], "fragment": "...",
      "files": { "docs/standards/README.md": { "hash": "sha256-...", "origin": "installed" } }
    }
  }
}
```

Origem por scope permite atualizar um scope isoladamente. `hash` é o da versão do kit registrada, inclusive para arquivos editados. `fragment` e `requires` permitem recompor o bloco e validar dependências sem rede. `origin` distingue o que a CLI pode remover (`installed`) do que é do projeto (`preexisting`, `kept`). Arquivos que saírem do kit permanecem registrados. O lock é versionado no projeto e tratado como entrada não confiável.

### Bloco do CLAUDE.md
Fragmentos na ordem das dependências, dentro dos marcadores. O bloco segue a mesma máquina de estados dos arquivos; `backup` copia o `CLAUDE.md` inteiro e substitui só o bloco; `new` grava o bloco em `.zhinan/incoming/CLAUDE.md`.

### Aplicação
Obter, validar, resolver, classificar, planejar, confirmar, preparar em temporário, copiar backups, aplicar com renomeação por arquivo e gravar o lock por último. Um registro das operações permite desfazer em caso de erro. A CLI escreve `.zhinan/.gitignore` com `backup/` e `incoming/`.

### Git do destino
`git status --porcelain` com argumentos em lista. `--plan` apenas avisa. `--allow-dirty` substitui o `--force` do documento, que sugeria sobrescrever arquivos.

### Camadas e stack
Domínio puro (manifesto, dependências, estados, políticas, bloco, lock), adaptadores de git e arquivos, borda de linha de comando (ARQ-001, ARQ-002, ARQ-004). A saída passa por uma porta de apresentação, para a change `interface-terminal` trocar o renderizador. JavaScript ESM sem build, Node 20.12+, `parseArgs`, `readline` e `node:test` (ARQ-008, COD-008).

### Saída e códigos
stdout carrega dados (listagem, trecho ou JSON); plano, perguntas e erros vão para o stderr. Código `0` para sucesso, inclusive com arquivos mantidos; `1` para erro, recusa por conflito ou árvore suja.

## Ameaças e mitigações

| Ameaça | Mitigação | Regra |
|---|---|---|
| Injeção de comando ou opção no `git` | argumentos em lista, rejeitar valores iniciados por `-`, usar `--` | SEC-012 |
| Protocolo `ext::` | allowlist de formatos e `GIT_ALLOW_PROTOCOL=https:ssh:file` | SEC-010 |
| Escrita fora dos destinos, via manifesto ou lock | allowlist, rejeição de `..`, absolutos e links simbólicos | SEC-010 |
| Execução durante a obtenção | sem checkout, hooks ou submódulos | SEC-012 |
| Fonte enorme | 500 arquivos e 1 MiB por arquivo, como constantes nomeadas | SEC-010, COD-007 |
| Travamento em rede ou senha | timeout, `GIT_TERMINAL_PROMPT=0`, SSH em modo batch | ARQ-005 |
| Credencial em erro ou no lock | remover userinfo antes de exibir ou gravar | SEC-020, SEC-024 |
| Sequências de terminal em diffs e mensagens | remover caracteres de controle de texto vindo da fonte | SEC-010 |
| Instruções maliciosas para agentes | versão fixada, plano por arquivo, diff antes de decidir | SEC-031 |

## Risks / Trade-offs

- Fonte maliciosa dentro dos destinos permitidos ainda instrui agentes com Bash → usar fontes confiáveis e revisar o plano.
- Uma tag pode ser movida → o lock guarda o commit.
- Processo morto no meio impede a restauração automática → backups permanecem em disco e o lock não é atualizado.
- Após instalar, a árvore fica suja → commitar antes da próxima execução ou usar `--allow-dirty`.
- Os agentes pressupõem OpenSpec, Jira e GitHub → documentado como pré-requisito.
- As cópias podem divergir dos originais → alterações do kit passam a ser feitas somente em `zhinan-kit/`.

## Migration Plan

Não há instalações anteriores. Para usar a CLI, `zhinan-kit/` precisa ser um repositório git com uma tag. Remoto, push e publicação dependem de aprovação explícita.

## Open Questions

- Hospedagem do repositório; definida a URL, ela pode virar padrão de `--source`.
- Nome do pacote npm (`@<empresa>/zhinan`) e adoção do alias `zn`.
