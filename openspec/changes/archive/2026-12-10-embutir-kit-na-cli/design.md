# Design

## Context

`loadKit` obtém o kit por `withKitSource`, que faz `git fetch` raso da tag em um repositório temporário e entrega um leitor com `readFile` e `readTree`. O restante da aplicação depende só desse leitor, além de `source`, `ref` e `commit`, que vão para o lock e para a saída. O lock (`schema` 1) exige `commit` por scope, e `diff` o usa para buscar o original. O pacote publica só `bin` e `src`. Ver proposal.md.

## Goals / Non-Goals

**Goals:**
- Nenhum acesso à rede em nenhum comando da CLI (o `doctor` continua consultando o `gh`).
- `diff` funcionando com qualquer versão da CLI sobre instalações novas.

**Non-Goals:**
- Remover o `git` como pré-requisito: `diff --no-index` e a checagem do projeto continuam.
- Ler ou migrar instalações da 3.0.0: a CLI não tem usuários.

## Decisions

### Leitor de diretório no lugar da fonte git
Um leitor em `src/infra/` com a mesma interface (`readFile`, `readTree`), lendo a raiz do pacote. Mantém as validações atuais: recusa de links simbólicos e itens não regulares, limites de quantidade e tamanho, e caminhos confinados à raiz (SEC-010, SEC-014). `source.js`, `origin.js`, `git-source.js` e o tratamento de SSH em `git.js` saem.
Alternativa: gerar um módulo JS com o conteúdo embutido na publicação. Rejeitada por exigir um passo de build que o projeto não tem (ARQ-008).

### Raiz do kit injetada só por código
`run(argv, context)` recebe o diretório do kit; o binário passa sempre a raiz do pacote. Sem opção ou variável de ambiente, como já é hoje com a origem (SEC-010, SEC-031).

### `files` do `package.json` lista o kit
`bin`, `src`, `kit.json`, `claude`, `docs/standards`, `.claude/agents`, `.claude/commands`, `.claude/scripts`. Um teste compara a saída de `npm pack --dry-run --json` com os caminhos declarados no `kit.json`, para que um scope novo não fique de fora e `.claude/skills` não vaze.

### Cópias endereçadas por conteúdo
`.zhinan/base/<hex do sha256>`. O nome é o próprio hash, então arquivos compartilhados, renomeações de maiúsculas e versões diferentes por scope não precisam de tratamento especial, e a conferência é direta.
Alternativa: espelhar os caminhos em `.zhinan/base/<caminho>`. Mais legível, mas colide em sistemas sem distinção de maiúsculas e precisa acompanhar renomeações.
As cópias são gravadas junto da mesma aplicação reversível dos demais arquivos. As sem referência são apagadas somente depois de o lock novo estar gravado.

### `diff` usa somente a cópia
Sem cópia válida, o comando falha informando o arquivo e a versão instalada.
Alternativa: procurar o conteúdo no pacote quando o hash conferir. Só serviria para instalações antigas, que não são suportadas (ARQ-008).

### Lock `schema` 2, sem leitura do anterior
Saem `source`, `ref` e `commit`; fica `version` no scope e, no registro, somente quando difere. O `schema` 1 é recusado com a orientação de apagar o lock e reinstalar. O lock continua validado como entrada não confiável.
Alternativas: ler e converter o `schema` 1 (código e testes para um público que não existe); manter o `schema` 1 com valores fictícios de commit (grava informação falsa em um contrato, ARQ-003).

### Regras que dependiam de `source`
`findRenamed` e `supersededScopes` ignoram scopes de outra fonte. Com uma única origem, a condição é removida.

### Sem a migração de `docs/`
Os destinos legados só eram aceitos no lock `schema` 1, que não é mais lido. A exceção em `paths.js`, os requisitos e os testes de migração saem (ARQ-008, SEC-010).

### Versão e ADR
A versão passa a `3.1.0`, e não a `4.0.0`, apesar da mudança incompatível no lock e na saída `--json`: a CLI não tem usuários. Desvio de ARQ-003, decidido pelo responsável. Um ADR-003 substitui o ADR-002 (ARQ-008). O desvio de SEC-031 aprovado no ADR-002 (`npx zhinan@latest` no README) permanece, agora com o lock registrando só a versão. Aprovado pelo responsável em 2026-12-10.

## Risks / Trade-offs

- [Mudar o kit exige publicar no npm] → já é assim desde a 2.0.0.
- [Arquivo do kit fora de `files` quebra a versão publicada] → teste do conteúdo do pacote.
- [Projeto instalado com a 3.0.0 deixa de funcionar com a CLI nova, e vice-versa] → a mensagem orienta apagar `.zhinan/lock.json` e rodar `install`. O lock é local e não versionado; arquivos editados aparecem como conflito e não são sobrescritos.
- [Perde-se o commit como rastro da instalação] → a versão publicada no npm é imutável e identifica o conteúdo.
- [`.zhinan/base/` ocupa espaço] → só texto pequeno, limpo a cada aplicação e fora do git.

## Migration Plan

1. Entregar a 3.1.0 e publicar no npm, com aprovação explícita.
2. Projetos instalados com a 3.0.0: apagar `.zhinan/lock.json` e executar `npx zhinan@latest install` com os scopes desejados; `--on-conflict=backup` substitui os arquivos que diferirem.
3. Reversão: apagar `.zhinan/lock.json` e executar `npx zhinan@3.0.0 install`.
