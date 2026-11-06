# OSAB — Sistema de Gestão e Controle de Estoque

![Tela do sistema OSAB](https://github.com/user-attachments/assets/72a00069-5276-42bf-ba59-fb2db34c0e00)

Sistema web de gestão e controle de estoque desenvolvido com **Python, Flask, Supabase e PostgreSQL**, com interface em HTML, CSS e JavaScript.

O projeto foi construído a partir da estrutura funcional de uma planilha de gestão de estoque, transformando os processos em uma aplicação web com autenticação, gerenciamento de produtos, movimentações, relatórios e controle de acesso.

O banco de dados é normalizado, e os períodos mensais são derivados das datas das operações, evitando a duplicação de doze conjuntos de colunas.

**[Acessar o OSAB no Render](https://gestao-estoque-m7s4.onrender.com/)**

## Tecnologias

| Tecnologia | Utilização |
|---|---|
| Python | Backend |
| Flask | Aplicação web e rotas |
| Supabase Auth | Autenticação |
| PostgreSQL | Banco de dados |
| HTML5 | Estrutura das páginas |
| CSS3 | Estilização e responsividade |
| JavaScript | Interatividade, filtros e gráficos |
| Flask-WTF | Proteção CSRF |
| Flask-Session | Gerenciamento de sessões |
| Flask-Limiter | Limitação de requisições |
| OpenPyXL | Exportações Excel |
| Gunicorn | Servidor WSGI |
| Render | Hospedagem |
| Git e GitHub | Versionamento |

## Funcionalidades

### Dashboard e relatórios

- Painel administrativo com indicadores.
- Filtros por ano e mês.
- Gráficos de movimentações.
- Panorama e relatórios consolidados.
- Exportação de dados para Excel, respeitando as permissões.

### Gestão de produtos e estoque

- Cadastro, edição e ativação/desativação de produtos.
- Consulta, filtros e agrupamentos.
- Controle de entradas e saídas.
- Histórico de movimentações com nota fiscal, destino e detalhes.
- Inventário com saldo calculado, estoque mínimo e indicadores de situação.
- Controle automático de necessidade de reposição.
- Visão mensal de janeiro a dezembro.

### Compras e fornecedores

- Cadastro e gerenciamento de fornecedores.
- Controle de notas fiscais e pagamentos.
- Histórico de compras.
- Fichas técnicas de produtos e serviços.
- Separação de informações comerciais conforme permissões.

### Usuários e estabelecimentos

- Autenticação pelo Supabase.
- Controle de acesso por perfil.
- Cadastro e listagem de usuários.
- Ativação e desativação de contas.
- Cadastro e gerenciamento de estabelecimentos.
- Organização de lojas e funerárias.
- Vínculo de usuários aos estabelecimentos.
- Restrições de visualização conforme o perfil e as políticas do banco.
- Auditoria de operações.

**Observação:** o fluxo de convite por e-mail e definição de senha possui implementação no projeto, mas sua validação completa ainda está pendente.

## Estrutura do projeto

```text
gestao-estoque/
├── app/
│   ├── static/
│   │   ├── css/
│   │   └── js/
│   ├── templates/
│   ├── __init__.py
│   ├── admin_client.py
│   ├── organizations.py
│   ├── permissions.py
│   └── routes.py
├── supabase/
│   └── migrations/
├── tests/
├── .gitignore
├── Procfile
├── requirements.txt
├── run.py
├── SECURITY.md
├── DEPLOYMENT.md
└── README.md
```

## Instalação no Windows

Clone o projeto:

```powershell
git clone https://github.com/raquelgoncalo/gestao-estoque.git
cd gestao-estoque
```

Crie e ative o ambiente virtual:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Instale as dependências:

```powershell
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Crie o arquivo de configuração:

```powershell
Copy-Item .env.example .env
```

Configure as variáveis necessárias:

```dotenv
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
FLASK_SECRET_KEY=
FLASK_ENV=development
SESSION_FILE_DIR=.flask_session
APP_URL=http://127.0.0.1:5000
```

Execute a aplicação:

```powershell
python run.py
```

Acesse `http://127.0.0.1:5000`.

**Segurança:** nunca envie o `.env`, senhas ou chaves privadas para o GitHub. A chave `SUPABASE_SERVICE_ROLE_KEY` deve ser utilizada exclusivamente no backend.

## Banco de dados

O OSAB utiliza PostgreSQL por meio do Supabase.

As migrações estão na pasta:

```text
supabase/migrations/
```

Entre os scripts existentes estão:

- `007_organizations.sql` — estrutura de estabelecimentos.
- `008_organizations_security.sql` — regras de segurança dos estabelecimentos.

As migrações aplicadas devem ser controladas. Não execute novamente scripts antigos em um banco existente sem verificar previamente seu histórico.

As regras críticas de estoque, funções RPC e políticas de segurança RLS devem permanecer no PostgreSQL.

## Segurança e permissões

O projeto utiliza autenticação, verificação de contas ativas, controle de acesso por perfil e políticas Row Level Security no Supabase.

Também possui proteção CSRF, cookies de sessão configurados para HTTPS em produção e limitação de requisições em rotas específicas.

As permissões do Flask devem permanecer compatíveis com as políticas implementadas no banco de dados.

Para informações adicionais, consulte:

- [SECURITY.md](SECURITY.md)
- [DEPLOYMENT.md](DEPLOYMENT.md)

## Testes automatizados

O projeto possui testes de controle de acesso e gerenciamento de usuários.

Os cenários incluem:

- Permissão de acesso para usuários ativos.
- Bloqueio de usuários inativos e sem perfil.
- Comportamento diante de falhas na consulta ao Supabase.
- Proteção contra alteração da própria conta administrativa.
- Tratamento de usuário inexistente.
- Proteção do último administrador ativo.

Para executar:

```powershell
python -m pytest tests/ -v
```

Na última execução registrada, **7 testes passaram**.

Os testes utilizam simulações e não substituem a validação das funcionalidades diretamente no ambiente publicado.

## Deploy no Render

O OSAB utiliza a plataforma Render para hospedagem.

**Aplicação:** https://gestao-estoque-m7s4.onrender.com/

**Branch de publicação:** `main`

### Build Command

```bash
pip install -r requirements.txt
```

### Start Command

```bash
gunicorn --workers 1 --threads 4 --timeout 120 run:app
```

### Variáveis de produção

No Render, configure as variáveis de ambiente necessárias, incluindo:

```dotenv
FLASK_ENV=production
APP_URL=https://gestao-estoque-m7s4.onrender.com
```

As chaves do Supabase e a chave secreta do Flask devem ser configuradas diretamente no painel do serviço.

O deploy do commit `a7993fb` foi concluído com sucesso em **6 de novembro de 2026**, com inicialização do Gunicorn e disponibilidade da página de login.

### Observações da hospedagem

O projeto utiliza atualmente sessões armazenadas em arquivos locais e limitação de requisições com armazenamento em memória.

No plano gratuito do Render, o armazenamento local não é persistente. Reinicializações podem encerrar sessões, exigindo novo login.

Antes do uso empresarial definitivo, essas limitações precisam ser consideradas juntamente com os testes de segurança e de autorização.

## Versionamento

O código-fonte é versionado com Git e GitHub.

A branch `main` é utilizada pelo Render para publicação automática.

Alterações devem ser revisadas e testadas antes de serem integradas à branch principal.

O arquivo `.gitignore` exclui segredos, sessões, ambientes Python, planilhas, CSVs, bancos locais, exportações, backups e arquivos temporários.

A versão empresarial do projeto deve permanecer em repositório privado.

## Estado atual

**Versão publicada:** commit `a7993fb`.

**Deploy:** concluído com sucesso no Render.

**Validação funcional:** ainda é necessário concluir os testes de navegação autenticada, permissões por perfil e fluxos administrativos existentes antes de considerar a aplicação aprovada para uso operacional definitivo.

Nenhuma aplicação conectada à internet possui risco zero. Antes de utilizar dados empresariais, valide RLS, MFA, backup e restauração, HTTPS e os fluxos de autorização com contas de teste separadas.

---

**OSAB — Sistema de Gestão e Controle de Estoque**

Desenvolvido com Python, Flask, Supabase, PostgreSQL, HTML, CSS e JavaScript.

[Visualizar aplicação](https://gestao-estoque-m7s4.onrender.com/) | [Repositório GitHub](https://github.com/raquelgoncalo/gestao-estoque)
