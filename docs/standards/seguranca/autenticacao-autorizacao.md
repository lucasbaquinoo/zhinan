# Autenticação e Autorização

## SEC-001 — Autorização verificada no servidor, em todo endpoint (MUST)
**Regra:** toda operação valida identidade e permissão no servidor. Nunca
confie em checagens do cliente (UI, campos ocultos, tokens sem validação).
**Errado:** endpoint sem checagem porque "o botão não aparece" para o usuário.
**Certo:** middleware/guard de autenticação + checagem de permissão por operação, negando por padrão.
**Verificação:** Teste (acesso sem token, com permissão errada) + Revisão.

## SEC-002 — Controle de acesso por objeto (MUST)
**Regra:** ao acessar um recurso por ID, verifique que o usuário é dono ou tem
permissão sobre aquele recurso (previne IDOR/BOLA).
**Errado:** `GET /pedidos/42` retorna o pedido sem checar o dono.
**Certo:** `buscarPedido(id, usuarioId)` filtra pelo dono; retorna 404/403 caso contrário.
**Verificação:** Teste (usuário A acessando recurso do usuário B) + Revisão.

## SEC-003 — Isolamento multi-tenant (MUST)
**Regra:** toda consulta e escrita em dados de tenants é filtrada pelo tenant
da sessão, derivado do token, nunca de parâmetro enviado pelo cliente.
**Verificação:** Teste + Revisão.

## SEC-004 — Sessões e tokens seguros (MUST)
**Regra:** tokens têm expiração curta, são validados (assinatura, emissor,
audiência, expiração) e podem ser revogados. Cookies de sessão usam
`HttpOnly`, `Secure` e `SameSite`. Não guarde tokens em `localStorage` se
puder evitar.
**Verificação:** Revisão + Teste.

## SEC-005 — Senhas e credenciais (MUST)
**Regra:** nunca implemente criptografia de senha por conta própria. Use o
provedor de identidade da empresa (OIDC/SSO) ou um algoritmo próprio para
senhas (Argon2id, bcrypt, scrypt) com parâmetros atuais. Nunca registre senhas em log.
**Verificação:** Revisão.

## SEC-006 — Proteção contra abuso (SHOULD)
**Regra:** endpoints de login, recuperação de senha, envio de código e
operações caras têm rate limit e proteção contra força bruta. Mensagens de
erro não revelam se o usuário existe.
**Verificação:** Teste + Revisão.
