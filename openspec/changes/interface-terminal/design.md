# Design

## Context

`criar-cli-de-escopos` deixa uma porta de apresentação com renderizador de texto simples. As telas de referência estão na seção 4 de `zhinan-cli-install-ux.md`. Comportamento em `specs/interface-terminal/spec.md`.

## Goals / Non-Goals

**Goals:** interface guiada sem tocar no domínio; texto simples como caminho sempre disponível.

**Non-Goals:** novas regras de instalação; temas; suporte a mouse.

## Decisions

### Renderizadores atrás de uma porta
Um renderizador rico e um simples, escolhidos na borda a partir de terminal, `--plain`, `NO_COLOR`, largura e locale (ARQ-001, ARQ-002).

### Sem bibliotecas
`util.styleText`, `readline` com eventos de tecla e sequências ANSI cobrem seleção, caixas e agulha. Alternativa: `@clack/prompts`, `ora` e `boxen`, que reduzem código, mas somam dependências e não reproduzem as telas sem ajustes (COD-008, SEC-030). Reavaliar se a manutenção do menu crescer.

### Detecção de Unicode
`UTF-8` em `LC_ALL`, `LC_CTYPE` ou `LANG`; na dúvida, ASCII.

### Conteúdo calculado
Contagens e nomes vêm do plano, não das telas de exemplo, que citam um `/init` inexistente. Agentes e comandos aparecem com o prefixo `zn-`.

### Restauração do terminal
Modo raw e cursor são restaurados em saída normal, erro e sinais.

## Ameaças e mitigações

Textos vindos do kit (descrições, caminhos) têm caracteres de controle removidos antes de entrar nas telas (SEC-010).

## Risks / Trade-offs

- Código próprio de terminal é sensível a diferenças entre emuladores → testes de renderização com largura e ambiente fixos e verificação manual.
- Larguras ambíguas de símbolos Unicode podem desalinhar caixas → alternativa ASCII por `--plain`.

## Open Questions

Nenhuma.
