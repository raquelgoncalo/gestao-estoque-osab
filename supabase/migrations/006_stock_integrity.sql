-- ============================================================
-- 006_stock_integrity.sql
-- VERSÃO CORRIGIDA
--
-- Integridade e endurecimento das regras de estoque.
--
-- Não altera registros existentes durante a migration,
-- evitando gerar auditoria sem usuário autenticado.
-- ============================================================

begin;


-- ============================================================
-- 1. PROTEÇÃO DE CAMPOS CRÍTICOS DO PRODUTO
-- ============================================================

create or replace function public.protect_product_critical_fields()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_role public.app_role;
    v_has_movements boolean;
begin

    v_role := public.my_role();


    -- ========================================================
    -- ATIVAR / DESATIVAR
    -- ========================================================

    if new.ativo is distinct from old.ativo then

        if v_role not in ('admin', 'gestor') then
            raise exception
                'somente admin ou gestor pode ativar ou desativar produtos';
        end if;

        if new.ativo = false then
            new.desativado_em := now();
        else
            new.desativado_em := null;
        end if;

    end if;


    -- ========================================================
    -- PROTEGER desativado_em
    --
    -- Não permitimos manipulação independente desse campo.
    -- Ele deve acompanhar o status ativo.
    -- ========================================================

    if new.desativado_em is distinct from old.desativado_em
       and new.ativo is not distinct from old.ativo
    then
        raise exception
            'desativado_em nao pode ser alterado diretamente';
    end if;


    -- ========================================================
    -- ESTOQUE INICIAL
    --
    -- Depois da primeira movimentação, alterar estoque inicial
    -- destruiria a consistência histórica.
    -- ========================================================

    if new.estoque_inicial
       is distinct from old.estoque_inicial
    then

        select exists (
            select 1
            from public.stock_movements m
            where m.product_id = old.id
        )
        into v_has_movements;

        if v_has_movements then
            raise exception
                'estoque inicial nao pode ser alterado apos existirem movimentacoes';
        end if;

    end if;


    return new;

end;
$$;


revoke all
on function public.protect_product_critical_fields()
from public;


drop trigger if exists
protect_product_critical_fields_trigger
on public.products;


create trigger protect_product_critical_fields_trigger
before update
on public.products
for each row
execute function public.protect_product_critical_fields();


-- ============================================================
-- 2. VALIDAÇÃO UNIVERSAL DAS MOVIMENTAÇÕES
--
-- Esta validação acontece no PostgreSQL.
--
-- Portanto, mesmo que alguém tente contornar o Flask,
-- a regra continua existindo no banco.
-- ============================================================

create or replace function public.validate_stock_movement()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_active boolean;
    v_type text;
    v_initial numeric;
    v_balance numeric;
begin

    -- Uma movimentação por produto por vez.
    perform pg_advisory_xact_lock(new.product_id);


    select
        p.ativo,
        p.tipo_item,
        p.estoque_inicial
    into
        v_active,
        v_type,
        v_initial
    from public.products p
    where p.id = new.product_id;


    if not found then
        raise exception
            'produto inexistente';
    end if;


    -- Produto desativado permanece no histórico,
    -- mas não aceita novas movimentações.
    if not v_active then
        raise exception
            'produto desativado nao pode receber nova movimentacao';
    end if;


    -- Serviços ficam fora do estoque físico.
    if v_type <> 'produto' then
        raise exception
            'servico nao participa do controle fisico de estoque';
    end if;


    if new.quantidade is null
       or new.quantidade <= 0
    then
        raise exception
            'quantidade deve ser maior que zero';
    end if;


    -- ========================================================
    -- SAÍDA
    -- ========================================================

    if new.tipo = 'saida' then

        select
            v_initial
            +
            coalesce(
                sum(
                    case m.tipo

                        when 'entrada'
                            then m.quantidade

                        when 'saida'
                            then -m.quantidade

                        when 'ajuste'
                            then m.quantidade

                        else 0

                    end
                ),
                0
            )
        into v_balance
        from public.stock_movements m
        where m.product_id = new.product_id;


        if new.quantidade > v_balance then
            raise exception
                'saida superior ao estoque disponivel';
        end if;

    end if;


    return new;

end;
$$;


revoke all
on function public.validate_stock_movement()
from public;


drop trigger if exists
validate_stock_movement_trigger
on public.stock_movements;


create trigger validate_stock_movement_trigger
before insert
on public.stock_movements
for each row
execute function public.validate_stock_movement();


-- ============================================================
-- 3. RPC OFICIAL DE MOVIMENTAÇÃO - V2
--
-- Representa os campos da aba Entradas e Saídas:
--
-- Data
-- Nota / NF
-- Produto
-- Entrada / Saída
-- Destino
-- Detalhes
-- ============================================================

create or replace function public.register_stock_movement_v2(
    p_product_id bigint,
    p_type public.movement_type,
    p_quantity numeric,
    p_invoice text default null,
    p_destination text default null,
    p_details text default null,
    p_occurred_at timestamptz default now()
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_role public.app_role;
    v_movement_id bigint;
begin

    v_role := public.my_role();


    -- ========================================================
    -- PERMISSÃO
    -- ========================================================

    if v_role not in (
        'admin',
        'gestor',
        'estoque'
    )
    then
        raise exception
            'operacao nao autorizada';
    end if;


    -- ========================================================
    -- ENTRADA / SAÍDA
    --
    -- Ajuste será implementado separadamente.
    -- ========================================================

    if p_type not in (
        'entrada'::public.movement_type,
        'saida'::public.movement_type
    )
    then
        raise exception
            'tipo de movimentacao invalido';
    end if;


    if p_quantity is null
       or p_quantity <= 0
    then
        raise exception
            'quantidade deve ser maior que zero';
    end if;


    if p_occurred_at is null then
        raise exception
            'data da movimentacao e obrigatoria';
    end if;


    -- ========================================================
    -- INSERÇÃO
    --
    -- O trigger validate_stock_movement executará uma segunda
    -- camada de validação antes da gravação.
    -- ========================================================

    insert into public.stock_movements (
        product_id,
        tipo,
        quantidade,
        nota,
        nota_fiscal,
        destino,
        detalhes,
        ocorrido_em,
        created_by
    )
    values (
        p_product_id,
        p_type,
        p_quantity,

        nullif(
            trim(p_invoice),
            ''
        ),

        nullif(
            trim(p_invoice),
            ''
        ),

        nullif(
            trim(p_destination),
            ''
        ),

        nullif(
            trim(p_details),
            ''
        ),

        p_occurred_at,
        auth.uid()
    )
    returning id
    into v_movement_id;


    return v_movement_id;

end;
$$;


-- ============================================================
-- 4. PERMISSÃO DA RPC V2
-- ============================================================

revoke all
on function public.register_stock_movement_v2(
    bigint,
    public.movement_type,
    numeric,
    text,
    text,
    text,
    timestamptz
)
from public;


revoke all
on function public.register_stock_movement_v2(
    bigint,
    public.movement_type,
    numeric,
    text,
    text,
    text,
    timestamptz
)
from anon;


grant execute
on function public.register_stock_movement_v2(
    bigint,
    public.movement_type,
    numeric,
    text,
    text,
    text,
    timestamptz
)
to authenticated;


-- ============================================================
-- 5. DESATIVAR RPC ANTIGA PARA O APLICATIVO
--
-- Não apagamos a função antiga.
-- Apenas retiramos o uso pelo cliente.
-- ============================================================

revoke execute
on function public.register_stock_movement(
    bigint,
    public.movement_type,
    numeric,
    text,
    text
)
from authenticated;


revoke execute
on function public.register_stock_movement(
    bigint,
    public.movement_type,
    numeric,
    text,
    text
)
from anon;


-- ============================================================
-- 6. MOVIMENTAÇÕES SÃO IMUTÁVEIS
-- ============================================================

revoke update, delete
on public.stock_movements
from authenticated;

revoke update, delete
on public.stock_movements
from anon;


-- ============================================================
-- 7. PRODUTOS NÃO SÃO EXCLUÍDOS
--
-- Utilizamos ativo/desativado.
-- ============================================================

revoke delete
on public.products
from authenticated;

revoke delete
on public.products
from anon;


-- ============================================================
-- 8. ÍNDICES
-- ============================================================

create index if not exists
idx_stock_movements_product_occurred
on public.stock_movements (
    product_id,
    ocorrido_em desc
);


create index if not exists
idx_stock_movements_invoice
on public.stock_movements (
    nota_fiscal
)
where nota_fiscal is not null;


-- ============================================================
-- FINAL
-- ============================================================

commit;