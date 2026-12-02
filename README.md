# OSAB — Gestão de Estoque

**Em desenvolvimento.** O OSAB está passando por melhorias nos módulos, nos testes e nas permissões por loja.

## O que é

O OSAB é uma aplicação web para gestão de estoque de lojas, funerárias e almoxarifados. Esta versão usa **Python, Flask e Supabase** e está hospedada no **Render**.

**[Acessar o OSAB no Render](https://gestao-estoque-m7s4.onrender.com/)**

## Problema que resolve

O projeto nasceu de uma planilha de gestão de estoque. Quando produtos, compras e movimentações ficam espalhados em arquivos, a equipe tem dificuldade para conferir o saldo, identificar itens que precisam de reposição e acompanhar o histórico de entradas e saídas.

O OSAB reúne esses registros em um banco de dados e usa as datas das movimentações para gerar relatórios e visões mensais.

## Funcionalidades

| Área | Recursos |
| --- | --- |
| Estoque | Cadastro de produtos, entradas e saídas, inventário e controle de reposição |
| Compras | Fornecedores, notas fiscais, pagamentos e histórico de compras |
| Análise | Painel com indicadores, filtros por período, gráficos e exportação para Excel |
| Administração | Estabelecimentos, usuários, permissões por perfil e auditoria |

## Tecnologias

- **Python e Flask** para as rotas, os formulários e as regras da aplicação.
- **HTML, CSS e JavaScript** para as telas, os filtros e os gráficos.
- **Supabase Auth e PostgreSQL** para autenticação, persistência e políticas de acesso.
- **Gunicorn e Render** para execução e hospedagem da aplicação Flask.

### Linguagens do repositório

| Linguagem | Percentual aproximado |
| --- | ---: |
| Python | 38,3% |
| HTML | 29,4% |
| SQL | 13,1% |
| CSS | 12,2% |
| JavaScript | 7,1% |

Percentuais calculados pelo tamanho dos arquivos de código da `main` nesta revisão. O arredondamento pode afetar a soma.

## Comunicação entre sistemas e tratamento de falhas

O navegador envia os formulários ao Flask, que usa o Supabase Auth para autenticar a conta e o PostgreSQL para consultar e registrar os dados. A aplicação verifica o perfil do usuário e usa proteção CSRF nos formulários.

Para registrar uma movimentação, o Flask chama a função `register_stock_movement_v2` no PostgreSQL. A validação usa um bloqueio por produto para tratar tentativas simultâneas de saída. Se o saldo for insuficiente, o banco rejeita a movimentação. A regra está em [006_stock_integrity.sql](supabase/migrations/006_stock_integrity.sql).

## Como executar no Windows

Na raiz do projeto, execute no PowerShell:

```powershell
git clone --branch main https://github.com/raquelgoncalo/gestao-estoque.git
cd gestao-estoque
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Preencha o `.env` com as configurações do Supabase e execute:

```powershell
.\.venv\Scripts\python.exe run.py
```

Abra [http://127.0.0.1:5000](http://127.0.0.1:5000). Para entrar, use uma conta autorizada com perfil ativo no Supabase do OSAB. Consulte o [histórico de migrações](supabase/MIGRATIONS_APPLIED.md) para preparar o banco.

## Variáveis de ambiente

O [`.env.example`](.env.example) contém valores de exemplo. Guarde credenciais reais no `.env` local ou nas variáveis de ambiente do Render.

| Variável | Uso |
| --- | --- |
| `SUPABASE_URL` | URL do projeto Supabase |
| `SUPABASE_ANON_KEY` | Chave pública do projeto |
| `FLASK_SECRET_KEY` | Chave secreta para proteger a sessão Flask |
| `FLASK_ENV` | `development` localmente e `production` no Render |
| `SESSION_FILE_DIR` | Diretório opcional para os arquivos de sessão |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave privada usada no servidor pelos fluxos administrativos que precisam dela |
| `APP_URL` | URL da aplicação, usada no redirecionamento dos convites |

## Como rodar os testes

Os testes existentes cobrem controle de acesso e alteração de status de usuários com dados simulados.

```powershell
.\.venv\Scripts\python.exe -m pip install pytest
.\.venv\Scripts\python.exe -m pytest tests/ -v
```

Em um ambiente de teste, use duas contas autorizadas para tentar retirar a mesma última unidade ao mesmo tempo. O resultado esperado é uma saída registrada, uma recusa por estoque insuficiente e saldo final zero.

## Demonstração

Entre no [OSAB no Render](https://gestao-estoque-m7s4.onrender.com/) com uma conta autorizada. No **Painel**, escolha um ano e um mês para filtrar as movimentações. Em **Inventário**, consulte o saldo e identifique os produtos que precisam de reposição.

## Limitações conhecidas

- O isolamento dos dados por loja ainda precisa ser validado com contas de estabelecimentos diferentes.
- O fluxo de convite por e-mail e ativação de conta ainda precisa de validação completa.
- As sessões ficam em arquivos locais. Uma reinicialização do serviço no Render pode exigir novo login.

## Desenvolvedora

**[Raquel Gonçalo Dias Costa](https://github.com/raquelgoncalo)** · Desenvolvedora Full Stack
