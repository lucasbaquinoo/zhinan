# Tasks

## 1. CLI

- [x] 1.1 Permitir `.zhinan/git.json` como destino de config em `paths.js`; verificar com testes que os dois destinos são aceitos e os demais recusados
- [x] 1.2 Retirar a checagem do `gh` do `doctor`; verificar pelos testes do comando

## 2. Script

- [x] 2.1 Criar `zn-git.mjs` com leitura do config, precedência do token e derivação da URL da API; verificar com testes de config ausente, inválido, não preenchido e das três formas de URL
- [x] 2.2 Identificar o repositório pelo config ou pelo remote; verificar com testes de HTTPS, SSH, subgrupo, subcaminho, host divergente e remote ausente
- [x] 2.3 Implementar o transporte seguro; verificar com `fetch` simulado: HTTP recusado, redirecionamento, tempo limite, certificado não reconhecido e token ausente das saídas
- [x] 2.4 Implementar `find` e `create` para GitHub e GitLab, com rascunho e sem duplicar; verificar com testes das requisições e respostas de cada provedor

## 3. Kit e agentes

- [x] 3.1 Adicionar o scope `git` ao `kit.json` e o modelo `claude/git.template.json`; verificar instalando em um projeto temporário e pelo teste do conteúdo do pacote
- [x] 3.2 Atualizar `zn-release` e `/zn-ticket` para MCP ou script, sem `gh`, com aprovação antes de criar; verificar pelos testes de estrutura dos agentes e por busca por `gh pr`
- [x] 3.3 Documentar no `README.md` o scope, o config, as permissões do token, CA interna e proxy, e remover o `gh` dos pré-requisitos e do `doctor`; verificar que os comandos documentados existem
- [x] 3.4 Definir `3.2.0` em `package.json` e `kit.json`; verificar pelo teste de versões iguais

## 4. Integração

- [x] 4.1 Com o pacote gerado por `npm pack`, instalar o scope `git` em um projeto temporário e executar o script sem config e com o modelo não preenchido, conferindo as mensagens

## Workflow follow-up

- Testar `find` e `create` contra um GitHub e um GitLab reais, com credenciais do responsável.
- Publicar no npm somente com aprovação explícita.
