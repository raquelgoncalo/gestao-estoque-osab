# Módulos e permissões

## Módulos identificados nas rotas Node.js

| Área | Rota | Uso |
|---|---|---|
| Dashboard | `/dashboard` | Indicadores do sistema |
| Produtos | `/produtos` | Cadastro e consulta |
| Movimentações | `/movimentacoes` | Entradas e saídas |
| Inventário | `/inventario` | Saldo e conferência |
| Controle | `/controle` | Acompanhamento de estoque |
| Fornecedores | `/fornecedores` | Cadastro e consulta |
| Compras / NF | `/compras` | Controle de documentos |
| Relatórios | `/relatorios` | Indicadores e consultas |
| Catálogo | `/catalogo` | Produtos por estabelecimento |
| Histórico de compras | `/historico-compras` | Registros de aquisição |
| Estabelecimentos | `/estabelecimentos` | Lojas e organizações |
| Usuários | `/usuarios` | Visualização e convites |
| Auditoria | `/auditoria` | Eventos operacionais |

## Papéis encontrados

`admin`, `gestor`, `estoque`, `cliente`, `compras`, `consulta`.

**Regras observadas no código:**
- Produtos: leitura da tela para `admin` e `estoque`; cadastro/edição somente `admin` no Node.js.
- Usuários: rota disponível ao perfil `admin`; convites de empresa exigem vínculo empresarial e loja ativa da própria empresa.
- Dashboard: papéis `admin`, `gestor`, `estoque`, `compras`, `consulta`.

**Atenção:** políticas no banco podem ter permissões diferentes das regras de tela. A matriz definitiva deve ser construída a partir do código de cada módulo, RPCs, grants e RLS. Não inferir autorizações com base apenas em links de menu.

## Matriz de revisão (preencher após testes)

| Operação | Papel | Mesmo tenant | Outro tenant | Evidência |
|---|---|---|---|---|
| Listar produtos | admin | Em validação | Deve negar | Teste API pendente |
| Editar produto | admin | Em validação | Deve negar | Teste API pendente |
| Alterar status | admin | Em validação | Deve negar | RPC pendente |
| Convidar usuário | admin empresa | Em validação | Deve negar | Teste convite pendente |
| Consultar relatórios | perfis habilitados | Pendente | Deve negar | Pendente |
| Pedidos e expedição | perfis habilitados | Pendente | Deve negar | Pendente |

Toda regra deve produzir testes positivos e negativos, inclusive requisições com IDs pertencentes a outra empresa.
