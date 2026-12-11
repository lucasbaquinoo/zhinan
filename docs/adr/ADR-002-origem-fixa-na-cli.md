# ADR-002: Origem e versão do kit fixas na CLI

- **Status:** substituída pelo [ADR-003](ADR-003-kit-incluido-no-pacote.md). Havia sido aceita em 2026-12-07, incluindo o desvio de SEC-031
- **Data:** 2026-12-05
- **Decisores:** a definir
- **Ticket:** sem ticket; change `remover-source-e-ref`

## Contexto
O ADR-001 definiu o git como fonte, com repositório e versão informados em
`--source` e `--ref`. No uso comum a fonte é sempre o repositório oficial, na
versão que corresponde à CLI, e essa versão já é escolhida no npm.

## Opções consideradas
1. **Origem derivada do `package.json`, sem opções** — Prós: comando curto, uma
   única origem para conteúdo que instrui agentes, nenhuma consulta extra.
   Contras: sem fork, kit privado, clone local ou commit específico; mudar o kit
   exige publicar a CLI.
2. **Mesmo padrão, mantendo `--source` e `--ref` opcionais** — Prós: preserva os
   casos acima. Contras: duas formas de uso para manter e uma origem alterável.
3. **CLI consulta o registry do npm** (`--ref latest`) — Contras: rede e
   superfície extra sem ganho, pois o `npx` já resolve a versão.
4. **Não fazer nada** — as duas opções continuam obrigatórias.

## Decisão
Opção 1. A fonte é `repository.url` do pacote e a referência é a tag
`v<version>`. O git continua sendo o transporte, e o lock mantém o formato. A
origem só é substituível por código, para os testes.

O README recomenda `npx zhinan@latest`, desvio de SEC-031 (**requer aprovação
humana**): sem o sufixo o `npx` pode usar uma cópia antiga; o lock registra tag
e commit, o plano é exibido antes de aplicar e `@X.Y.Z` está documentado.

## Consequências
- Positivas: instalação sem parâmetros; nenhum argumento, variável da CLI ou
  arquivo do projeto troca a origem.
- Negativas / dívidas assumidas: perde-se a vantagem do ADR-001 de atualizar o
  kit sem publicar a CLI; fork e kit privado ficam sem suporte.
- Riscos e como mitigá-los: versão publicada sem tag (criar a tag antes do
  `npm publish`); tag movida (proteger tags `v*`; o lock guarda o commit); a
  configuração do git do usuário, inclusive por variáveis `GIT_CONFIG_*`, ainda
  pode reescrever URLs, como em qualquer uso do git.

## Regras relacionadas
ARQ-001, ARQ-003, ARQ-004, ARQ-008, SEC-010, SEC-025, SEC-031 (desvio na
documentação), COD-024.

## Revisão
Reavaliar se surgir demanda por fork ou kit privado, ou se publicar a CLI a cada
mudança do kit se tornar um obstáculo.
