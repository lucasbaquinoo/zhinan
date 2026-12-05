## ADDED Requirements

### Requirement: Versões no resultado parcial
O resultado de `update` SHALL mostrar transição de versão somente para os scopes que a execução atualizou.

#### Scenario: claude-md fora da atualização
- **WHEN** um `update` parcial apenas recompõe o bloco
- **THEN** `claude-md` não aparece como novo nem com versão nova
