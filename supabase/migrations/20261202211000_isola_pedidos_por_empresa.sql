BEGIN;
SET LOCAL lock_timeout = '5s';

-- Mantém as permissões existentes por papel, estado do pedido e loja.
ALTER TABLE public.pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedido_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estoque_reservas ENABLE ROW LEVEL SECURITY;

CREATE POLICY osab_escopo_empresa ON public.pedidos AS RESTRICTIVE FOR ALL TO authenticated
USING ((SELECT public.is_platform_admin()) OR empresa_id = (SELECT public.my_empresa_id()))
WITH CHECK ((SELECT public.is_platform_admin()) OR empresa_id = (SELECT public.my_empresa_id()));

CREATE POLICY osab_escopo_empresa ON public.pedido_itens AS RESTRICTIVE FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.pedidos p
        JOIN public.products pr ON pr.empresa_id = p.empresa_id
        WHERE p.id = pedido_itens.pedido_id AND pr.id = pedido_itens.produto_id
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.pedidos p
        JOIN public.products pr ON pr.empresa_id = p.empresa_id
        WHERE p.id = pedido_itens.pedido_id AND pr.id = pedido_itens.produto_id
    )
);

CREATE POLICY osab_escopo_empresa ON public.estoque_reservas AS RESTRICTIVE FOR ALL TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.pedido_itens i
        WHERE i.id = estoque_reservas.pedido_item_id
          AND i.pedido_id = estoque_reservas.pedido_id
          AND i.produto_id = estoque_reservas.produto_id
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.pedido_itens i
        WHERE i.id = estoque_reservas.pedido_item_id
          AND i.pedido_id = estoque_reservas.pedido_id
          AND i.produto_id = estoque_reservas.produto_id
    )
);

CREATE POLICY osab_bloqueia_anon ON public.pedidos AS RESTRICTIVE FOR ALL TO anon
USING (false) WITH CHECK (false);
CREATE POLICY osab_bloqueia_anon ON public.pedido_itens AS RESTRICTIVE FOR ALL TO anon
USING (false) WITH CHECK (false);
CREATE POLICY osab_bloqueia_anon ON public.estoque_reservas AS RESTRICTIVE FOR ALL TO anon
USING (false) WITH CHECK (false);

-- Aplica somente os trechos de validação às funções em execução.
DO $migration$
DECLARE
    assinatura text;
    definicao text;
    troca record;
    partes text[];
BEGIN
    FOR assinatura IN SELECT unnest(ARRAY[
        'analisar_pedido(bigint)',
        'iniciar_separacao_pedido(bigint)',
        'rejeitar_pedido(bigint,text)',
        'expedir_pedido(bigint,text)',
        'enviar_pedido(bigint)',
        'adicionar_item_pedido(bigint,bigint,numeric,text)'
    ]) LOOP
        definicao := pg_get_functiondef(('public.' || assinatura)::regprocedure);
        partes := regexp_split_to_array(
            definicao,
            'where id = p_pedido_id[[:space:]]+for update;'
        );
        IF cardinality(partes) <> 2 THEN
            RAISE EXCEPTION 'A definição de % mudou. Confira a função antes de aplicar.', assinatura;
        END IF;

        definicao := partes[1] ||
            'where id = p_pedido_id
            and (public.is_platform_admin() or empresa_id = public.my_empresa_id())
            for update;' || partes[2];

        IF assinatura LIKE 'enviar_pedido(%' OR assinatura LIKE 'adicionar_item_pedido(%' THEN
            IF strpos(definicao, 'v_pedido.solicitado_por <> v_user') = 0 THEN
                RAISE EXCEPTION 'A verificação de solicitante em % mudou.', assinatura;
            END IF;
            definicao := replace(
                definicao, 'v_pedido.solicitado_por <> v_user',
                'v_pedido.solicitado_por is distinct from v_user'
            );
        END IF;

        IF assinatura LIKE 'adicionar_item_pedido(%' THEN
            partes := regexp_split_to_array(definicao, 'where p[.]id = p_produto_id');
            IF cardinality(partes) <> 2 THEN
                RAISE EXCEPTION 'A verificação de produto em % mudou.', assinatura;
            END IF;
            definicao := partes[1] ||
                'where p.id = p_produto_id and p.empresa_id = v_pedido.empresa_id' || partes[2];
        END IF;

        EXECUTE definicao;
    END LOOP;

    definicao := pg_get_functiondef('public.remover_item_pedido(bigint)'::regprocedure);
    FOR troca IN SELECT * FROM (VALUES
        ('where pi.id = p_item_id;', 'where pi.id = p_item_id
         and (public.is_platform_admin() or p.empresa_id = public.my_empresa_id())
         for update of p;'),
        ('v_solicitado_por <> v_user', 'v_solicitado_por is distinct from v_user')
    ) AS alteracoes(antigo, novo) LOOP
        IF strpos(definicao, troca.antigo) = 0 THEN
            RAISE EXCEPTION 'A definição de remover_item_pedido mudou. Confira antes de aplicar.';
        END IF;
        definicao := replace(definicao, troca.antigo, troca.novo);
    END LOOP;
    EXECUTE definicao;
END
$migration$;

COMMIT;
