# ADR-001: Fonte git, lockfile local e CLI sem dependências

- **Status:** proposta; fonte git substituída pelo [ADR-003](ADR-003-kit-incluido-no-pacote.md)
- **Data:** 2026-12-03
- **Decisores:** a definir (requer aprovação humana)
- **Ticket:** sem ticket; change `criar-cli-de-escopos`

## Contexto
O kit (padrões, subagentes e comando) precisa chegar a outros projetos sem
destruir arquivos locais. O conteúdo instrui agentes com acesso a Bash, então a
origem e a versão importam. Deve funcionar com repositórios em qualquer
provedor, inclusive privados.

## Opções consideradas
1. **Repositório git em tag ou commit, lido sem checkout** — Prós: atualiza o
   kit sem publicar a CLI, reaproveita a autenticação do usuário, não prende a
   um provedor. Contras: exige `git` e acesso à fonte.
2. **Conteúdo embutido em um pacote npm** — Prós: simples, funciona com cache.
   Contras: cada ajuste no kit exige publicação.
3. **API do GitHub ou do GitLab** — Prós: sem `git`. Contras: um adaptador e um
   tratamento de autenticação por provedor.
4. **Não fazer nada** — a cópia manual continua sujeita a erros.

Para as bibliotecas de linha de comando: usar a plataforma Node (`parseArgs`,
`readline`, `node:test`) ou adicionar dependências.

## Decisão
Opção 1, com `--ref` limitado a tag ou hash completo, `.zhinan/lock.json`
versionado no projeto de destino e nenhuma dependência de runtime além de Node e
`git`. JavaScript ESM, sem etapa de build.

## Consequências
- Positivas: instalação repetível; base para `update`, `diff` e `remove`; sem
  cadeia de dependências para auditar.
- Negativas / dívidas assumidas: sem uso offline de fontes remotas; interface e
  validação escritas à mão; a allowlist de destinos fica na CLI, então um novo
  destino exige nova versão.
- Riscos e como mitigá-los: fonte maliciosa (versão fixada, allowlist de
  destinos, recusa de links, plano antes de aplicar); tag movida (o lock guarda
  o commit); lock adulterado (validado como entrada externa).

## Regras relacionadas
ARQ-001, ARQ-002, ARQ-003, ARQ-004, ARQ-005, ARQ-008, SEC-010, SEC-012,
SEC-031, COD-008.

## Revisão
Reavaliar ao implementar a interface de terminal, ou se surgir a necessidade de
distribuir arquivos fora dos destinos permitidos.
