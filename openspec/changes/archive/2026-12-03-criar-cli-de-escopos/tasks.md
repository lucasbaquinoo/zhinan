# Tasks

## 1. Projeto e kit em `zhinan-kit/`

Todos os caminhos das tarefas são relativos a `zhinan-kit/`.

- [x] 1.1 Inicializar o git e o OpenSpec em `zhinan-kit/`, mover para `zhinan-kit/openspec/changes/` as três changes e criar a branch de feature (COD-040); verificar que `openspec validate --changes --strict` passa de dentro da pasta e que a raiz antiga não lista changes
- [x] 1.2 Copiar `docs/standards/`, `.claude/agents/`, `.claude/commands/ticket.md`, `CLAUDE.md` e `zhinan-cli-install-ux.md` (para `docs/design/`); verificar que os originais não mudaram
- [x] 1.3 Criar `package.json` (ESM, Node 20.12+, `bin` `zhinan`, sem dependências), `.gitignore` e `bin/`, `src/`, `test/`; verificar que `npm test` executa o `node --test`
- [x] 1.4 Renomear as cópias de agentes e comando para `zn-*`, ajustando `name:`, referências e o `CLAUDE.md` copiado; verificar com teste que todo agente citado pelo comando existe
- [x] 1.5 Criar `kit.json` e os fragmentos `claude/docs.md` e `claude/commands.md` (citando `/zn-ticket`); verificar com teste que todo caminho declarado existe e que nada gerado pelo OpenSpec é distribuído

## 2. Domínio

- [x] 2.1 Validar o manifesto com erros tipados; verificar com testes de `schema`, `version`, `onConflict` e `type` inválidos
- [x] 2.2 Resolver dependências; verificar com testes de transitividade, scope inexistente e ciclo
- [x] 2.3 Implementar as regras de destino; verificar com testes de `..`, absolutos, `.claude/settings.json`, `.git/`, `.zhinan/` e `CLAUDE.md`
- [x] 2.4 Classificar estados e montar o plano; verificar com um teste por estado, incluindo preexistente e apagado
- [x] 2.5 Aplicar a política de conflito; verificar com testes de precedência e de `ask` sem terminal
- [x] 2.6 Compor, localizar e substituir o bloco do `CLAUDE.md`; verificar com testes de ausência, inserção, recomposição, edição, marcadores inconsistentes e preservação byte a byte
- [x] 2.7 Definir e validar o lockfile; verificar com testes de leitura, gravação, corrupção e caminho não permitido

## 3. Fonte git

- [x] 3.1 Validar `--source` e `--ref` e remover credenciais; verificar com testes de `-`, `ext::`, branch e URL com senha
- [x] 3.2 Obter sem checkout, com timeout, sem prompt e com limpeza; verificar sobre repositórios locais criados pelo teste (tag, hash, ref inexistente, `git` ausente, timeout simulado)
- [x] 3.3 Ler arquivos com rejeição de links e limites, sanitizando textos exibidos; verificar com um teste por rejeição

## 4. Destino

- [x] 4.1 Detectar links simbólicos e árvore git suja; verificar com testes de link em arquivo, diretório, `.zhinan/` e `CLAUDE.md`, árvore suja e destino sem git
- [x] 4.2 Aplicar com backup, `incoming`, `.gitignore` e lock por último; verificar cada decisão em diretório temporário
- [x] 4.3 Restaurar em caso de falha; verificar com falha injetada no meio da aplicação

## 5. Linha de comando

- [x] 5.1 Implementar `list` e `claude [scope...]`, com erros sem stack trace; verificar executando o binário
- [x] 5.2 Implementar `install` com plano, confirmação, `--plan`, `--yes` e `--allow-dirty`; verificar os cenários correspondentes
- [x] 5.3 Implementar `--on-conflict` e a pergunta por arquivo com diff; verificar com entrada simulada
- [x] 5.4 Implementar `--json`; verificar que o stdout é JSON válido e que exige `--yes` ou `--plan`
- [x] 5.5 Implementar `status`; verificar scopes intacto, editado, mantido, não instalado e projeto sem lock

## 6. Documentação e verificação final

- [x] 6.1 Escrever o `README.md` (comandos, scopes, estados, conflitos, `.zhinan/`, pré-requisitos, confiança na fonte); verificar executando os exemplos contra um repositório local
- [x] 6.2 Registrar ADR em `docs/adr/` sobre fonte git, lockfile e ausência de dependências (ARQ-008); verificar que segue o modelo e não entra no scope `docs`
- [x] 6.3 Preencher os comandos de build, lint e teste no `CLAUDE.md` de `zhinan-kit/`, sem alterar o fragmento distribuído; verificar executando cada um
- [x] 6.4 Testar em um projeto fictício que já tenha `.claude/agents/`, `docs/standards/` e `CLAUDE.md`; verificar que nada se perde
- [x] 6.5 Conferir a matriz cenário → teste (COD-020) e rodar a suíte; verificar que não há cenário sem teste nem teste ignorado

## Workflow follow-up

- Depois da tarefa 1.1, continuar a implementação a partir de `zhinan-kit/`.
- Considerar dividir a entrega em PRs sequenciais por grupo de tarefas (COD-042).
- Criar remoto, fazer push, criar tag e publicar somente com aprovação explícita.
