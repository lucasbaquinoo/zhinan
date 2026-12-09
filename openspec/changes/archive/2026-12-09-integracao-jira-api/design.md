# Design

## Context

Motivação e escopo: ver `proposal.md`. Requisitos: ver `specs/`.

Estado atual relevante:

- `kit.json` declara `paths` como textos. Origem e destino são o mesmo caminho relativo, e `ALLOWED_ROOTS` (`src/domain/paths.js`) só aceita `docs`, `.claude/agents` e `.claude/commands`. `.zhinan` está em `FORBIDDEN_SEGMENTS` para a fonte não escrever no estado da CLI (SEC-010).
- `applyChanges` (`src/infra/apply.js`) prepara, faz backup, grava com rename e restaura em caso de falha. Hoje cria `.zhinan/.gitignore` (`backup/`, `incoming/`, `tmp-*/`) e sai cedo quando não há mudanças.
- O `CLAUDE.md` já tem edição cirúrgica por marcadores (`src/domain/claude-block.js`), que serve de modelo para editar o `.gitignore` sem tocar no resto.
- `zn-analista` não tem `Bash`. `zn-release` tem.
- Em um clone novo, `.zhinan/` não existe, porque passa a ser ignorada inteira, inclusive o `lock.json`.

## Goals / Non-Goals

**Goals:**
- O token do Jira nunca entra no git, no prompt do modelo, em logs nem em mensagens de erro (SEC-020, SEC-021, SEC-024, SEC-025).
- Manter a allowlist de destinos o mais estreita possível: só o que é novo passa a ser permitido em `.zhinan/` (SEC-010).
- Sem dependências novas no script: Node ≥ 20 e `fetch` nativo (SEC-030).

**Non-Goals:**
- Não reescrever o motor de plano/aplicação nem mudar o formato do lock além do necessário.
- Não gerenciar o conteúdo do config do Jira depois de criado.
- Não suportar OAuth, JQL, criação de tickets nem anexos.
- Não oferecer um comando de verificação de credenciais (`--check`) nesta versão.

## Decisions

### D1. O script helper é o único caminho de acesso à API
`.claude/scripts/zn-jira.mjs` (versionado, gerenciado pela CLI como qualquer arquivo do kit). Os agentes só falam com o Jira por ele quando o MCP está desligado.

- Alternativa descartada: `curl` nos agentes. O token passaria pela linha de comando e pelo contexto do modelo, e a validação de URL se repetiria em cada agente.
- Alternativa descartada: só a infraestrutura. Entregaria um config sem consumidor.

### D2. REST v2 para Cloud e Server/Data Center
O script usa `/rest/api/2/...` nos dois modos. A v3 do Cloud exige ADF em descrição e comentário, o que complicaria `comment` e `get` sem benefício. A v2 devolve e aceita texto simples nos dois produtos.

- Risco: se a Atlassian descontinuar a v2 no Cloud, o script precisa de um adaptador. Mitigação: isolar a montagem do caminho e do corpo em uma função, para trocar a versão em um ponto.

### D3. Autenticação por modo explícito
`auth: "basic"` (Cloud) monta `Basic base64(email:token)`. `auth: "bearer"` (Server/DC com PAT) monta `Bearer token`. Não há detecção automática pela URL, porque domínios próprios em Cloud e Server/DC são indistinguíveis.

### D4. Token: `JIRA_API_TOKEN` antes do config
Segue SEC-020 (preferir ambiente). O config guarda o token apenas como alternativa de conveniência, por pedido do usuário. O script lê o token em memória e nunca o repassa a processos filhos nem à linha de comando.

### D5. Entrada pelo stdin, saída em JSON
`comment` lê o texto do stdin (`... comment PROJ-123 < texto`), para não aparecer na lista de processos nem em histórico de shell. O stdout é sempre um único JSON. Erros vão para o stderr, em linha única, com código HTTP e descrição genérica, sem corpo da resposta (SEC-025).

### D6. Transporte restrito
`new URL(base)` com `protocol === 'https:'`. `fetch` com `redirect: 'manual'`: segue no máximo 3 redirecionamentos para o mesmo host e descarta a credencial se o host mudar. `AbortSignal.timeout(15000)`. O identificador do ticket é validado contra `^[A-Z][A-Z0-9_]+-\d+$` antes de entrar no caminho (SEC-011, injeção de caminho).

### D7. Manifesto com origem e destino distintos
`paths` passa a aceitar, além de textos, objetos `{ "from": "docs/standards", "to": ".zhinan/docs/standards" }`. Texto continua significando origem = destino, então os scopes atuais não mudam.

- Alternativa descartada: mover o fonte do kit para `.zhinan/docs/` no repositório. O `.gitignore` do próprio kit ignora `.zhinan/`, e o fonte oficial ficaria fora do git.

### D8. Arquivo de configuração do usuário como campo próprio do scope
O scope `jira` declara `"userConfig": { "from": "claude/jira.template.json", "to": ".zhinan/jira.json" }`. Esse arquivo:

- é criado só se o destino não existir, com modo `0600` (sem efeito no Windows, com aviso);
- não entra em `records` do lock, então `status`, `diff`, `update` e `remove` não o veem;
- tem o modelo validado na leitura do kit: só valores fictícios óbvios, sem segredo (SEC-021).

Alternativa descartada: registrá-lo como gerenciado e depender de "editado é preservado". O primeiro `update` com o usuário tendo apagado o arquivo, ou um `remove`, ainda poderia afetá-lo, e o `status` mostraria o scope sempre como editado.

### D9. Allowlist de destinos, com exceções cirúrgicas
`ALLOWED_ROOTS` passa a ser `.zhinan/docs`, `.claude/agents`, `.claude/commands` e `.claude/scripts`. `assertNotSensitive` ganha exceção apenas para o prefixo `.zhinan/docs/` e para o destino exato `.zhinan/jira.json`, este só via `userConfig`. `lock.json`, `backup/` e `incoming/` continuam proibidos. `docs/` sai da lista.

Lock de versões anteriores referencia `docs/standards/...`. Para não ser rejeitado como "caminho não permitido", a leitura do lock aceita o prefixo `docs/` como legado, e esses caminhos só podem ser retirados ou mantidos, nunca gravados.

### D10. `.gitignore` da raiz: uma escrita a mais no mesmo plano
Uma função pura, ao lado de `claude-block.js`, calcula o novo conteúdo: detecta `.zhinan`, `.zhinan/`, `/.zhinan` e `/.zhinan/` como já presentes, acrescenta a linha ao final preservando os bytes existentes e o fim de linha dominante (se o arquivo não termina em quebra, uma é inserida antes; a linha nova sempre termina com quebra), e cria o arquivo se não existir. O resultado entra como uma escrita normal em `applyChanges`, então herda backup, plano e restauração. A verificação de links simbólicos existente cobre o `.gitignore`.

Ajuste no motor: `applyChanges` sai cedo quando não há mudanças, e hoje o `.zhinan/.gitignore` é anexado só depois disso. A escrita do `.gitignore` da raiz entra antes dessa saída, para uma reinstalação sem diferenças ainda corrigir um `.gitignore` que o usuário tenha editado. O `.zhinan/.gitignore` interno permanece, como defesa em profundidade.

`remove` não retira a linha do `.gitignore`, já que a pasta continua existindo com o lock e o config.

### D11. Agentes e padrões ausentes
`zn-analista`, `zn-arquiteto`, `zn-dev`, `zn-revisor` e `zn-release` começam verificando `.zhinan/docs/standards/README.md`. Se não existir, param e indicam `zhinan install docs`. O `zn-ticket` repassa o mesmo aviso ao usuário.

### D12. Permissão de `Bash` restrita ao script
`zn-analista` recebe `Bash(node .claude/scripts/zn-jira.mjs:*)` no campo `tools`. A CLI não pode escrever `settings.json` (proibido por SEC-010), então a restrição vive só no agente.

**Resultado da verificação (2026-12-08, Claude Code 2.1.339): o padrão não é aplicado.** Em um projeto descartável, um subagente com `tools: Read, Bash(node .claude/scripts/zn-jira.mjs:*)` executou `touch`, comando que a sessão autorizava (`--allowedTools 'Bash(touch:*)'`), e o arquivo foi criado. O campo `tools` libera a ferramenta `Bash` inteira; o que limita os comandos são as permissões da sessão.

Por isso a restrição é feita por um hook `PreToolUse` no frontmatter do `zn-analista`, que chama `.claude/scripts/zn-bash-guard.mjs` (scope `agents`). Só passam `get` e `transitions` com um ID válido, sem nada antes ou depois (SEC-011). Falha ao executar o guard também bloqueia (`|| exit 2`).

Verificado em 2026-12-09: com o hook, a leitura passou e `touch`, sozinho ou encadeado, foi bloqueado. O teste usou a definição do agente via `--agents`.

Limitação: o Claude Code ignora hooks de agentes do projeto em pasta não confiável. Nesse caso a restrição volta a ser só instrução do prompt, que também manda tratar o conteúdo do ticket como dado.

## Risks / Trade-offs

- [Padrões não versionados: agentes e `CLAUDE.md` apontam para `.zhinan/docs/`, que só existe em quem instalou] → D11 faz os agentes pararem com instrução clara; o README documenta `zhinan install docs` como passo de onboarding. Decisão do usuário, requer aprovação humana como desvio de COD-001/ARQ de rastreabilidade se algum padrão exigir os docs no repositório.
- [`lock.json` por máquina: `status` e `update` divergem entre desenvolvedores] → aceito; cada pessoa atualiza o seu.
- [Restrição `Bash(...)` no campo `tools` pode não ser aplicada pela versão do Claude Code] → verificar na implementação com um teste manual; se não for aplicada, manter a instrução no prompt e registrar a limitação.
- [Token em arquivo de texto puro] → `0600`, `.zhinan/` ignorada, preferência pela variável de ambiente, modelo com valor fictício. Não protege contra leitura por outro processo do mesmo usuário.
- [`.gitignore` já versionado com `.zhinan/` rastreada por engano] → ignorar não desrastreia arquivos já commitados; a CLI avisa se `git ls-files .zhinan` não estiver vazio.
- [O repositório do próprio kit não tem `.zhinan/docs/`, e seus agentes pararão ao trabalhar nele] → rodar `zhinan install docs` no próprio repositório (já ignora `.zhinan/`) e documentar no `CLAUDE.md` do kit.
- [Migração remove `docs/standards` de projetos existentes] → só arquivos intactos, com backup; editados ficam e são listados.

## Migration Plan

1. Publicar a versão nova da CLI e do kit (a tag `v<versão>` define o kit, conforme `cli-escopos`).
2. Nos projetos existentes: `zhinan update --plan`, conferir o plano e `zhinan update`. Os docs vão para `.zhinan/docs/standards`, os intactos antigos saem com backup e o bloco do `CLAUDE.md` é recomposto.
3. Quem quiser Jira por API: `zhinan install jira`, preencher `.zhinan/jira.json` ou exportar `JIRA_API_TOKEN`.
4. Rollback: `zhinan update` com a CLI anterior devolve os docs a `docs/standards` (regra existente de retorno a versão anterior); os backups ficam em `.zhinan/backup/`. O `.gitignore` e o config do Jira permanecem, sem efeito.

## Open Questions

- Nome final do modelo no kit (`claude/jira.template.json`) e dos campos do config além de `url`, `auth`, `email`, `token` e `project`. Pode ser decidido na implementação sem alterar os specs.
