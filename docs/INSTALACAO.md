# Instalação e execução local

## Pré-requisitos

- Node.js em versão compatível com o `package.json` do projeto;
- npm;
- Projeto Supabase com autenticação, schema e migrações aplicadas;
- Banco PostgreSQL para sessões, quando exigido pelo ambiente;
- Acesso autorizado às variáveis do ambiente.

## Passos

```powershell
npm.cmd install
npm.cmd run
npm.cmd run build
npm.cmd start
```

O comando `npm run` atualmente disponibiliza `start` e `build`; **não há script `test`** na versão inspecionada. O comando `start` usa `node --env-file-if-exists=.env netlify/server/index.mjs`.

## Variáveis encontradas no código

| Nome | Uso |
|---|---|
| `SUPABASE_URL` | URL do projeto Supabase |
| `SUPABASE_ANON_KEY` | Chave pública/anon do Supabase |
| `NODE_SESSION_SECRET` | Segredo de sessão com ao menos 32 caracteres |
| `SUPABASE_SECRET_KEY` ou `SUPABASE_SERVICE_ROLE_KEY` | Operações administrativas estritas, só servidor |
| `OSAB_PUBLIC_URL` | URL pública autorizada para convites |
| `OSAB_SESSION_DATABASE_URL` | Conexão PostgreSQL de sessões |
| `OSAB_SESSION_DATABASE_CA_BASE64` | CA customizada opcional para TLS das sessões |

**Nunca registrar valores reais no Git, documentação, screenshots ou logs.** Confira o `.env.example` existente para a lista completa e atualizada. Não copie segredos da produção para ambientes de demonstração.

## Verificações

```powershell
node --check .\netlify\server\app.mjs
node --check .\netlify\server\invitations.mjs
npm.cmd run build
```

Confirme também a disponibilidade da rota `/health` e realize login/logout com conta de teste autorizada.

## Problemas frequentes

- Erro de variável ausente: conferir ambiente sem exibir valores.
- Erro de PostgreSQL de sessão: conferir conexão TLS, CA e tabela `osab_private.web_sessions`.
- `Missing script: test`: testes ainda não configurados.
- Rota bloqueada com 403: verificar perfil, sessão e RLS sem desabilitar políticas.
