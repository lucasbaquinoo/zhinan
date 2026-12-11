# Design

## Context

Ver proposal.md. A integração com o Jira já resolve o mesmo problema: um script sem dependências em `.claude/scripts/`, um config do usuário em `.zhinan/` criado pela CLI e instruções no agente para preferir o MCP. Duas diferenças: `paths.js` aceita um único destino de config (`USER_CONFIG_PATH`), e o repositório de destino precisa ser descoberto. Hoje só o `zn-release` fala com o GitHub, por `gh pr create`.

## Goals / Non-Goals

**Goals:**
- Um mesmo comando para o agente, qualquer que seja o provedor.
- O token nunca sai para um host que não esteja no config (SEC-010, SEC-020).

**Non-Goals:**
- Compartilhar código entre `zn-git.mjs` e `zn-jira.mjs`.
- Suporte próprio a proxy ou certificados além do que o Node oferece.

## Decisions

### Um script e um config, com `provider`
`zn-git.mjs` com um adaptador por provedor (caminhos, cabeçalhos, formato de corpo e de resposta) sobre um transporte comum.
Alternativa: um script por provedor. Duplicaria transporte, validação e instruções do agente.

### Script autossuficiente
O transporte segue o de `zn-jira.mjs` (redirecionamento manual, mesmo host, tempo limite, erros sem corpo), mas é copiado. Cada script é instalado por um scope independente; um módulo comum exigiria um arquivo compartilhado e mexer na integração do Jira (ARQ-008).

### URL da instância no config, API derivada
O usuário informa o endereço que usa no navegador.

| Provedor | URL | API |
|---|---|---|
| github | `https://github.com` | `https://api.github.com` |
| github | `https://host` | `https://host/api/v3` |
| gitlab | `https://host[/sub]` | `https://host[/sub]/api/v4` |

Autenticação: `Authorization: Bearer` no GitHub e `PRIVATE-TOKEN` no GitLab. O provedor é explícito: um host próprio não permite deduzi-lo.

### Do remote só vem o caminho
O script lê `git remote get-url origin` sem shell (SEC-012), usa apenas o caminho, retira o subcaminho da instância e o `.git`, e valida os segmentos antes de montar a URL, codificados. O campo `repository` tem precedência. Assim um remote adulterado muda no máximo o projeto, nunca o host que recebe o token.

### Interface do script
```
zn-git.mjs find   --head <branch> --base <branch>
zn-git.mjs create --head <branch> --base <branch> [--draft]   # stdin: título, linha em branco, descrição
```
Título e descrição vão pelo stdin para não aparecerem na linha de comando. `create` chama `find` antes, o que torna a repetição segura (ARQ-005); não há retry automático de escrita. No GitLab, rascunho é o prefixo `Draft: ` no título.

### Escolha do MCP
O agente identifica o provedor pelo remote e usa `mcp__github__*` ou `mcp__gitlab__*` correspondente. Se não houver como saber, ou o MCP não acessar o repositório, usa o script. Falha na criação não troca de caminho, para não duplicar.

### Destinos de config como lista fixa
`USER_CONFIG_PATH` vira uma lista com os dois caminhos. Continua fixa na CLI, sem padrão ou curinga (SEC-010).

### `doctor` sem `gh`
Nada mais depende dele.

### Versão
`3.2.0`, apesar de o `gh` deixar de ser usado: não há usuários. Desvio de ARQ-003, como na 3.1.0. **Requer aprovação humana.**

## Risks / Trade-offs

- [Token com escrita em repositórios, em texto puro] → arquivo `0600` e ignorado pelo git, preferência pela variável de ambiente, README recomenda o menor privilégio: fine-grained token com "Pull requests: write" no GitHub; no GitLab, token granular (19.2+) com Merge Request Read e Create e, sem ele, token de projeto com escopo `api`.
- [CA interna no GitLab próprio] → erro que indica `NODE_EXTRA_CA_CERTS`.
- [Proxy corporativo: o `fetch` do Node não usa `HTTPS_PROXY` por padrão] → documentar `NODE_USE_ENV_PROXY=1`, disponível só em versões recentes do Node; sem ela, usar o MCP.
- [Plano do GitHub sem suporte a rascunho em repositório privado] → o erro da API vira mensagem que sugere criar sem `--draft`.
- [Instruções do agente não são garantia de escolha do MCP certo] → o script valida tudo por conta própria.

## Migration Plan

1. Publicar a 3.2.0, com aprovação explícita.
2. Projetos: `npx zhinan@latest update` e, sem MCP, `npx zhinan@latest install git` e preencher `.zhinan/git.json`.
3. Reversão: `npx zhinan@3.1.0 update`; `.zhinan/git.json` permanece, sem efeito.
