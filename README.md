# Gestão de Estoque OSAB

<img width="1920" height="1430" alt="image" src="https://github.com/user-attachments/assets/72a00069-5276-42bf-ba59-fb2db34c0e00" />


Aplicação Flask + Supabase construída a partir da estrutura funcional da planilha de gestão de estoque. O banco é normalizado; os meses são derivados das datas, em vez de duplicar doze blocos de colunas.

## Módulos
- Painel com filtros de ano/mês e gráfico de movimentações.
- Produtos com cadastro, edição, ativação/desativação, filtros e agrupamentos.
- Entradas e Saídas com histórico, NF, destino, detalhes e filtros por período.
- Inventário com saldo calculado, mínimo, status e valores somente para perfis financeiros.
- Controle automático com necessidade de reposição e visão mensal Jan–Dez.
- Panorama e relatórios consolidados.
- Controle NF e pagamentos.
- Fornecedores.
- Produtos/Serviços/Fornecedores com ficha técnica e separação de dados comerciais.
- Histórico de Compras.
- Usuários e Auditoria.
- Download em Excel nas telas, respeitando as permissões do usuário.

## Instalação no Windows

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
py -m pip install --upgrade pip
py -m pip install -r requirements.txt
Copy-Item .env.example .env
py run.py
```

Preencha o `.env` apenas localmente. Nunca envie o conteúdo dele em mensagens, prints ou commits.

## Banco
O projeto depende das migrations já aplicadas no Supabase. Não reaplique migrations antigas em um banco existente sem conferir o histórico. As regras críticas de estoque, RLS e funções/RPC devem permanecer no PostgreSQL.

## Segurança
Leia `SECURITY.md` antes de usar dados reais e `DEPLOYMENT.md` antes de publicar.

## Git
O `.gitignore` exclui segredos, sessões, ambientes Python, planilhas, CSVs, bancos locais, exports, backups e arquivos temporários. A versão empresarial deve permanecer em repositório privado.

## Observação
Nenhuma aplicação conectada à internet tem risco zero. Antes do uso empresarial, valide RLS por perfil, MFA, backup/restauração, HTTPS e os fluxos de autorização com contas de teste separadas.

<a href="https://gestao-estoque-m7s4.onrender.com/">Live Preview</a>
========
