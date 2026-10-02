-- Execute esta migration APOS 001_initial.sql.
-- Se 001 ja foi executada no seu projeto atual, execute apenas esta 002.
begin;

create or replace function public.register_stock_movement(
    p_product_id bigint,
    p_tipo public.movement_type,
    p_quantidade numeric,
    p_nota text default null,
    p_destino text default null
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_initial numeric(14,3);
    v_balance numeric(14,3);
    v_id bigint;
begin
    if public.my_role() not in ('admin','gestor','estoque') then
        raise exception 'operacao nao autorizada';
    end if;
    if p_tipo not in ('entrada','saida') then
        raise exception 'tipo invalido';
    end if;
    if p_quantidade is null or p_quantidade <= 0 then
        raise exception 'quantidade invalida';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(p_product_id);

    select p.estoque_inicial into v_initial
      from public.products p
     where p.id = p_product_id and p.ativo = true;
    if not found then
        raise exception 'produto inexistente ou inativo';
    end if;

    select v_initial + coalesce(sum(
        case m.tipo
            when 'entrada' then m.quantidade
            when 'saida' then -m.quantidade
            when 'ajuste' then m.quantidade
        end
    ), 0)
    into v_balance
    from public.stock_movements m
    where m.product_id = p_product_id;

    if p_tipo = 'saida' and p_quantidade > v_balance then
        raise exception 'saldo insuficiente';
    end if;

    insert into public.stock_movements(product_id,tipo,quantidade,nota,destino,created_by)
    values (p_product_id,p_tipo,p_quantidade,nullif(p_nota,''),nullif(p_destino,''),(select auth.uid()))
    returning id into v_id;

    return v_id;
end;
$$;
revoke all on function public.register_stock_movement(bigint,public.movement_type,numeric,text,text) from public;
grant execute on function public.register_stock_movement(bigint,public.movement_type,numeric,text,text) to authenticated;

create or replace function public.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_id text;
begin
    v_id := coalesce((case when tg_op='DELETE' then old.id else new.id end)::text, null);
    insert into public.audit_log(user_id,acao,entidade,entidade_id,metadata)
    values ((select auth.uid()), lower(tg_op), tg_table_name, v_id, '{}'::jsonb);
    return case when tg_op='DELETE' then old else new end;
end;
$$;
revoke all on function public.write_audit_log() from public;

drop trigger if exists audit_products on public.products;
create trigger audit_products after insert or update on public.products for each row execute function public.write_audit_log();
drop trigger if exists audit_stock_movements on public.stock_movements;
create trigger audit_stock_movements after insert on public.stock_movements for each row execute function public.write_audit_log();
drop trigger if exists audit_suppliers on public.suppliers;
create trigger audit_suppliers after insert or update on public.suppliers for each row execute function public.write_audit_log();
drop trigger if exists audit_invoices on public.invoices;
create trigger audit_invoices after insert or update on public.invoices for each row execute function public.write_audit_log();

commit;
