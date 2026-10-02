# Publicação segura — versão gratuita inicial

## GitHub
Crie um repositório **Private**. Antes do primeiro push, confirme:

```powershell
git status
git check-ignore .env
```

O segundo comando deve mostrar `.env` como ignorado. Não faça commit de planilhas reais, CSVs, backups, `.flask_session` ou `.env`.

## Variáveis do provedor
Cadastre no painel da hospedagem, nunca no GitHub:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `FLASK_SECRET_KEY`
- `FLASK_ENV=production`

Não cadastre `service_role` no aplicativo web.

## Comando de inicialização

```text
gunicorn --workers 1 --threads 4 --timeout 120 run:app
```

O `Procfile` já contém esse comando.

## Portfólio x empresa
- Portfólio: use dados totalmente fictícios e, se desejar demonstração pública, uma base Supabase separada da empresa.
- Empresa: use o projeto Supabase empresarial e mantenha acesso somente a usuários autorizados.
- Nunca conecte uma demonstração pública à base real da empresa.
