# OSAB — Gestão de Estoque

**Em desenvolvimento.** O OSAB está passando por melhorias nos módulos, nos testes e nas permissões por loja.

## O que é

Aplicação web para controlar o estoque de lojas, funerárias e almoxarifados. Reúne cadastro de produtos, entradas e saídas, inventário, compras e relatórios em um painel com acesso por perfil.

**[Abrir o OSAB no Netlify](https://gestaofunerarias.netlify.app/login)** · **[Verificar o status do servidor](https://gestaofunerarias.netlify.app/health)**

## Problema que resolve

O OSAB nasceu de uma planilha de controle de estoque. Ao registrar compras e saídas em arquivos separados, fica difícil saber quanto ainda há de cada item, quais produtos precisam de reposição e quem registrou uma movimentação. O OSAB reúne esses registros no banco de dados e usa as datas das operações para montar a visão mensal e o histórico.

Um caso crítico é a retirada da última unidade por duas pessoas ao mesmo tempo. A rota de movimentações chama a função `register_stock_movement_v2` pelo Supabase. No PostgreSQL, um gatilho usa um bloqueio transacional por produto para validar o saldo antes de gravar a saída. Se a quantidade disponível for insuficiente, a operação é rejeitada e o formulário exibe uma mensagem de estoque insuficiente. A regra está em [006_stock_integrity.sql](supabase/migrations/006_stock_integrity.sql).

## Módulos

| Área | O que está disponível na versão Node.js |
| --- | --- |
| Estoque | Produtos, entradas e saídas, inventário, reposição e controle mensal |
| Compras | Fornecedores, controle de notas fiscais, pagamentos e histórico de compras |
| Análise | Dashboard com filtros e gráficos, Panorama e Ficha de itens |
| Administração | Estabelecimentos, consulta de usuários e auditoria das próprias ações |

## Tecnologias

| Tecnologia | Uso |
| --- | --- |
| Node.js 24 e Express | Rotas, validações e integração com o Supabase |
| Nunjucks, HTML, CSS e JavaScript | Telas renderizadas no servidor, filtros e gráficos |
| Supabase Auth e PostgreSQL | Autenticação, dados, regras de estoque e políticas de acesso |
| express-session, connect-pg-simple e pg | Sessões no PostgreSQL com conexão TLS no Netlify |
| Netlify Functions e serverless-http | Execução do Express no ambiente publicado |

## Linguagens do repositório

| Linguagem | Percentual | Uso no projeto |
| --- | ---: | --- |
| Python | 31,1% | Implementação e testes da versão Flask |
| HTML | 24,1% | Templates das telas |
| JavaScript | 23,9% | Servidor Node.js, interações e scripts |
| SQL | 11,0% | Migrações e regras no PostgreSQL |
| CSS | 9,9% | Estilos e responsividade |

Percentuais aproximados, calculados pelo tamanho dos arquivos de código nesta revisão, incluindo os arquivos da versão Flask ainda presentes no repositório.

## Como os sistemas se comunicam

1. O navegador envia os formulários ao Express. O Express usa o Supabase Auth para entrar na conta e consulta os dados com o token do usuário autenticado.
2. As rotas verificam o perfil e a conta ativa. Operações que alteram dados incluem proteção CSRF. O PostgreSQL aplica as políticas de acesso por linha (RLS) de cada tabela e valida as movimentações de estoque.
3. No Netlify, o Express mantém a sessão em `osab_private.web_sessions`. O navegador recebe um cookie de sessão com `HttpOnly` e `Secure`. Falhas internas vão para os logs da função e a aplicação exibe uma mensagem genérica.

| Caminho | Responsabilidade |
| --- | --- |
| `netlify/server/app.mjs` e `netlify/server/index.mjs` | Aplicação Express e inicialização local |
| `netlify/functions/osab.mjs` | Entrada da função no Netlify |
| `netlify/server/session-store.mjs` | Conexão com o armazenamento de sessões |
| `app/templates/` e `app/static/` | Páginas, estilos, imagens e scripts |
| `supabase/migrations/` | Migrações SQL versionadas |

## Como executar no Windows

Use o Node.js 24 e um projeto Supabase já provisionado para o OSAB, com uma conta autorizada e perfil ativo. O [histórico do banco](supabase/MIGRATIONS_APPLIED.md) documenta as migrações históricas 004 e 005, cujos arquivos ainda precisam ser recuperados para reproduzir o banco do zero.

```powershell
git clone --branch feature/node-frontend https://github.com/raquelgoncalo/gestao-estoque.git
cd gestao-estoque
npm.cmd ci
Copy-Item .env.example .env
```

Preencha o `.env` com as variáveis locais abaixo e execute `npm.cmd start`. Abra [localhost:3000/login](http://localhost:3000/login). No modo local, as sessões ficam em memória e são encerradas ao reiniciar o processo.

## Variáveis de ambiente

O [`.env.example`](.env.example) contém valores fictícios. Guarde o `.env` com os valores reais no computador e configure as variáveis de produção no painel do Netlify, com escopo **Functions**.

| Variável | Ambiente | Valor |
| --- | --- | --- |
| `SUPABASE_URL` | Local e Netlify | URL do projeto, no formato `https://referencia-do-projeto.supabase.co` |
| `SUPABASE_ANON_KEY` | Local e Netlify | Chave pública `anon` ou `publishable` do mesmo projeto |
| `NODE_SESSION_SECRET` | Local e Netlify | Segredo aleatório com pelo menos 32 caracteres |
| `PORT` | Local, opcional | Porta do servidor, com padrão `3000` |
| `OSAB_SESSION_DATABASE_URL` | Netlify | URI PostgreSQL do pooler de transações, com a conta `osab_session_runtime` habilitada para login, senha codificada para URI e sem parâmetros na URL |
| `OSAB_SESSION_DATABASE_CA_BASE64` | Netlify, quando o certificado exige CA adicional | Certificado CA do Supabase, em PEM convertido para Base64 |

Gere um segredo de sessão no PowerShell com `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.

O [`netlify.toml`](netlify.toml) executa `npm run build` na raiz, publica `dist-frontend/` e encaminha as rotas dinâmicas para a função do OSAB. O armazenamento de sessões requer a [migração 009](supabase/migrations/009_node_sessions.sql) e a configuração de login da conta dedicada no PostgreSQL. A versão anterior em Flask está preservada na branch `backup/render-flask`. Os arquivos [DEPLOYMENT.md](DEPLOYMENT.md) e [SECURITY.md](SECURITY.md) documentam essa versão.

## Como rodar os testes

### Verificação rápida da versão Node.js

Execute na raiz do projeto para validar a sintaxe dos módulos e a geração dos arquivos estáticos.

```powershell
Get-ChildItem .\netlify -Recurse -Filter *.mjs | ForEach-Object {
    node --check $_.FullName
    if ($LASTEXITCODE -ne 0) { throw "Erro de sintaxe em $($_.Name)" }
}
npm.cmd run build
```

Com o servidor local em execução, use um segundo terminal.

```powershell
Invoke-RestMethod http://localhost:3000/health | ConvertTo-Json -Compress
```

Resultado esperado: `{"status":"ok","service":"osab"}`. Em seguida, faça login com uma conta autorizada, atualize o painel para conferir a sessão e clique em **Sair**. Abra `/dashboard` de novo e confirme que a aplicação pede login. A rota `/health` verifica a resposta do servidor. O teste de login verifica o fluxo que depende do Supabase e da sessão.

Os testes automatizados em `tests/` cobrem a versão Flask e podem ser executados com `python -m pytest tests/ -v` no ambiente Python daquela versão. A versão Node.js ainda precisa de uma suíte automatizada versionada.

### Cenário de concorrência a validar

Em um ambiente de teste com dados fictícios, cadastre um produto com saldo de **1 unidade**. Em dois navegadores ou perfis separados, use duas contas com permissão de movimentação e envie uma saída de **1 unidade** do mesmo produto quase ao mesmo tempo. O resultado esperado é **uma saída registrada, uma recusa por estoque insuficiente e saldo final zero**.

## Demonstração

Abra a [tela de login no Netlify](https://gestaofunerarias.netlify.app/login) com uma conta autorizada. No **Painel**, use os filtros de ano e mês para acompanhar as movimentações. Em **Acesso rápido**, abra **Inventário** para consultar saldos e necessidades de reposição.

O login e o carregamento do painel administrativo foram validados no deploy do Netlify. A validação dos módulos segue tela por tela.

## Limitações conhecidas

- **Isolamento por loja.** Algumas regras de acesso ainda consideram o perfil sem restringir a consulta à loja do administrador. A validação com contas de duas lojas está pendente.
- **Usuários e auditoria.** O módulo Usuários funciona em modo de consulta. Convites e alterações de conta ainda precisam de migração. A auditoria exibe os eventos do administrador autenticado.
- **Exportação.** A versão Node.js ainda precisa implementar os fluxos de exportação para Excel.

## Desenvolvedora

**[Raquel Gonçalo Dias Costa](https://github.com/raquelgoncalo)** · Desenvolvedora Full Stack
