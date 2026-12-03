# OSAB — Gestão de Estoque Multiempresas

<img width="1920" height="1396" alt="image" src="https://github.com/user-attachments/assets/798b0b23-7855-48ff-ae21-d9580e5fa2d2" />

**Sistema web de gestão de estoque para lojas, funerárias e almoxarifados.** Centraliza produtos, movimentações, inventário, compras e relatórios, com autenticação, permissões por perfil e políticas de acesso aos dados por empresa.

> **Estado do projeto:** em desenvolvimento e validação de segurança. A separação de produtos entre duas empresas foi conferida na interface, mas ainda estão pendentes testes de autorização direta na API, revisão completa das políticas do banco e homologação do deploy para utilização comercial.

**[Acessar a demonstração no Netlify](https://gestaofunerarias.netlify.app/login)** · **[Status do servidor](https://gestaofunerarias.netlify.app/health)**

## O problema que o OSAB resolve

O OSAB surgiu da necessidade de substituir planilhas isoladas de controle de estoque. Centralizando movimentações, compras e informações de produtos, facilita a consulta de saldos, o planejamento de reposição e a rastreabilidade de operações.

Uma regra crítica é impedir saídas acima do saldo disponível, inclusive quando duas pessoas tentam retirar a última unidade ao mesmo tempo. O fluxo de movimentação utiliza a função PostgreSQL `register_stock_movement_v2` e validações transacionais de estoque. A implementação está documentada em [`006_stock_integrity.sql`](supabase/migrations/006_stock_integrity.sql). **O cenário de concorrência ainda precisa ser testado ponta a ponta.**

## Funcionalidades e módulos

| Área | Recursos da versão Node.js |
| --- | --- |
| Estoque | Cadastro de produtos, entradas e saídas, inventário, reposição e controle mensal |
| Compras | Fornecedores, controle de notas fiscais, pagamentos e histórico de compras |
| Análise | Dashboard com filtros e gráficos, Panorama e Ficha de Itens |
| Administração | Estabelecimentos, visualização de usuários e auditoria |
| Usuários e convites | Convites de novos usuários por administradores vinculados a empresas; fluxo em validação |

A disponibilidade de recursos depende do perfil do usuário e da etapa de migração ou validação de cada módulo. Consulte [Módulos e Permissões](docs/MODULOS_E_PERMISSOES.md) para mais detalhes.

## Arquitetura e tecnologias

| Camada | Tecnologias e responsabilidades |
| --- | --- |
| Servidor web | Node.js 24, Express, Nunjucks |
| Interface | HTML, CSS e JavaScript; páginas renderizadas no servidor |
| Autenticação | Supabase Auth |
| Dados e regras | PostgreSQL, Supabase, migrações SQL e RLS |
| Sessões | `express-session`, `connect-pg-simple`, `pg` e PostgreSQL |
| Publicação web | Netlify Functions e `serverless-http` |
| Versão anterior | Código e testes Flask/Python preservados no histórico do projeto |

### Fluxo da aplicação

1. O navegador acessa as páginas e envia formulários ao Express.
2. O backend autentica com Supabase Auth e mantém a sessão do usuário. As rotas verificam a conta ativa e as permissões pertinentes.
3. As consultas realizadas com o token do usuário ficam sujeitas às políticas RLS do PostgreSQL. Operações de estoque também passam por validações de negócio no banco.
4. No ambiente Netlify, as sessões são armazenadas em `osab_private.web_sessions`, com conexão PostgreSQL via TLS. A aplicação configura cookies `HttpOnly`, `SameSite=Lax` e, quando `secureCookies` está habilitado, `Secure`.

**Importante:** a presença dessas proteções no código não substitui testes efetivos de autorização. O isolamento na API, as views e as funções privilegiadas continuam em auditoria.

Arquivos principais:

| Caminho | Responsabilidade |
| --- | --- |
| `netlify/server/app.mjs` | Aplicação Express, autenticação e composição das rotas |
| `netlify/server/index.mjs` | Inicialização local |
| `netlify/functions/osab.mjs` | Entrada serverless na Netlify |
| `netlify/server/session-store.mjs` | Armazenamento das sessões |
| `netlify/server/users.mjs` | Consulta de usuários e solicitação de convites |
| `netlify/server/invitations.mjs` | Criação e ativação de convites |
| `app/templates/` e `app/static/` | Templates, estilos, scripts e recursos visuais |
| `supabase/migrations/` | Migrações e políticas do banco |

Leia [Arquitetura](docs/ARQUITETURA.md) e [Banco de Dados](docs/BANCO_DE_DADOS.md).

## Segurança e controle de acesso

O OSAB foi desenvolvido com controles de segurança em diversas camadas:

- **Identidade e autenticação:** Supabase Auth e verificação de perfil ativo.
- **Sessões:** regeneração da sessão no login, expiração, cookie `HttpOnly` e `SameSite=Lax`.
- **Formulários:** proteção CSRF nas operações analisadas e limite de tentativas em fluxos sensíveis.
- **Permissões:** regras por perfil aplicadas nos módulos revisados.
- **Dados multiempresas:** políticas RLS em tabelas de produtos, com restrição por `empresa_id` e funções baseadas em `auth.uid()`.
- **Credenciais:** uso de variáveis de ambiente; arquivos `.env` e dependências ignorados pelo Git.
- **Rastreabilidade:** gatilhos de auditoria em operações relevantes do banco.

**Verificações em andamento:** autorização direta entre empresas, cobertura de CSRF em todos os módulos, privilégios de funções SQL, views, recuperação de convites incompletos, histórico de segredos no Git e configuração final de produção. **Este projeto não declara certificação de segurança nem auditoria independente concluída.**

Consulte [Segurança](docs/SEGURANCA.md), [Política de Segurança](SECURITY.md) e [Checklist de Auditoria](SECURITY_CHECKLIST.md).

## Como executar no Windows

**Pré-requisitos:** Node.js 24, acesso a um projeto Supabase preparado para o OSAB e usuário autorizado com perfil ativo.

> O banco existente contém migrações históricas cuja recuperação ainda está pendente para permitir a reprodução integral do ambiente do zero. Consulte [`supabase/MIGRATIONS_APPLIED.md`](supabase/MIGRATIONS_APPLIED.md).

```powershell
git clone --branch feature/node-frontend https://github.com/raquelgoncalo/gestao-estoque.git
cd gestao-estoque
npm.cmd ci
Copy-Item .env.example .env
```

Preencha localmente as variáveis necessárias no arquivo `.env` e execute:

```powershell
npm.cmd start
```

Acesse <http://localhost:3000/login>. Em desenvolvimento, as sessões são mantidas em memória e perdidas ao reiniciar o servidor. A documentação detalhada está em [Instalação](docs/INSTALACAO.md).

## Variáveis de ambiente

Use [`.env.example`](.env.example) como referência, sem inserir credenciais reais no repositório.

| Variável | Ambiente | Finalidade |
| --- | --- | --- |
| `SUPABASE_URL` | Local e Netlify | URL do projeto Supabase |
| `SUPABASE_ANON_KEY` | Local e Netlify | Chave pública do projeto, utilizada com o token autenticado |
| `NODE_SESSION_SECRET` | Local e Netlify | Segredo aleatório de sessão com no mínimo 32 caracteres |
| `PORT` | Local, opcional | Porta padrão `3000` |
| `OSAB_SESSION_DATABASE_URL` | Netlify | Conexão PostgreSQL da conta dedicada às sessões, sem parâmetros na URL |
| `OSAB_SESSION_DATABASE_CA_BASE64` | Netlify, se necessário | Certificado CA em PEM codificado em Base64 |
| `SUPABASE_SECRET_KEY` ou `SUPABASE_SERVICE_ROLE_KEY` | Servidor, quando utilizados | Credencial administrativa usada no fluxo de convites; **nunca enviar ao navegador** |
| `OSAB_PUBLIC_URL` | Servidor, quando convites estiverem habilitados | URL pública validada para redirecionamento dos convites |

Para gerar um segredo de sessão no PowerShell:

```powershell
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

**Nunca divulgue a saída desse comando.** Configure credenciais de produção no painel da hospedagem, com acesso limitado ao ambiente servidor.

O [`netlify.toml`](netlify.toml) define o build do frontend e o encaminhamento para a função. O armazenamento persistente das sessões depende de [`009_node_sessions.sql`](supabase/migrations/009_node_sessions.sql) e de uma conta PostgreSQL dedicada. A configuração precisa ser validada no ambiente publicado; veja [Deploy e Rollback](docs/DEPLOY_E_ROLLBACK.md).

## Testes e qualidade

No momento, `package.json` possui os scripts `start` e `build`, **sem um script `npm test` configurado** para a versão Node.js.

### Verificações disponíveis

```powershell
Get-ChildItem .\netlify -Recurse -Filter *.mjs | ForEach-Object {
    node --check $_.FullName
    if ($LASTEXITCODE -ne 0) { throw "Erro de sintaxe em $($_.Name)" }
}
npm.cmd run build
```

Com o servidor local em execução, em outro terminal:

```powershell
Invoke-RestMethod http://localhost:3000/health | ConvertTo-Json -Compress
```

Resposta esperada:

```json
{"status":"ok","service":"osab"}
```

**Testes manuais necessários:** login/logout, bloqueio de contas sem autorização, consultas e alterações entre empresas, convites, operações de estoque, relatórios e comportamento de sessão no ambiente publicado.

**Teste de concorrência pendente:** com um produto fictício contendo 1 unidade, enviar simultaneamente duas saídas de 1 unidade. O resultado esperado é uma saída confirmada, outra recusada e saldo final 0.

Os testes automatizados da versão Flask permanecem em `tests/` e utilizam `pytest`. Eles não substituem uma suíte de testes específica para Node.js. Detalhes em [Testes](docs/TESTES.md).

## Demonstração

A aplicação possui [página de login no Netlify](https://gestaofunerarias.netlify.app/login). O acesso aos módulos requer conta autorizada.

As capturas de tela e demonstrações públicas devem utilizar **dados fictícios**, sem informações pessoais de clientes, credenciais ou identificadores sensíveis. A validação da nova versão Node.js em produção ainda depende da conclusão da auditoria.

## Documentação técnica

| Documento | Conteúdo |
| --- | --- |
| [Arquitetura](docs/ARQUITETURA.md) | Componentes e fluxo de dados |
| [Módulos e Permissões](docs/MODULOS_E_PERMISSOES.md) | Áreas e perfis de acesso |
| [Instalação](docs/INSTALACAO.md) | Preparação do ambiente local |
| [Banco de Dados](docs/BANCO_DE_DADOS.md) | Tabelas, migrações e políticas |
| [Segurança](docs/SEGURANCA.md) | Controles e limites de segurança |
| [Testes](docs/TESTES.md) | Estratégia e cenários de validação |
| [Deploy e Rollback](docs/DEPLOY_E_ROLLBACK.md) | Publicação e recuperação |
| [Operação](docs/OPERACAO.md) | Manutenção, observabilidade e incidentes |
| [Checklist de Segurança](SECURITY_CHECKLIST.md) | Verificações antes da publicação |
| [Changelog](CHANGELOG.md) | Histórico de mudanças documentadas |

## Limitações e trabalhos em andamento

- **Isolamento entre empresas e lojas:** a listagem de produtos foi conferida nas interfaces de duas empresas e há políticas RLS por empresa; faltam testes diretos de API e auditoria completa por loja, módulo e função.
- **Convites e gestão de usuários:** a rota de convites já existe e recebeu validações adicionais; ainda faltam testes automatizados, tratamento completo de convites com perfil pendente e validação de ativação em produção.
- **Exportação:** os fluxos de exportação para Excel ainda não estão completos na versão Node.js.
- **Testes Node.js:** suíte automatizada e script `npm test` pendentes.
- **Reprodução do ambiente:** migrações históricas pendentes de recuperação.
- **Publicação comercial:** condicionada à revisão de segurança, ao backup e aos testes finais de deploy.

## Linguagens do repositório

O repositório reúne **JavaScript, Python, HTML, CSS e SQL**, incluindo a implementação Node.js e arquivos da versão anterior em Flask. A distribuição percentual muda conforme novas versões e documentos são adicionados; consulte as estatísticas atuais do GitHub para os números mais recentes.

## Desenvolvedora

**[Raquel Gonçalo Dias Costa](https://github.com/raquelgoncalo)** — Desenvolvedora Full Stack.

*Projeto desenvolvido com foco em controle operacional, organização de código, rastreabilidade e evolução responsável de segurança.*
