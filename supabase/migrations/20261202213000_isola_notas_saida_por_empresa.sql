BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;

DO $migration$
DECLARE
    vinculo record;
    nome_fk text;
    definicao text;
    nova_definicao text;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'pedidos'
          AND policyname = 'osab_escopo_empresa'
    ) THEN
        RAISE EXCEPTION 'Aplique primeiro a migração de Pedidos por Empresa.';
    END IF;

    ALTER TABLE public.pedidos
        ADD CONSTRAINT osab_pedidos_id_empresa_loja_key UNIQUE (id, empresa_id, loja_id);

    FOR vinculo IN SELECT * FROM (VALUES
        ('pedidos', 'loja_id', 'lojas', 'empresa_id'),
        ('notas_saida', 'loja_id', 'lojas', 'empresa_id'),
        ('notas_saida', 'pedido_id', 'pedidos', 'empresa_id, loja_id')
    ) AS chaves(tabela, coluna, destino, colunas_escopo) LOOP
        SELECT c.conname, pg_get_constraintdef(c.oid)
        INTO STRICT nome_fk, definicao
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attname = vinculo.coluna
        WHERE c.conrelid = format('public.%I', vinculo.tabela)::regclass
          AND c.confrelid = format('public.%I', vinculo.destino)::regclass
          AND c.contype = 'f' AND c.conkey = ARRAY[a.attnum]
          AND c.confdeltype IN ('a', 'r', 'c') AND c.confupdtype IN ('a', 'r');

        nova_definicao := regexp_replace(
            definicao,
            format('^FOREIGN KEY [(]%s[)] REFERENCES (public[.])?%s[(]id[)]',
                   vinculo.coluna, vinculo.destino),
            format('FOREIGN KEY (%I, %s) REFERENCES public.%I(id, %s)',
                   vinculo.coluna, vinculo.colunas_escopo, vinculo.destino, vinculo.colunas_escopo)
        );
        IF nova_definicao = definicao THEN
            RAISE EXCEPTION 'Chave estrangeira inesperada em public.%.%.',
                vinculo.tabela, vinculo.coluna;
        END IF;

        EXECUTE format(
            'ALTER TABLE public.%I DROP CONSTRAINT %I, ADD CONSTRAINT %I %s',
            vinculo.tabela, nome_fk, nome_fk, nova_definicao
        );
    END LOOP;
END
$migration$;

ALTER TABLE public.notas_saida ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nota_saida_itens ENABLE ROW LEVEL SECURITY;

CREATE POLICY osab_escopo_empresa ON public.notas_saida AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT public.is_platform_admin()) OR empresa_id = (SELECT public.my_empresa_id()));

CREATE POLICY osab_escopo_empresa ON public.nota_saida_itens AS RESTRICTIVE FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.notas_saida n
        JOIN public.products p ON p.empresa_id = n.empresa_id
        WHERE n.id = nota_saida_itens.nota_saida_id AND p.id = nota_saida_itens.produto_id
    )
);

CREATE POLICY osab_bloqueia_anon ON public.notas_saida AS RESTRICTIVE FOR ALL TO anon
USING (false);
CREATE POLICY osab_bloqueia_anon ON public.nota_saida_itens AS RESTRICTIVE FOR ALL TO anon
USING (false);

-- A checagem estrutural também roda em gravações efetuadas por funções privilegiadas.
CREATE FUNCTION public.osab_valida_empresa_item_nota()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.notas_saida n
        JOIN public.products p ON p.empresa_id = n.empresa_id
        WHERE n.id = NEW.nota_saida_id AND p.id = NEW.produto_id
    ) THEN
        RAISE EXCEPTION 'Produto indisponível para esta nota de saída.';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.osab_valida_empresa_item_nota() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER osab_valida_empresa_item_nota
BEFORE INSERT OR UPDATE OF nota_saida_id, produto_id ON public.nota_saida_itens
FOR EACH ROW EXECUTE FUNCTION public.osab_valida_empresa_item_nota();

NOTIFY pgrst, 'reload schema';
COMMIT;
