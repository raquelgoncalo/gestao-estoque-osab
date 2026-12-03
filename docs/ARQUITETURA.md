# Arquitetura — OSAB

## Visão geral

```mermaid
flowchart LR
  U[Usuário / navegador] -->|HTTPS em produção| W[Node.js + Express]
  W --> T[Nunjucks / HTML / CSS / JS]
  W -->|Token de usuário| S[Supabase API]
  S --> A[Supabase Auth]
  S --> P[(PostgreSQL + RLS)]
  W --> Q[(PostgreSQL / sessões)]
  W -.->|Operações administrativas específicas| M[Supabase Admin API]
```

O servidor `netlify/server/app.mjs` registra as rotas, configura sessões, valida usuários e acessa o Supabase com o token do usuário. O módulo `session-store.mjs` configura `connect-pg-simple` com PostgreSQL e TLS. A chave administrativa é utilizada pelo módulo de convites no servidor; seu escopo precisa continuar estritamente limitado.

## Limites de confiança

1. **Navegador → Express:** toda entrada é não confiável. Validar autenticação, papel, CSRF, tamanho e conteúdo.
2. **Express → Supabase:** preferir cliente com token do usuário para que o RLS seja aplicado. Nunca substituir indiscriminadamente por cliente administrativo.
3. **Supabase Admin:** operações com privilégios elevados exigem autorização explícita no backend, validação de empresa e menor privilégio possível.
4. **Banco e sessões:** armazenar credenciais somente em ambiente seguro; ativar TLS e backups.

## Isolamento entre empresas

Os registros de negócio possuem associação com `empresa_id` quando aplicável. As tabelas `products`, `product_details`, `product_financials` e `product_commercial_details` tiveram RLS e políticas por empresa inspecionadas. Isso não cobre automaticamente outras tabelas, funções, RPCs ou views.

## Fluxos relevantes

- **Login:** Supabase Auth → leitura do perfil ativo → regeneração da sessão → autorização por papel.
- **Leitura de produtos:** rota Express autenticada → cliente Supabase com token → políticas RLS.
- **Convite:** administrador da empresa → validação da loja → Supabase Admin API → criação de perfil → ativação da conta.
- **Movimentação:** formulário/rota específica → validações de negócio e triggers → auditoria.

## Decisões a verificar antes do lançamento

- Como `secureCookies=true` e configuração de proxy HTTPS são definidos em produção.
- Se todas as rotas de escrita usam proteção CSRF e autorização.
- Se `SECURITY DEFINER`, RPCs e views preservam o isolamento multiempresas.
- Se a sessão é invalidada corretamente após revogação, desativação e logout.
- Se o fluxo de convite tem recuperação segura quando o perfil não é criado.

**Fonte:** inspeção parcial dos trechos compartilhados na auditoria. Atualize este diagrama após revisar todo o repositório.
