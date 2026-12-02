BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

DO $migration$
DECLARE
    vinculo record;
    tabela text;
    quantidade_fks integer;
    nome_fk text;
    definicao_fk text;
    nova_definicao text;
    acao_valida boolean;
    escopo text := '((SELECT public.is_platform_admin())
                     OR empresa_id = (SELECT public.my_empresa_id()))';
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'notas_saida'
          AND policyname = 'osab_escopo_empresa'
    ) THEN
        RAISE EXCEPTION 'Aplique primeiro a migração de Notas de Saída.';
    END IF;

    ALTER TABLE public.pedido_itens
        ADD CONSTRAINT osab_pedido_itens_id_pedido_produto_key UNIQUE (id, pedido_id, produto_id);

    FOR vinculo IN SELECT * FROM (VALUES
        ('estoque_lojas', 'loja_id', 'lojas', 'empresa_id', 'empresa_id'),
        ('loja_produtos', 'loja_id', 'lojas', 'empresa_id', 'empresa_id'),
        ('loja_stock_movements', 'loja_id', 'lojas', 'empresa_id', 'empresa_id'),
        ('estoque_lojas', 'produto_id', 'products', 'empresa_id', 'empresa_id'),
        ('loja_produtos', 'produto_id', 'products', 'empresa_id', 'empresa_id'),
        ('loja_stock_movements', 'produto_id', 'products', 'empresa_id', 'empresa_id'),
        ('loja_stock_movements', 'pedido_id', 'pedidos', 'empresa_id, loja_id', 'empresa_id, loja_id'),
        ('loja_stock_movements', 'pedido_item_id', 'pedido_itens', 'pedido_id, produto_id', 'pedido_id, produto_id')
    ) AS chaves(tabela, coluna, destino, colunas_origem, colunas_destino) LOOP
        SELECT count(*), min(c.conname::text), min(pg_get_constraintdef(c.oid)),
               bool_and(c.confdeltype IN ('a', 'r', 'c') AND c.confupdtype IN ('a', 'r'))
        INTO quantidade_fks, nome_fk, definicao_fk, acao_valida
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attname = vinculo.coluna
        WHERE c.conrelid = format('public.%I', vinculo.tabela)::regclass
          AND c.confrelid = format('public.%I', vinculo.destino)::regclass
          AND c.contype = 'f' AND c.conkey = ARRAY[a.attnum];

        nova_definicao := format(
            'FOREIGN KEY (%I, %s) REFERENCES public.%I(id, %s)',
            vinculo.coluna, vinculo.colunas_origem, vinculo.destino, vinculo.colunas_destino
        );

        IF quantidade_fks = 0 AND vinculo.destino = 'products' THEN
            EXECUTE format(
                'ALTER TABLE public.%I ADD CONSTRAINT %I %s',
                vinculo.tabela, 'osab_' || vinculo.tabela || '_produto_empresa_fkey', nova_definicao
            );
        ELSE
            IF quantidade_fks <> 1 OR acao_valida IS DISTINCT FROM true THEN
                RAISE EXCEPTION 'Chave estrangeira inesperada em public.%.%',
                    vinculo.tabela, vinculo.coluna;
            END IF;
            nova_definicao := regexp_replace(
                definicao_fk,
                format('^FOREIGN KEY [(]%s[)] REFERENCES (public[.])?%s[(]id[)]',
                       vinculo.coluna, vinculo.destino),
                nova_definicao
            );
            IF nova_definicao = definicao_fk THEN
                RAISE EXCEPTION 'Definição de chave inesperada em public.%.%',
                    vinculo.tabela, vinculo.coluna;
            END IF;
            EXECUTE format(
                'ALTER TABLE public.%I DROP CONSTRAINT %I, ADD CONSTRAINT %I %s',
                vinculo.tabela, nome_fk, nome_fk, nova_definicao
            );
        END IF;
    END LOOP;

    FOREACH tabela IN ARRAY ARRAY['estoque_lojas', 'loja_produtos', 'loja_stock_movements'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
        EXECUTE format(
            'CREATE POLICY osab_escopo_empresa ON public.%I AS RESTRICTIVE
             FOR ALL TO authenticated USING (%s)', tabela, escopo
        );
        EXECUTE format(
            'CREATE POLICY osab_bloqueia_anon ON public.%I AS RESTRICTIVE
             FOR ALL TO anon USING (false)', tabela
        );
    END LOOP;
END
$migration$;

ALTER TABLE public.loja_stock_movements
    ADD CONSTRAINT osab_loja_movimento_item_exige_pedido
    CHECK (pedido_item_id IS NULL OR pedido_id IS NOT NULL);

NOTIFY pgrst, 'reload schema';
COMMIT;
