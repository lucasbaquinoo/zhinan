# Tasks

## 1. Risco de perda de dados

- [x] 1.1 Renomeação apenas de maiúsculas sem apagar, com restauração; verificar em test/revisao.test.js
- [x] 1.2 Registrar compartilhados em todos os scopes e não apagá-los enquanto usados; verificar em test/revisao.test.js
- [x] 1.3 Manter e avisar arquivos que mudam de scope e transferir ao instalar o novo dono; verificar em test/revisao.test.js

## 2. Consistência e segurança

- [x] 2.1 `install` apaga pendências obsoletas; verificar em test/revisao.test.js
- [x] 2.2 Recusar fragmento adulterado no lock; verificar em test/revisao.test.js
- [x] 2.3 Respeitar a configuração de SSH; verificar com um ssh falso em test/revisao.test.js

## 3. Apresentação

- [x] 3.1 Retirado já ausente, resultado parcial e fim de linha no diff; verificar em test/revisao.test.js
- [x] 3.2 Atualizar o README e verificar com `npm run lint` e `npm test`
