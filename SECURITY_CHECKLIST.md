# Checklist de segurança e publicação — OSAB

**Status global: NÃO LIBERADO PARA PRODUÇÃO COMERCIAL / GITHUB PÚBLICO até conclusão dos itens críticos.**

## 1. Evidências já coletadas

- [x] Aplicação Node.js iniciou localmente em `localhost:3000`.
- [x] Login Supabase Auth e verificação de perfil ativo identificados no código.
- [x] Sessão Express com regeneração, expiração e cookie HttpOnly configurados.
- [x] Proteção CSRF e limitação de tentativas identificadas nos fluxos analisados.
- [x] `.env` e `node_modules/` ignorados pelo Git.
- [x] Listagens de produtos das duas empresas verificadas visualmente.
- [x] RLS ativo nas quatro tabelas de produtos inspecionadas.
- [x] Funções `my_empresa_id`, `my_role` e `is_platform_admin` revisadas superficialmente.
- [x] `users.mjs` filtra usuários por empresa e valida loja no convite.
- [x] `invitations.mjs` passou em `node --check` após ajuste de validação.
- [x] Entradas de estoque de demonstração confirmadas em ambas as empresas.

## 2. Pendências críticas — antes de produção e abertura pública

- [ ] Revisar segredos em todo o histórico Git, branches e tags; rotacionar qualquer segredo exposto.
- [ ] Verificar variáveis de implantação e confirmar `secureCookies = true` em HTTPS.
- [ ] Revisar toda a configuração da hospedagem e tratamento correto de proxy/sessões.
- [ ] Auditar todas as RLS, grants e permissões de tabelas por empresa.
- [ ] Auditar RPCs e funções `SECURITY DEFINER`, inclusive privilégios de execução.
- [ ] Auditar views, especialmente as que não expõem `empresa_id`, e confirmar escopo de invocador.
- [ ] Testar consulta cruzada Empresa 01 → Empresa 02 e o inverso por URL/API, sem dados reais.
- [ ] Testar edição, alteração de status, estoque, compras e pedidos com IDs cruzados.
- [ ] Revisar fluxos de notas de saída, catálogo, estabelecimentos e auditoria.
- [ ] Resolver e testar recuperação de convites com perfil pendente.
- [ ] Verificar expiração/reutilização de convites, sessão revogada e conta inativa.
- [ ] Conferir CSRF, validação de entrada, autorização e limitação em todas as rotas de escrita.
- [ ] Criar suíte de testes automatizados; `npm test` está ausente atualmente.
- [ ] Garantir backup recuperável e ensaiar restauração/rollback.
- [ ] Concluir build, smoke test e testes em ambiente de publicação.
- [ ] Revisar README, docs, LICENSE e informações pessoais antes de tornar público.

## 3. Melhoria de documentação

- [ ] Integrar `README_ADICIONAR.md` ao `README.md` existente.
- [ ] Conferir documentação técnica com a versão final do código.
- [ ] Manter changelog atualizado em cada release.
- [ ] Definir políticas de privacidade, retenção e suporte adequadas ao uso comercial.

## Registro de evidências

| Data | Item | Commit | Resultado | Evidência sem dados sensíveis |
|---|---|---|---|---|
| 2026-12-02 | RLS produtos | `a2df662` (referência da auditoria) | Ativo | Consulta `pg_class` |
| 2026-12-02 | Entradas de demonstração | n/a | Confirmadas | Consulta agregada do estoque |
| 2026-12-02 | Interface multiempresas | n/a | Separação visual | Capturas privadas |
| 2026-12-02 | Testes automatizados | n/a | Ausentes | `npm run` |

> As marcações foram feitas com base nas evidências discutidas, e não equivalem a testes automatizados ou validação independente.
