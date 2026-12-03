# Plano de testes

## Estado atual

A inspeção local do projeto identificou scripts `start` e `build`, sem script `test` e sem arquivos `*.test.js`, `*.test.mjs`, `*.spec.js` ou `*.spec.mjs` na busca feita. **Nenhuma suíte automatizada foi executada.**

## Estratégia

### 1. Testes de unidade
- Validação de nomes, quantidades, campos numéricos e identificadores;
- Normalização de entradas do formulário;
- Cálculo de saldo e regras de negócio isoladas (quando extraíveis);
- Validação dos campos aceitos em convites.

### 2. Testes de integração
- Login, expiração, logout e contas inativas;
- Criação e ativação de convites, inclusive falha parcial;
- Criação, edição e status de produtos;
- Entradas/saídas com triggers, saldo e auditoria;
- Fluxo de pedidos, aprovação, expedição, recebimento e notas de saída.

### 3. Segurança multiempresas
Para cada módulo e operação, autenticar uma conta da Empresa 01 e tentar ler/alterar um registro da Empresa 02. Repetir no sentido inverso. Requisições devem ser rejeitadas ou retornar nenhum registro, sem alteração dos dados.

### 4. Testes do navegador
- Responsividade em desktop, tablet e celular;
- Navegação por teclado e acessibilidade básica;
- Mensagens de erro sem revelar informações sensíveis;
- CSRF ausente/inválido; URLs alteradas; ID de outra empresa.

## Evidências

Documentar: data, versão/commit, ambiente, usuário de teste (sem e-mail privado), ação, resultado esperado, resultado obtido, evidência e responsável.

## Critério mínimo de liberação

Todos os testes críticos de autenticação, isolamento multiempresas, operações financeiras/estoque, convites e rollback devem passar. Se um teste crítico falhar, bloquear a publicação para clientes e registrar correção.
