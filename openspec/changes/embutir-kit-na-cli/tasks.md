# Tasks

## 1. Kit dentro do pacote

- [x] 1.1 Incluir o kit em `files` do `package.json` e criar teste que compara `npm pack --dry-run --json` com o `kit.json`; verificar que o teste passa e que `.claude/skills` não aparece
- [x] 1.2 Criar o leitor de diretório (`readFile`, `readTree`) com recusa de links simbólicos, limites e confinamento à raiz; verificar com testes de cada recusa e de caminho ausente
- [x] 1.3 Trocar `loadKit` para o leitor de diretório, com a raiz injetada por `run`; adaptar os testes que montam repositório git como fonte e verificar `list` e `claude` sem rede

## 2. Lock schema 2

- [x] 2.1 Gravar e ler somente o `schema` 2, removendo `source`, `ref` e `commit` de lock, registros e regras de renomeação e scopes superados, e recusar o `schema` 1 com a orientação de reinstalar; verificar com testes de lock inválido e de lock antigo
- [x] 2.2 Remover fonte e commit da saída em texto, na interface do terminal e em `--json`, e o aviso de troca de fonte; verificar pelos testes de CLI e de interface

## 3. Original instalado e diff

- [x] 3.1 Gravar `.zhinan/base/<hash>` em `install` e `update`, dentro da aplicação reversível; verificar com testes de instalação, falha no meio e link simbólico
- [x] 3.2 Fazer o `diff` usar somente a cópia, com erro quando ela faltar ou não conferir; verificar os cenários da spec, incluindo cópia adulterada
- [x] 3.3 Apagar cópias sem referência após `install`, `update` e `remove`; verificar com testes de remoção e de conteúdo compartilhado

## 4. Limpeza, documentação e versão

- [x] 4.1 Remover `git-source`, `source`, `origin`, `package-origin` e o tratamento de SSH, com seus testes; verificar que `npm run lint` e `npm test` passam e que não sobra referência
- [x] 4.2 Atualizar o `README.md` (instalação, `diff`, `.zhinan/`, publicação, reversão) e o texto de uso; verificar que não resta menção à busca no GitHub
- [x] 4.3 Escrever o ADR-003 e marcar o ADR-002 como substituído; verificar que o desvio de SEC-031 está marcado como "requer aprovação humana"
- [x] 4.4 Definir `3.1.0` em `package.json` e `kit.json`; verificar pelo teste de versões iguais

- [x] 4.5 Remover a migração dos docs de `docs/standards/` (exceção de destino, requisitos e testes); verificar que um lock com caminho em `docs/` é recusado

## 5. Integração

- [x] 5.1 Gerar o pacote com `npm pack`, instalá-lo em um diretório temporário e executar `install`, editar um arquivo, `diff`, `update` e `remove` sem rede

## Workflow follow-up

- Ao arquivar, ajustar o Purpose de `cli-escopos`, que ainda diz que o kit é hospedado em git.
- Publicar no npm somente com aprovação explícita.
