# Segurança — Gestão de Estoque OSAB

## Princípios adotados
- Supabase Auth para autenticação.
- PostgreSQL RLS como barreira principal de autorização de dados.
- Sessão Flask server-side: tokens Supabase não ficam armazenados no cookie do navegador.
- Cookie HttpOnly, SameSite=Lax e Secure quando `FLASK_ENV=production`.
- CSRF em formulários POST.
- Rate limit no login.
- Headers de segurança, CSP e HSTS em produção.
- Movimentações de estoque protegidas no banco e sem edição/exclusão pelo aplicativo.
- Produtos são ativados/desativados, não excluídos.
- Dados financeiros/comerciais respeitam os perfis autorizados.
- Exportações Excel obedecem o perfil autenticado e neutralizam conteúdo que poderia virar fórmula no Excel.

## Regras obrigatórias
1. Nunca versionar `.env`, chaves, senhas, planilhas reais, CSVs ou backups.
2. Nunca usar `service_role` no navegador, HTML, JavaScript ou repositório.
3. Repositório GitHub privado para a versão empresarial.
4. Não ativar Flask debug em produção.
5. Configurar os segredos diretamente no painel do provedor de hospedagem.
6. Ativar MFA no Supabase para contas privilegiadas quando o ambiente entrar em uso real.
7. Testar RLS com contas distintas: admin, gestor, estoque, compras e consulta.
8. Manter backups e testar restauração.
9. Antes de tornar um portfólio público, usar apenas dados fictícios/demonstrativos.

## Sessões no plano gratuito
A configuração padrão usa sessão server-side em arquivos. É adequada para teste inicial com uma única instância/worker. Reinícios ou redeploys podem encerrar sessões. Para uso empresarial com múltiplas instâncias, migrar o armazenamento de sessão para Redis ou outro backend compartilhado.

## Código-fonte
O Flask serve somente arquivos em `app/static` e respostas das rotas; arquivos `.py`, `.env`, migrations e demais fontes não são publicados como conteúdo estático. Isso não substitui manter o repositório privado e os segredos fora do Git.
