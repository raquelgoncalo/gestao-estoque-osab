# Deploy, liberação e rollback

## Etapas

1. Revisar branch, alterações e segredos nos arquivos e histórico Git.
2. Concluir testes automatizados, testes multiempresas e revisão de RLS/RPCs/views.
3. Confirmar backups e procedimento testado de restauração.
4. Revisar variáveis de produção, HTTPS, cookie Secure, TLS e domínio de convites.
5. Executar `npm.cmd run build` e verificações de sintaxe.
6. Fazer revisão do diff e PR da branch `feature/node-frontend` para a branch de publicação.
7. Publicar em hospedagem compatível com o modelo Express e persistência de sessões PostgreSQL (ver configuração real do Netlify e eventuais adaptadores).
8. Rodar smoke tests: health, login, logout, produtos por empresa, movimentação autorizada e bloqueio cruzado.
9. Monitorar erros, logs e métricas sem expor segredos.
10. Documentar versão, horário, responsável e resultado.

## GitHub público

Publicar **somente depois** de revisar os segredos de todo o histórico que ficará público, incluindo branches e tags relevantes. `.gitignore` protege novos arquivos ignorados, mas não apaga históricos antigos. Remover arquivos de configuração sensíveis, se necessário, exige também rotação de credenciais expostas.

## Rollback

- Manter referência do commit anterior estável.
- Ter procedimento conhecido para restaurar deploy anterior.
- Distinguir rollback de código de rollback de banco: migrações podem exigir plano específico.
- Validar sessões, perfis e integridade após reversão.
- Não reexecutar automaticamente seeds de dados fictícios em produção.

## Critério de liberação

Somente marcar como pronto quando o arquivo `SECURITY_CHECKLIST.md` estiver concluído com evidências e não houver vulnerabilidade crítica ou alta em aberto.
