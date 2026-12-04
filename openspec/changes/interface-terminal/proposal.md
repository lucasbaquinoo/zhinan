# Proposal

## Why

A saída em texto simples funciona, mas escolher scopes e revisar planos e conflitos fica mais claro com uma interface guiada, sem prejudicar logs e CI.

## What Changes

- `zhinan` sem argumentos mostra a abertura com o uso.
- `install` sem scopes, em terminal, abre a seleção com marcação de dependências.
- Plano, conflito, progresso (bússola) e resultado com apresentação visual.
- `--plain`, `NO_COLOR`, detecção de terminal, largura estreita e alternativa ASCII.

Depende de `criar-cli-de-escopos`. As telas de status, atualização, remoção e diagnóstico dependem também de `ciclo-de-vida-scopes`.

Fora do escopo: banner com `figlet`, interface com `ink` e novos comportamentos de instalação.

## Capabilities

### New Capabilities

- `interface-terminal`: apresentação e interação da CLI no terminal, com degradação para texto simples.

### Modified Capabilities

Nenhuma. A seleção interativa acrescenta um caminho em terminal; sem terminal, `install` sem scopes continua sendo erro de uso.

## Impact

- Novo renderizador atrás da porta de apresentação.
- Nenhuma dependência de runtime nova (COD-008).
