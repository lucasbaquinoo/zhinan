# Proposal

## Why

O `zn-release` só abre Pull Requests com o `gh`, o que exclui empresas que usam GitLab, inclusive em instância própria, ou que não permitem a ferramenta. Assim como no Jira, o agente deve usar o MCP quando houver e, sem ele, a API REST.

## What Changes

- Novo scope `git`, com o script `.claude/scripts/zn-git.mjs` e o config do usuário `.zhinan/git.json`, para GitHub e GitLab, incluindo instâncias próprias.
- O `zn-release` passa a abrir o PR ou MR pelo MCP do provedor ou, sem ele, pelo script.
- **BREAKING**: o `gh` deixa de ser usado pelos agentes; sem MCP, é preciso instalar o scope `git` e informar um token.
- `doctor` deixa de verificar o `gh`.
- A versão passa a `3.2.0`; a CLI ainda não tem usuários, então a quebra não gera versão maior.

Fora do escopo: ler ou comentar PRs e MRs, consultar CI, fazer merge, outros provedores (Bitbucket, Azure DevOps) e mudar o `git push`.

## Capabilities

### New Capabilities

- `integracao-git`: abertura de Pull Request (GitHub) e Merge Request (GitLab) pelo MCP ou pela REST API, com configuração local e segura.

### Modified Capabilities

- `cli-escopos`: `.zhinan/git.json` passa a ser um destino de configuração permitido.
- `ciclo-de-vida-scopes`: `doctor` não verifica mais o `gh`.

## Impact

- Kit: `kit.json`, novo script, modelo `claude/git.template.json`, `zn-release` e `/zn-ticket`.
- CLI: `src/domain/paths.js` e `src/app/doctor.js`.
- Documentação: `README.md`.
- Segurança: nova credencial com permissão de escrita em repositórios.
- Dependências: nenhuma nova.
