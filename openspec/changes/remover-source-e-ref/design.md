# Design

## Context

Hoje `main.js` exige `--source` e `--ref`; `update` e `diff` recuperam a fonte do lock (`lockSource`). O pacote publicado traz só `bin` e `src`, além do `package.json`, que já declara `repository.url` e `version`. Na 1.0.0, a tag `v1.0.0` aponta para o mesmo commit publicado no npm. Os testes usam repositórios locais como fonte, inclusive chamando o binário em subprocesso. Ver proposal.md.

## Goals / Non-Goals

**Goals:**
- Uma única origem, derivada do próprio pacote.
- Manter os testes sem rede (COD-024) e sem abrir um desvio de origem ao usuário.

**Non-Goals:**
- Verificar o pacote contra o registry ou fixar o commit dentro do pacote.
- Mudar o formato ou o `schema` do lock.

## Decisions

### Origem derivada do `package.json`
`source` é `repository.url` sem o prefixo `git+`; `ref` é `v` + `version`. A derivação é uma função pura no domínio; a leitura do arquivo fica na borda (ARQ-001, ARQ-002). A origem ainda passa por `parseSource` e `parseRef`.
Alternativas: constantes no código (duplicam a versão e podem divergir); consultar o npm (rede e superfície extra sem ganho, pois o `npx` já resolve a versão).

### Injeção somente por código
`run(argv, context)` recebe a origem em `context`; o binário passa sempre a do pacote. Os testes de subprocesso usam um executável auxiliar em `test/support/` que chama `run` com a fonte local.
Alternativas: variável de ambiente ou opção oculta. Rejeitadas porque permitiriam trocar o conteúdo que instrui agentes com Bash a partir do ambiente (SEC-010, SEC-031).

### Recusa explícita das opções antigas
A borda detecta `--source` e `--ref` antes do `parseArgs` e responde com mensagem própria, sem repetir o valor (SEC-025). O erro genérico de opção desconhecida não orientaria quem tem scripts com a forma antiga.

### `diff` mantém a leitura pelo lock
Para comparar com a versão instalada é preciso o commit gravado, que pode ser de uma fonte antiga. O lock continua validado como entrada externa e a fonte passa por `parseSource`. `lockSource` e a mensagem de "fontes diferentes" deixam de existir.

### Versão
Remover opções é incompatível (ARQ-003): `2.0.0` em `package.json` e `kit.json`, com um teste que exige que sejam iguais.

### Registro da decisão
Um ADR-002 revisa o ADR-001: o git continua sendo o transporte, mas origem e versão passam a ser fixas na CLI (ARQ-008). Requer aprovação humana.

### Desvio de SEC-031 na documentação
O README recomendará `npx zhinan@latest`, apesar de "evite `latest`". Justificativa: sem o sufixo, o `npx` pode usar uma cópia antiga; o lock registra tag e commit, e o plano é exibido antes de aplicar. Para repetir uma instalação, documentar `npx zhinan@X.Y.Z`. **Requer aprovação humana.**

## Risks / Trade-offs

- [Publicação sem a tag correspondente quebra `list`, `claude`, `install` e `update`] → criar e enviar a tag antes de `npm publish`; o erro informa a tag esperada.
- [Tag movida muda o conteúdo de uma versão já publicada, sem opção de pedir o hash] → proteger as tags `v*` no repositório; o lock guarda o commit.
- [Conteúdo do kit não pode ser testado a partir de um clone] → testes com fonte injetada; validação manual só após a tag.
- [CLI antiga em cache ou instalada globalmente faz downgrade no `update`] → o plano mostra a transição de versões; o README recomenda `@latest`.
- [`diff` de projeto instalado de fonte inacessível ou que exigia token falha, sem opção de trocar a fonte] → executar `update`, que migra para a fonte oficial.
- [Quem usa fork ou kit privado perde o suporte] → permanecer em `zhinan@1.0.0`.

## Migration Plan

1. Entregar a 2.0.0, criar a tag `v2.0.0` e só então publicar no npm, ambos com aprovação explícita.
2. Projetos existentes: `npx zhinan@latest update`.
3. Reversão: `npx zhinan@1.0.0` continua disponível com `--source` e `--ref`; o lock não muda de formato.
