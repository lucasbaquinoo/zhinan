# Dependências e Infraestrutura

## SEC-030 — Dependências verificadas (MUST)
**Regra:** novas dependências precisam de justificativa (necessidade,
manutenção ativa, licença compatível). O CI falha com vulnerabilidades
críticas ou altas conhecidas. Lockfile versionado.
**Verificação:** CI (npm audit / pip-audit / OWASP Dependency-Check / Dependabot) + Revisão.

## SEC-031 — Versões fixadas e atualizadas (SHOULD)
**Regra:** use lockfile, evite `latest` e intervalos abertos em produção, e
mantenha atualizações automáticas (Dependabot/Renovate) com revisão.
**Verificação:** CI.

## SEC-032 — Containers e imagens (MUST)
**Regra:** imagens base mínimas e atualizadas, execução com usuário não-root,
sem segredos na imagem, e scan de vulnerabilidades no pipeline.
**Verificação:** CI (Trivy/Grype) + Revisão.

## SEC-033 — Infraestrutura como código segura (SHOULD)
**Regra:** buckets e bancos privados por padrão, menor privilégio em
papéis/IAM, sem portas abertas desnecessárias. Valide IaC com scanner.
**Verificação:** CI (tfsec/checkov) + Revisão.

## SEC-034 — Pipeline de CI/CD protegido (MUST)
**Regra:** branch principal protegida (revisão obrigatória, checks
obrigatórios, sem push direto ou force-push). Segredos do pipeline com
escopo mínimo. Workflows de PRs externos não acessam segredos.
**Verificação:** Configuração do repositório (branch protection) + CODEOWNERS.

## SEC-035 — Configuração segura por padrão (SHOULD)
**Regra:** modo debug desligado em produção, headers de segurança (HSTS,
CSP, X-Content-Type-Options), e permissões mínimas em arquivos e serviços.
**Verificação:** Revisão + Teste.
