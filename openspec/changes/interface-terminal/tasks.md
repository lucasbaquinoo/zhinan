# Tasks

## 1. Base de apresentação

- [ ] 1.1 Escolher o renderizador por terminal, `--plain`, `NO_COLOR`, largura e locale; verificar com testes de cada combinação
- [ ] 1.2 Implementar cores, caixas, fallback ASCII e sanitização; verificar com testes de renderização em larguras fixas

## 2. Interação

- [ ] 2.1 Implementar abertura e banner compacto; verificar que só aparecem sem argumentos e em `install`
- [ ] 2.2 Implementar a seleção de scopes com dependências; verificar com teclas simuladas, cancelamento e ausência de terminal
- [ ] 2.3 Implementar as telas de plano, conflito e resultado; verificar com planos com e sem conflitos
- [ ] 2.4 Implementar a bússola de progresso; verificar restauração do terminal em sucesso, falha e sinal
- [ ] 2.5 Aplicar o estilo a `status`, `update`, `remove` e `doctor`, se `ciclo-de-vida-scopes` já estiver implementada; verificar com testes de renderização

## 3. Documentação e integração

- [ ] 3.1 Documentar `--plain`, `NO_COLOR` e a navegação no `README.md`; verificar executando os exemplos
- [ ] 3.2 Verificar que redirecionamento, `--json` e `claude` não emitem escapes
- [ ] 3.3 Conferir a matriz cenário → teste (COD-020), rodar a suíte e inspecionar manualmente em terminal largo e estreito
