# Dados e Segredos

## SEC-020 — Nenhum segredo no repositório (MUST)
**Regra:** senhas, tokens, chaves de API e certificados privados nunca entram
no código, testes, exemplos, histórico do Git ou logs. Use gerenciador de
segredos ou variáveis de ambiente injetadas no deploy. Se um segredo vazar,
revogue-o imediatamente (apagar do código não basta).
**Errado:** `const API_KEY = "sk_live_..."`
**Certo:** `process.env.API_KEY`, com valor vindo do cofre de segredos.
**Verificação:** CI (gitleaks/secret scanning) + hook de pré-commit.

## SEC-021 — Arquivos de exemplo sem valores reais (MUST)
**Regra:** `.env.example` e fixtures usam valores fictícios óbvios. `.env`
real está no `.gitignore`.
**Verificação:** CI + Revisão.

## SEC-022 — Minimização de dados pessoais (MUST)
**Regra:** colete e armazene apenas os dados pessoais necessários para a
funcionalidade, pelo menor tempo possível, conforme a LGPD. Classifique
dados sensíveis (documentos, saúde, financeiros) e proteja-os com mais rigor.
**Verificação:** Revisão (spec e design).

## SEC-023 — Criptografia em trânsito e em repouso (MUST)
**Regra:** todo tráfego usa TLS; dados sensíveis são criptografados em
repouso com chaves gerenciadas (KMS). Use bibliotecas e algoritmos
consolidados; nunca invente criptografia nem use MD5/SHA-1 para segurança.
**Verificação:** Revisão + CI (SAST).

## SEC-024 — Logs sem dados sensíveis (MUST)
**Regra:** não registre senhas, tokens, números de cartão, documentos,
corpo completo de requisições com dados pessoais ou stack traces para o
cliente. Mascare identificadores quando necessário.
**Errado:** `log.info("login", { email, senha })`
**Certo:** `log.info("login", { userId })`
**Verificação:** Revisão + Teste.

## SEC-025 — Mensagens de erro seguras (MUST)
**Regra:** respostas de erro ao cliente não expõem detalhes internos (SQL,
caminhos, versões, stack trace). O detalhe fica no log interno com correlation-id.
**Verificação:** Teste + Revisão.

## SEC-026 — Auditoria de ações sensíveis (SHOULD)
**Regra:** ações críticas (login, mudança de permissão, exportação de dados,
exclusão) geram trilha de auditoria com quem, o quê e quando, sem alterar
ou apagar facilmente.
**Verificação:** Revisão.
