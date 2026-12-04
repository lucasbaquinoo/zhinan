# zhinan · Design da instalação por scopes na CLI

> 指南 (zhǐnán): "apontar o sul", origem da bússola; hoje significa "guia".
> A CLI `zhinan` instala o engineering-kit por **scopes**, sem quebrar
> projetos existentes.

## 1. Manifesto

Versão original:

```json
{
  "scopes": {
    "docs": { "paths": ["docs/standards/**"] },
    "agents": { "paths": [".claude/agents/*.md"], "requires": ["docs"] },
    "commands": { "paths": [".claude/commands/*.md"], "requires": ["agents"] }
  }
}
```

Ajustes sugeridos:

```json
{
  "version": "1.2.0",
  "scopes": {
    "docs": { "paths": ["docs/standards/**"], "onConflict": "skip" },
    "agents": {
      "paths": [".claude/agents/*.md"],
      "requires": ["docs"],
      "prefix": "zn-"
    },
    "commands": {
      "paths": [".claude/commands/*.md"],
      "requires": ["agents"],
      "prefix": "zn-"
    }
  }
}
```

| Campo                        | Motivo                                                                                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`                    | Necessária para o `update` comparar versões                                                                                                   |
| `onConflict` (por scope)     | `docs` pode simplesmente pular o que já existe                                                                                                |
| `prefix`                     | Instala como `zn-dev.md`, `zn-qa.md`; evita quase todos os conflitos com agentes do projeto. O `name:` no frontmatter também recebe o prefixo |
| scope `claude-md` (opcional) | Nunca substitui o `CLAUDE.md`; só insere/atualiza um bloco entre `<!-- zhinan:begin -->` e `<!-- zhinan:end -->`                              |

## 2. Princípios

1. **Plano primeiro (dry-run por padrão).** O `install` mostra o que vai
   acontecer e só aplica após confirmação. Em CI, use `--yes`.
2. **Lockfile em `.zhinan/lock.json`.** Guarda versão e hash de cada arquivo
   instalado. Permite distinguir "arquivo meu" de "arquivo do zhinan que você
   editou".
3. **Dependências automáticas (`requires`).** Marcar `commands` marca
   `agents` e `docs`. Remover `docs` com `agents` instalado é bloqueado, a
   menos que use `--cascade`.
4. **Conflito nunca é silencioso.** Todo arquivo existente passa por uma
   decisão: manter, ver diff, instalar ao lado ou substituir com backup.
5. **Tudo reversível.** Backup em `.zhinan/backup/<data>/` e instalação
   atômica: se falhar no meio, volta ao estado anterior.

### Estados de um arquivo

| Estado              | Significado                         | Ação padrão                                   |
| ------------------- | ----------------------------------- | --------------------------------------------- |
| novo                | não existe no projeto               | instalar                                      |
| idêntico            | igual ao do kit                     | pular                                         |
| gerenciado, intacto | instalado pelo zhinan, sem edição   | atualizar                                     |
| gerenciado, editado | instalado pelo zhinan, você alterou | preservar; nova versão em `.zhinan/incoming/` |
| estranho            | existe, não é do zhinan             | conflito: perguntar                           |

## 3. Comandos

```
zhinan                         abertura / menu
zhinan install [scope...]      [--plan] [--yes] [--on-conflict=ask|skip|new|backup]
zhinan status                  estado de cada scope
zhinan diff [scope]            diferenças com a versão do kit
zhinan update [scope]          atualiza sem sobrescrever edições
zhinan remove <scope>          [--cascade]
zhinan doctor                  confere o ambiente
```

CI: `zhinan install docs agents --yes --on-conflict=skip --json`

## 4. Telas

### 4.1 Abertura

```
╭──────────────────────────────╮
│ ◈  z h i n a n               │
│ guide your ticket home       │
╰──────────────────────────────╯
 指南 · the south-pointing guide

 uso  zhinan install [scope...]
      zhinan status · update · doctor
```

### 4.2 Escolha dos scopes

```
 ◈ zhinan · install
 projeto  ~/dev/minha-api   git limpo ✔

 escolha os scopes
 ❯ ◉ docs      padrões ARQ · SEC · COD
   ◉ agents    6 subagentes      (requer docs)
   ○ commands  /ticket, /init    (requer agents)

 ↑↓ mover · espaço marcar · enter continuar
```

Marcar `commands` marca `agents` e `docs` automaticamente, com a nota
"adicionado por dependência".

### 4.3 Plano (nada foi alterado ainda)

```
 plano · nada foi alterado ainda
 ───────────────────────────────────────
 docs      + 11 novos
 agents    +  4 novos    ⚠ 2 conflitos
 commands  +  2 novos

 ⚠ já existem no projeto
   .claude/agents/dev.md    não é do zhinan
   .claude/agents/qa.md     não é do zhinan

 continuar? [s] sim · [r] resolver conflitos · [x] cancelar
```

O plano lista **cada arquivo** afetado, não só a contagem (globs `**` podem
pegar arquivos que o projeto já tem).

### 4.4 Resolução de conflito

```
┌─ conflito · agents ──────────────────┐
│ .claude/agents/dev.md                │
│ existe e não é do zhinan             │
│                                      │
│ [k] manter o seu    [d] ver diff     │
│ [n] instalar ao lado (.zhinan.md)    │
│ [b] substituir, com backup           │
│ [s] pular este arquivo               │
└──────────────────────────────────────┘
```

Padrão seguro: `k` (manter o seu).

### 4.5 Aplicando (spinner de bússola)

```
 aplicando
 ✔ docs      11/11
 ↘ agents     3/4
 ○ commands
```

A agulha gira (`↑ ↗ → ↘`) enquanto trabalha e fixa em `↓` (sul encontrado) ao
concluir cada scope, virando `✔`.

### 4.6 Resultado

```
╭─ instalado ──────────────────────────╮
│ docs      11 arquivos                │
│ agents     4 arquivos · 2 mantidos   │
│ commands   2 arquivos                │
│                                      │
│ desfazer   zhinan remove commands    │
│ backup     .zhinan/backup/           │
╰──────────────────────────────────────╯
```

### 4.7 Status

```
 scope     versão  estado
 docs      1.2.0   ✔ intacto
 agents    1.2.0   ✎ 1 editado por você
 commands  —       ○ não instalado
```

### 4.8 Update (respeita edições)

```
 docs      1.2.0 → 1.3.0   ✔ atualizado
 agents    1.2.0 → 1.3.0   ✎ 1 editado
   .claude/agents/qa.md
   nova versão salva em .zhinan/incoming/
   veja a diferença: zhinan diff agents
```

Arquivos editados por você **nunca são sobrescritos** no update.

### 4.9 Remover com dependência

```
 ✖ docs é exigido por: agents, commands
   remova antes, ou use: zhinan remove docs --cascade
```

### 4.10 Doctor

```
 verificando o ambiente
 ✔ git          2.47
 ✔ gh           autenticado
 ✔ openspec     1.3
 ✖ jira         sem token (use: zhinan fetch --help)
 ○ mcp          opcional, não encontrado
```

## 5. Regras de apresentação

- Respeitar `NO_COLOR` e `--plain`: sem cor nem desenho, para logs e CI.
- Detectar TTY: sem terminal, texto simples e sem spinner.
- Medir `process.stdout.columns`; abaixo de ~60 colunas, usar banner de uma
  linha.
- Caracteres CJK (`指南`) ocupam duas colunas: mantê-los fora das caixas.
- Banner só em `zhinan` puro e em `install`; nos demais, só as etapas.
- Fallback ASCII puro (`+---+`, `[x]`, `->`) para terminais sem Unicode.
- Sem TTY e com conflito, **falhar** em vez de adivinhar, a menos que
  `--on-conflict` esteja definido.

Bibliotecas Node úteis: `picocolors`/`chalk` (cores), `@clack/prompts`/`ora`
(prompts e spinners), `boxen` (caixas), `figlet` (banner grande opcional),
`ink` (interface rica).

## 6. Pontos de atenção

- **Git sujo:** se houver alterações não commitadas, avisar e exigir
  `--force`, para o `git diff` continuar útil depois.
- **Nomes genéricos:** `dev.md` e `qa.md` colidem com facilidade; use `prefix`.
- **Atomicidade:** preparar tudo em diretório temporário, aplicar e só então
  gravar o lockfile; em falha, restaurar.
- **Remoção segura:** só remover arquivos cujo hash ainda é o do lockfile;
  os editados ficam e são listados.

## 7. Próximos passos

1. Protótipo em Node: leitura do manifesto, resolução de `requires`,
   lockfile com hashes, plano e detecção de conflitos.
2. Testes com projetos que já têm `.claude/agents/` e `docs/standards/`.
3. Implementar `update` e `diff` com a pasta `.zhinan/incoming/`.
4. Definir o nome do pacote npm (`@suaempresa/zhinan`) e o alias `zn`.
