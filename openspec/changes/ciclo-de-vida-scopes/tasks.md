# Tasks

## 1. Atualização

- [ ] 1.1 Estender o planejador com arquivos retirados e dependências novas; verificar com testes de domínio
- [ ] 1.2 Implementar `update` com plano, confirmação, conflitos e `incoming`; verificar todos os cenários sobre duas tags de um repositório local
- [ ] 1.3 Verificar com testes de fonte adulterada no lock, árvore suja e falha no meio com restauração

## 2. Comparação

- [ ] 2.1 Implementar `diff` com `incoming`, versão instalada e `--ref`; verificar cada origem, ausência de diferenças, fonte indisponível e sanitização

## 3. Remoção

- [ ] 3.1 Calcular dependentes e `--cascade`; verificar com testes de domínio
- [ ] 3.2 Implementar `remove` com plano, backup e recomposição do bloco; verificar arquivos editados, preexistentes, mantidos e `claude-md`
- [ ] 3.3 Verificar com teste que um lock adulterado não apaga nada fora dos destinos permitidos

## 4. Diagnóstico

- [ ] 4.1 Implementar `doctor`; verificar com executáveis simulados (presente, ausente, não autenticado) e ausência de token na saída

## 5. Documentação e integração

- [ ] 5.1 Documentar os quatro comandos no `README.md`; verificar executando os exemplos
- [ ] 5.2 Testar o ciclo instalar, editar, atualizar, comparar e remover; verificar que as edições sobrevivem
- [ ] 5.3 Conferir a matriz cenário → teste (COD-020) e rodar a suíte completa
