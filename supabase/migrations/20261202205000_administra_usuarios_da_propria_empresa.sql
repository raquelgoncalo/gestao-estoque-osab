BEGIN;

DROP POLICY IF EXISTS osab_perfis_limite_empresa_loja ON public.profiles;
DROP POLICY IF EXISTS osab_perfis_admin_mesma_loja ON public.profiles;

CREATE POLICY osab_perfis_limite_empresa ON public.profiles
AS RESTRICTIVE FOR SELECT TO authenticated
USING (
    id = (SELECT auth.uid())
    OR (SELECT public.is_platform_admin())
    OR empresa_id = (SELECT public.my_empresa_id())
);

CREATE POLICY osab_perfis_admin_mesma_empresa ON public.profiles
FOR SELECT TO authenticated
USING (
    (SELECT public.my_role()) = 'admin'::public.app_role
    AND empresa_id = (SELECT public.my_empresa_id())
);

CREATE POLICY osab_lojas_limite_empresa ON public.lojas
AS RESTRICTIVE FOR SELECT TO authenticated
USING (
    (SELECT public.is_platform_admin())
    OR empresa_id = (SELECT public.my_empresa_id())
);

CREATE POLICY osab_lojas_admin_mesma_empresa ON public.lojas
FOR SELECT TO authenticated
USING (
    (SELECT public.my_role()) = 'admin'::public.app_role
    AND empresa_id = (SELECT public.my_empresa_id())
);

DROP POLICY IF EXISTS osab_bloqueia_anon ON public.profiles;
CREATE POLICY osab_bloqueia_anon ON public.profiles
AS RESTRICTIVE FOR SELECT TO anon USING (false);

CREATE POLICY osab_lojas_bloqueia_anon ON public.lojas
AS RESTRICTIVE FOR SELECT TO anon USING (false);

COMMIT;
