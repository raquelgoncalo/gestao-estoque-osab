# Banco de dados e integridade

## Base

PostgreSQL no Supabase, com autenticação integrada e políticas RLS. O sistema utiliza entidades como `empresas`, `lojas`, `profiles`, `products`, `suppliers`, `stock_movements`, `purchase_history`, `invoices`, `pedidos`, `pedido_itens`, `notas_saida`, `nota_saida_itens`, `estoque_lojas`, `loja_produtos`, `audit_log` e tabelas auxiliares.

## Regras essenciais

- Manter `empresa_id` coerente em operações de múltiplas tabelas.
- Usar chaves estrangeiras compostas quando aplicável para impedir associações entre empresas.
- Manter RLS ativo e testar com sessões autenticadas de empresas diferentes.
- Auditar funções `SECURITY DEFINER`, permissões de execução e `search_path`.
- Verificar views que possam expor dados fora do escopo do RLS; considerar `security_invoker` quando adequado.
- Registrar movimentações por rotas e funções de negócio; não atualizar saldos manualmente.

## Migrações

Manter migrações versionadas em `supabase/migrations/`. Antes de qualquer aplicação:
1. Fazer backup recuperável, incluindo estratégia de restauração.
2. Revisar SQL, dependências, policies e triggers.
3. Conferir impacto nos usuários e dados existentes.
4. Executar em ambiente isolado quando disponível; atualmente há relato de apenas um banco, então redobrar a cautela.
5. Documentar resultado, versão e procedimentos de rollback.

## Backup e recuperação

Documentar responsáveis, frequência, retenção, local seguro, teste periódico de restore e objetivos de recuperação (RPO/RTO). Não declarar que há backup funcional sem demonstrar restauração.

## Dados fictícios usados na validação

Existem duas empresas de demonstração (IDs 1 e 2) com produtos fictícios e entradas realizadas pelas telas do sistema. Evitar misturar testes destrutivos com dados operacionais e não utilizar a sessão administrativa do SQL Editor como evidência de segurança RLS.
