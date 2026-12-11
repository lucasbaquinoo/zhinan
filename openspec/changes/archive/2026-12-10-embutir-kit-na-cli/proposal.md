# Proposal

## Why

O pacote do npm traz só a CLI, e o conteúdo do kit é buscado no GitHub pela tag da versão. Isso exige rede e acesso ao repositório a cada instalação e faz a versão publicada depender de uma tag que pode faltar ou ser movida. O kit deve vir dentro da própria CLI.

## What Changes

- O pacote do npm passa a incluir o `kit.json` e o conteúdo que ele declara.
- `list`, `claude`, `install`, `update` e `diff` passam a ler o kit do pacote, sem acessar a rede.
- `install` e `update` guardam em `.zhinan/base/` o original de cada arquivo instalado, e `diff` compara com essa cópia.
- **BREAKING**: o lock passa ao `schema` 2, sem fonte, tag e commit. Não há compatibilidade entre os formatos: em um projeto instalado com a 3.0.0, é preciso apagar `.zhinan/lock.json` e executar `install` de novo.
- **BREAKING**: a saída, inclusive com `--json`, deixa de informar fonte e commit.
- O aviso de troca de fonte, o suporte à configuração de SSH e a migração dos docs de `docs/standards/` deixam de existir.
- A versão do pacote e do kit passa a `3.1.0`. A CLI ainda não tem usuários, então as mudanças incompatíveis não geram versão maior.

Fora do escopo: dispensar o `git` na máquina (continua usado para comparar arquivos e verificar o projeto), fontes alternativas (fork, kit privado), consulta ao registry do npm e um comando para restaurar backups.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `cli-escopos`: o kit passa a vir do pacote; o lock muda de formato, sem ler o anterior; a cópia do original instalado é guardada; as exigências sobre fonte remota e SSH saem.
- `ciclo-de-vida-scopes`: `update` usa o kit do pacote; `diff` compara com a cópia local e funciona sem rede; `remove` descarta as cópias sem uso.

## Impact

- Código: `src/infra/` (`git-source`, `git`, `package-origin`), `src/domain/` (`source`, `origin`, `lock`, `records`), `src/app/` (`kit`, `install`, `update`, `diff`, `remove`) e `src/cli/` (`presenter`, `rich`, `main`).
- Pacote: `files` do `package.json`.
- Testes: os que montam um repositório git como fonte passam a injetar um diretório.
- Documentação: `README.md`, `CLAUDE.md` se citar a origem, e um ADR-003 que substitui o ADR-002 e revisa o ADR-001.
- Publicação: a tag git deixa de ser pré-requisito para a versão funcionar.
- Dependências: nenhuma nova.
