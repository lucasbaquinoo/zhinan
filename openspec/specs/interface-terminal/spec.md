# interface-terminal Specification

## Purpose

Define a apresentação guiada da CLI no terminal e sua degradação para texto simples em logs, CI e terminais limitados.

## Requirements

### Requirement: Abertura
Executada sem argumentos, a CLI SHALL mostrar a abertura e o uso dos comandos. O banner MUST aparecer somente nesse caso e em `install`.

#### Scenario: Sem argumentos
- **WHEN** o usuário executa `zhinan`
- **THEN** a abertura e o uso são exibidos, com código zero

#### Scenario: Outros comandos
- **WHEN** o usuário executa `status`
- **THEN** nenhum banner é exibido

### Requirement: Seleção de scopes
`install` sem scopes em um terminal interativo SHALL permitir marcar scopes com o teclado. Marcar um scope MUST marcar suas dependências, indicando que entraram por dependência.

#### Scenario: Marcação com dependências
- **WHEN** o usuário marca `commands`
- **THEN** `agents` e `docs` ficam marcados com a indicação de dependência

#### Scenario: Cancelamento
- **WHEN** o usuário cancela com Esc ou Ctrl+C
- **THEN** nada é alterado e o terminal volta ao estado normal

#### Scenario: Sem terminal
- **WHEN** não há terminal e nenhum scope é informado
- **THEN** a CLI termina com erro de uso

### Requirement: Telas de plano, conflito e resultado
Em terminal compatível, a CLI SHALL apresentar o plano com cada arquivo afetado, o conflito com suas opções e o resultado com totais calculados e como desfazer.

#### Scenario: Plano com conflitos
- **WHEN** o plano tem conflitos
- **THEN** cada arquivo em conflito é listado e há as opções continuar, resolver e cancelar

#### Scenario: Resultado antes de existir remove
- **WHEN** o comando `remove` não está disponível
- **THEN** o resultado indica o backup e não sugere `remove`

### Requirement: Progresso
Durante a aplicação em terminal interativo, a CLI SHALL indicar o scope em andamento com a agulha animada e marcar cada scope concluído.

#### Scenario: Falha durante o progresso
- **WHEN** a aplicação falha
- **THEN** a animação é encerrada, o cursor é restaurado e o erro é exibido

### Requirement: Saída simples
Sem terminal ou com `--plain`, a CLI MUST emitir texto sem cor, desenho ou animação. Com `NO_COLOR` definido, MUST NOT emitir cor.

#### Scenario: Redirecionamento
- **WHEN** a saída é redirecionada
- **THEN** não há sequências de escape

#### Scenario: NO_COLOR
- **WHEN** `NO_COLOR` está definido em um terminal
- **THEN** a interface aparece sem cores

#### Scenario: Saída de dados
- **WHEN** o usuário usa `--json` ou `claude`
- **THEN** o stdout não contém elementos da interface

### Requirement: Terminais limitados
Abaixo de 60 colunas a CLI SHALL usar banner de uma linha. Sem suporte a Unicode, SHALL usar equivalentes ASCII. Caracteres de largura dupla MUST ficar fora das caixas.

#### Scenario: Terminal estreito
- **WHEN** o terminal tem 40 colunas
- **THEN** o banner ocupa uma linha

#### Scenario: Sem Unicode
- **WHEN** o ambiente não indica suporte a Unicode
- **THEN** caixas, marcas e setas usam somente ASCII

### Requirement: Versões no resultado parcial
O resultado de `update` SHALL mostrar transição de versão somente para os scopes que a execução atualizou.

#### Scenario: claude-md fora da atualização
- **WHEN** um `update` parcial apenas recompõe o bloco
- **THEN** `claude-md` não aparece como novo nem com versão nova
