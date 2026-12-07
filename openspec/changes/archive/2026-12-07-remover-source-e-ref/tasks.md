# Tasks

## 1. Origem vinculada à CLI

- [x] 1.1 Criar uma branch a partir de `main` e confirmar com `git branch --show-current`
- [x] 1.2 Derivar a origem do `package.json` (função pura no domínio, leitura na borda); verificar com testes unitários do prefixo `git+`, da tag `v<versão>` e de `repository`/`version` ausentes
- [x] 1.3 Fazer `run` receber a origem pelo contexto e o binário passar a do pacote; adaptar `test/support/` (helper e executável auxiliar para subprocesso) e verificar que os testes não acessam a rede

## 2. Comandos

- [x] 2.1 `list`, `claude` e `install` usam a origem da CLI; migrar os testes e cobrir os cenários de "Fonte e versão vinculadas à CLI", inclusive tag ausente, branch homônima e variáveis de ambiente ignoradas
- [x] 2.2 `update` usa a origem da CLI e `lockSource` deixa de existir; migrar os testes e cobrir atualização, retorno de versão e scopes de fontes diferentes
- [x] 2.3 `diff` perde a comparação por versão e continua lendo a fonte e o commit do lock; migrar os testes e cobrir fonte do lock indisponível ou maliciosa
- [x] 2.4 Avisar a troca de fonte em `install` e `update`; verificar com testes de lock com outra fonte (com e sem credencial) e de fonte já oficial
- [x] 2.5 Recusar `--source` e `--ref` com a mensagem de migração e atualizar o texto de uso; verificar as formas separada e com `=`, em todos os comandos, sem credencial na saída

## 3. Documentação e versão

- [x] 3.1 Atualizar o `README.md` (instalação, comandos, `update`, `diff`, confiança na fonte, `npx zhinan@latest` e `@X.Y.Z`, publicação com tag); verificar que `grep -nE -e '--source|--ref' README.md` só retorna a nota de migração
- [x] 3.2 Escrever o ADR-002 a partir do modelo, marcado como "requer aprovação humana", e referenciá-lo no ADR-001
- [x] 3.3 Definir `2.0.0` em `package.json` e `kit.json`, com teste que exige versões iguais

## 4. Verificação

- [x] 4.1 Rodar `npm run lint` e `npm test` sem falhas e conferir cada cenário dos deltas contra um teste (COD-020)
- [x] 4.2 Rodar `npm pack --dry-run` e confirmar que o pacote inclui `package.json`, `bin` e `src`

## Workflow follow-up

- Aprovação humana do ADR-002 e do desvio de SEC-031.
- Com aprovação explícita: criar e enviar a tag `v2.0.0`, depois publicar no npm.
- Após publicar, validar `npx zhinan@2.0.0 list` em um diretório vazio.
- Avaliar proteção das tags `v*` no repositório.
