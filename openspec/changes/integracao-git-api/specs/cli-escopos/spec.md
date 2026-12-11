# Spec Delta

## MODIFIED Requirements

### Requirement: Destinos aceitos do manifesto
A CLI SHALL aceitar, do manifesto e do lock, somente destinos em `.zhinan/docs/`, `.claude/agents/`, `.claude/commands/` e `.claude/scripts/`, além dos arquivos de configuração `.zhinan/jira.json` e `.zhinan/git.json` declarados no manifesto. Qualquer outro destino MUST invalidar a operação inteira.

#### Scenario: Travessia de diretório
- **WHEN** o manifesto referencia caminho absoluto ou com `..`
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Destino sensível
- **WHEN** o manifesto referencia `.claude/settings.json`, `.git/hooks/`, `CLAUDE.md`, `.zhinan/lock.json`, `.zhinan/backup/`, `.zhinan/incoming/` ou outro caminho em `.zhinan/` fora de `.zhinan/docs/` e dos arquivos de configuração
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Docs no local antigo
- **WHEN** o manifesto ou o lock referencia `docs/standards`
- **THEN** a CLI termina com erro e não grava nada

#### Scenario: Configuração do git
- **WHEN** um scope declara `.zhinan/git.json` como arquivo de configuração
- **THEN** a CLI o aceita
