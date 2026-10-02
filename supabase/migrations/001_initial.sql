-- Migration inicial segura - Gestao de Estoque
begin;

create type public.app_role as enum ('admin','gestor','estoque','compras','consulta');
create type public.movement_type as enum ('entrada','saida','ajuste');

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 nome text, role public.app_role not null default 'consulta',
 ativo boolean not null default true, created_at timestamptz not null default now()
);
create table public.products (
 id bigint generated always as identity primary key, legacy_id text unique,
 nome text not null, familia text, codigo text, descricao text, unidade text,
 estoque_inicial numeric(14,3) not null default 0,
 estoque_minimo numeric(14,3) not null default 0,
 ativo boolean not null default true, created_at timestamptz not null default now()
);
create table public.product_financials (
 product_id bigint primary key references public.products(id) on delete cascade,
 valor_unitario numeric(14,4) not null default 0, updated_at timestamptz not null default now()
);
create table public.stock_movements (
 id bigint generated always as identity primary key,
 product_id bigint not null references public.products(id),
 tipo public.movement_type not null, quantidade numeric(14,3) not null check (quantidade > 0),
 nota text, destino text, ocorrido_em timestamptz not null default now(),
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.suppliers (
 id bigint generated always as identity primary key, nome text not null,
 cnpj text, contato text, endereco text, ativo boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.invoices (
 id bigint generated always as identity primary key, numero text, pedido text,
 supplier_id bigint references public.suppliers(id), cnpj text, romaneio text,
 familia text, descricao text, emissao date, recebimento date, vencimento date,
 enviado_financeiro date, valor numeric(14,2), status_documento text,
 status_pagamento text,
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.audit_log (
 id bigint generated always as identity primary key,
 user_id uuid not null default auth.uid() references auth.users(id),
 acao text not null, entidade text not null, entidade_id text,
 metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.product_financials enable row level security;
alter table public.stock_movements enable row level security;
alter table public.suppliers enable row level security;
alter table public.invoices enable row level security;
alter table public.audit_log enable row level security;

revoke all on table public.profiles, public.products, public.product_financials,
 public.stock_movements, public.suppliers, public.invoices, public.audit_log
 from anon, authenticated;

grant select on public.profiles to authenticated;
grant select,insert,update on public.products to authenticated;
grant select,insert,update on public.product_financials to authenticated;
grant select,insert on public.stock_movements to authenticated;
grant select,insert,update on public.suppliers to authenticated;
grant select,insert,update on public.invoices to authenticated;
grant select on public.audit_log to authenticated;
grant usage,select on all sequences in schema public to authenticated;

create or replace function public.my_role()
returns public.app_role language sql stable security definer set search_path=''
as $$
 select p.role from public.profiles p
 where p.id=(select auth.uid()) and p.ativo=true
$$;
revoke all on function public.my_role() from public;
grant execute on function public.my_role() to authenticated;

create policy profiles_read on public.profiles for select to authenticated
 using (id=(select auth.uid()) or public.my_role()='admin');

create policy products_read on public.products for select to authenticated
 using (public.my_role() is not null);
create policy products_insert on public.products for insert to authenticated
 with check (public.my_role() in ('admin','gestor','estoque'));
create policy products_update on public.products for update to authenticated
 using (public.my_role() in ('admin','gestor','estoque'))
 with check (public.my_role() in ('admin','gestor','estoque'));

create policy financials_read on public.product_financials for select to authenticated
 using (public.my_role() in ('admin','gestor','compras'));
create policy financials_insert on public.product_financials for insert to authenticated
 with check (public.my_role() in ('admin','gestor','compras'));
create policy financials_update on public.product_financials for update to authenticated
 using (public.my_role() in ('admin','gestor','compras'))
 with check (public.my_role() in ('admin','gestor','compras'));

create policy movements_read on public.stock_movements for select to authenticated
 using (public.my_role() is not null);
create policy movements_insert on public.stock_movements for insert to authenticated
 with check (public.my_role() in ('admin','gestor','estoque')
 and created_by=(select auth.uid()));

create policy suppliers_read on public.suppliers for select to authenticated
 using (public.my_role() in ('admin','gestor','compras','consulta'));
create policy suppliers_insert on public.suppliers for insert to authenticated
 with check (public.my_role() in ('admin','gestor','compras'));
create policy suppliers_update on public.suppliers for update to authenticated
 using (public.my_role() in ('admin','gestor','compras'))
 with check (public.my_role() in ('admin','gestor','compras'));

create policy invoices_read on public.invoices for select to authenticated
 using (public.my_role() in ('admin','gestor','compras'));
create policy invoices_insert on public.invoices for insert to authenticated
 with check (public.my_role() in ('admin','gestor','compras')
 and created_by=(select auth.uid()));
create policy invoices_update on public.invoices for update to authenticated
 using (public.my_role() in ('admin','gestor','compras'))
 with check (public.my_role() in ('admin','gestor','compras')
 and created_by=(select auth.uid()));

create policy audit_read on public.audit_log for select to authenticated
 using (public.my_role() in ('admin','gestor'));

commit;
