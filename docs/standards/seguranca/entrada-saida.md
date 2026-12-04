# Validação de Entrada e Saída

## SEC-010 — Toda entrada externa é não confiável (MUST)
**Regra:** valide tipo, tamanho, formato e faixa de todo dado vindo de fora
(body, query, headers, arquivos, filas, serviços de terceiros) usando
allowlist e schema. Rejeite o que não for esperado.
**Verificação:** Teste + Revisão.

## SEC-011 — Consultas parametrizadas (MUST)
**Regra:** nunca monte SQL/NoSQL/LDAP por concatenação de strings.
**Errado:** `"SELECT * FROM users WHERE email='" + email + "'"`
**Certo:** `db.query("SELECT * FROM users WHERE email = $1", [email])`
**Verificação:** CI (SAST) + Revisão.

## SEC-012 — Sem execução de comandos com entrada do usuário (MUST)
**Regra:** não invoque shell com dados externos. Se for inevitável, use API
que receba argumentos como lista (sem shell) e valide contra allowlist.
**Errado:** `exec("convert " + nomeArquivo)`
**Certo:** `execFile("convert", [nomeValidado])`
**Verificação:** CI (SAST) + Revisão.

## SEC-013 — Codificação de saída contra XSS (MUST)
**Regra:** dados do usuário exibidos em HTML são escapados pelo mecanismo do
framework. Não use APIs de HTML cru (`innerHTML`, `dangerouslySetInnerHTML`,
`v-html`) com conteúdo não sanitizado. Defina Content-Security-Policy.
**Verificação:** CI (SAST) + Revisão.

## SEC-014 — Proteção contra SSRF (MUST)
**Regra:** ao buscar URLs informadas pelo usuário, valide contra allowlist de
hosts, bloqueie IPs internos/metadata (`127.0.0.0/8`, `10.0.0.0/8`,
`169.254.169.254`, etc.) e não siga redirecionamentos sem revalidar.
**Verificação:** Teste + Revisão.

## SEC-015 — Upload de arquivos (MUST)
**Regra:** valide tipo real (não só extensão), tamanho e quantidade; gere nome
próprio; armazene fora do diretório servido; nunca execute nem interprete o
arquivo; escaneie quando houver risco de malware.
**Verificação:** Teste + Revisão.

## SEC-016 — Proteção CSRF e CORS (SHOULD)
**Regra:** requisições que alteram estado com cookies exigem proteção CSRF
(token ou `SameSite`). CORS usa allowlist de origens, nunca `*` com credenciais.
**Verificação:** Revisão + Teste.
