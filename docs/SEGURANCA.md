# Segurança da aplicação

Este documento descreve medidas identificadas e itens **pendentes de comprovação**. Não é laudo de pentest nem certificação.

## Controles identificados

- Login com Supabase Auth e verificação de perfil ativo.
- Sessão Express com regeneração no login, cookie HttpOnly e SameSite Lax, expiração configurada.
- Segredo de sessão obrigatório com comprimento mínimo de 32 caracteres.
- CSRF identificado em login, ativação e nos módulos revisados.
- Rate limit identificado em login e convites.
- HTTP headers `X-Content-Type-Options`, `X-Frame-Options` e `Cache-Control`.
- Cliente Supabase de uso comum com token do usuário, sujeito às regras RLS.
- RLS ativado para as quatro tabelas de produtos inspecionadas.
- Chave administrativa usada no servidor para convite, sem evidência de exposição em browser nos trechos revisados.

## Pendências críticas

1. Confirmar cookie `secure=true` na implantação HTTPS, configuração do proxy e domínio.
2. Confirmar proteção CSRF e papel em **todas** as rotas que alteram estado.
3. Testar leituras, escritas e RPCs tentando IDs de empresas diferentes.
4. Auditar grants, `SECURITY DEFINER`, perfis e todas as views, principalmente as que não expõem `empresa_id`.
5. Conferir se dados confidenciais não aparecem em logs, erros, HTML ou respostas.
6. Revisar upload, validação de tamanho, HTML, exportações e injeção, conforme módulos existentes.
7. Conferir segredos em toda a história do Git; rotacionar imediatamente segredos expostos.
8. Implementar teste automatizado de autorização e regressão antes do deploy.
9. Criar recuperação controlada de convites com perfil pendente e testar ativação/reutilização.
10. Definir controle de incidentes, backups e acesso aos ambientes.

## Avisos e divulgação responsável

Não publicar credenciais, dados pessoais de clientes, URLs internas de banco, tokens de sessão ou provas de conceito que exponham terceiros. Registrar vulnerabilidades em canal privado definido pelos mantenedores.

## Interpretação de RLS

Políticas RLS controlam consultas conforme o papel efetivo do banco. Clientes de serviço com `service_role` podem ignorar RLS. `SECURITY DEFINER` pode executar com permissões do proprietário. As duas situações exigem revisão cuidadosa.
