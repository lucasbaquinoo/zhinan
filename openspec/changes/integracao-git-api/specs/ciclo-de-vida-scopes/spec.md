# Spec Delta

## MODIFIED Requirements

### Requirement: Diagnóstico do ambiente
`doctor` SHALL informar a presença e a versão de `git` e `openspec`, sem exibir tokens. O código MUST ser diferente de zero somente se faltar o `git`.

#### Scenario: Ferramenta opcional ausente
- **WHEN** o `openspec` não está instalado
- **THEN** a CLI mostra um aviso e termina com código zero

#### Scenario: git ausente
- **WHEN** o `git` não está instalado
- **THEN** a CLI aponta a falta e termina com erro
