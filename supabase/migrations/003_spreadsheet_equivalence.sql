-- Equivalência funcional com a planilha original.
-- Não importa nenhum dado real.
-- Executar após 001_initial.sql e 002_stock_security.sql.

begin;


-- =========================================================
-- DETALHES OPERACIONAIS DO PRODUTO
-- =========================================================

create table if not exists public.product_details (
    product_id bigint primary key
        references public.products(id)
        on delete cascade,

    item_numero text,
    marcas_aprovadas text,
    marcas_reprovadas text,
    ultima_compra date,

    consumo_mensal numeric(14,3)
        not null
        default 0
        check (consumo_mensal >= 0),

    onde_usado text,
    como_usado text,
    unidade_compra text,

    cobertura_estoque_meses numeric(14,2)
        check (
            cobertura_estoque_meses is null
            or cobertura_estoque_meses >= 0
        ),

    imagem_url text,

    updated_at timestamptz
        not null
        default now()
);


-- =========================================================
-- INFORMAÇÕES COMERCIAIS DO PRODUTO
--
-- Separadas dos dados operacionais para que usuários
-- de estoque não recebam informações comerciais.
-- =========================================================

create table if not exists public.product_commercial_details (
    product_id bigint primary key
        references public.products(id)
        on delete cascade,

    local_compra text,
    contato_vendedor text,
    endereco_fornecedor text,
    forma_pagamento text,
    tipo_entrega text,

    updated_at timestamptz
        not null
        default now()
);


-- =========================================================
-- HISTÓRICO DE COMPRAS
-- =========================================================

create table if not exists public.purchase_history (
    id bigint
        generated always as identity
        primary key,

    product_id bigint
        not null
        references public.products(id),

    supplier_id bigint
        references public.suppliers(id),

    data_compra date
        not null,

    quantidade numeric(14,3)
        not null
        check (quantidade > 0),

    preco_unitario numeric(14,4)
        check (
            preco_unitario is null
            or preco_unitario >= 0
        ),

    valor_total numeric(14,2)
        check (
            valor_total is null
            or valor_total >= 0
        ),

    consumo_previsto numeric(14,3)
        check (
            consumo_previsto is null
            or consumo_previsto >= 0
        ),

    consumo_real numeric(14,3)
        check (
            consumo_real is null
            or consumo_real >= 0
        ),

    estoque_apos numeric(14,3),

    observacao text,

    created_by uuid
        not null
        default auth.uid()
        references auth.users(id),

    created_at timestamptz
        not null
        default now()
);


-- =========================================================
-- RLS
-- =========================================================

alter table public.product_details
    enable row level security;

alter table public.product_commercial_details
    enable row level security;

alter table public.purchase_history
    enable row level security;


-- Remove acesso padrão.

revoke all
on table
    public.product_details,
    public.product_commercial_details,
    public.purchase_history
from anon, authenticated;


-- =========================================================
-- PRIVILÉGIOS DE TABELA
-- =========================================================

grant select, insert, update
on public.product_details
to authenticated;

grant select, insert, update
on public.product_commercial_details
to authenticated;

grant select, insert
on public.purchase_history
to authenticated;


-- Apenas a sequence criada para purchase_history.

grant usage, select
on sequence public.purchase_history_id_seq
to authenticated;


-- =========================================================
-- PRODUCT_DETAILS
--
-- Dados operacionais:
-- admin
-- gestor
-- estoque
-- compras
-- consulta
-- =========================================================

drop policy if exists product_details_read
on public.product_details;

create policy product_details_read
on public.product_details
for select
to authenticated
using (
    public.my_role() in (
        'admin',
        'gestor',
        'estoque',
        'compras',
        'consulta'
    )
);


drop policy if exists product_details_insert
on public.product_details;

create policy product_details_insert
on public.product_details
for insert
to authenticated
with check (
    public.my_role() in (
        'admin',
        'gestor',
        'estoque',
        'compras'
    )
);


drop policy if exists product_details_update
on public.product_details;

create policy product_details_update
on public.product_details
for update
to authenticated
using (
    public.my_role() in (
        'admin',
        'gestor',
        'estoque',
        'compras'
    )
)
with check (
    public.my_role() in (
        'admin',
        'gestor',
        'estoque',
        'compras'
    )
);


-- =========================================================
-- PRODUCT_COMMERCIAL_DETAILS
--
-- Estoque e consulta não enxergam estes dados.
-- =========================================================

drop policy if exists product_commercial_read
on public.product_commercial_details;

create policy product_commercial_read
on public.product_commercial_details
for select
to authenticated
using (
    public.my_role() in (
        'admin',
        'gestor',
        'compras'
    )
);


drop policy if exists product_commercial_insert
on public.product_commercial_details;

create policy product_commercial_insert
on public.product_commercial_details
for insert
to authenticated
with check (
    public.my_role() in (
        'admin',
        'gestor',
        'compras'
    )
);


drop policy if exists product_commercial_update
on public.product_commercial_details;

create policy product_commercial_update
on public.product_commercial_details
for update
to authenticated
using (
    public.my_role() in (
        'admin',
        'gestor',
        'compras'
    )
)
with check (
    public.my_role() in (
        'admin',
        'gestor',
        'compras'
    )
);


-- =========================================================
-- PURCHASE_HISTORY
--
-- Contém preços e valores.
-- Portanto estoque e consulta não têm acesso.
-- =========================================================

drop policy if exists purchase_history_read
on public.purchase_history;

create policy purchase_history_read
on public.purchase_history
for select
to authenticated
using (
    public.my_role() in (
        'admin',
        'gestor',
        'compras'
    )
);


drop policy if exists purchase_history_insert
on public.purchase_history;

create policy purchase_history_insert
on public.purchase_history
for insert
to authenticated
with check (
    public.my_role() in (
        'admin',
        'gestor',
        'compras'
    )
    and created_by = (select auth.uid())
);


-- Histórico de compras é histórico.
-- Não concedemos UPDATE/DELETE pela Data API.


-- =========================================================
-- ÍNDICES
-- =========================================================

create index if not exists
    idx_stock_movements_product_date
on public.stock_movements (
    product_id,
    ocorrido_em desc
);


create index if not exists
    idx_purchase_history_product_date
on public.purchase_history (
    product_id,
    data_compra desc
);


create index if not exists
    idx_purchase_history_supplier_date
on public.purchase_history (
    supplier_id,
    data_compra desc
);


create index if not exists
    idx_invoices_vencimento
on public.invoices (
    vencimento
);


-- =========================================================
-- AUDITORIA
-- =========================================================

drop trigger if exists audit_product_details
on public.product_details;

create trigger audit_product_details
after insert or update
on public.product_details
for each row
execute function public.write_audit_log();


drop trigger if exists audit_product_commercial_details
on public.product_commercial_details;

create trigger audit_product_commercial_details
after insert or update
on public.product_commercial_details
for each row
execute function public.write_audit_log();


drop trigger if exists audit_purchase_history
on public.purchase_history;

create trigger audit_purchase_history
after insert
on public.purchase_history
for each row
execute function public.write_audit_log();


commit;