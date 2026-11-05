
-- =====================================================
-- OSAB - SEGURANÇA DOS ESTABELECIMENTOS
-- Migration 008
-- =====================================================

BEGIN;

-- Função que verifica se o usuário pertence
-- a determinado estabelecimento.
CREATE OR REPLACE FUNCTION public.is_organization_member(
    p_organization_id BIGINT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.organization_users ou
        WHERE ou.organization_id = p_organization_id
          AND ou.user_id = (SELECT auth.uid())
    );
$$;

REVOKE ALL
ON FUNCTION public.is_organization_member(BIGINT)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.is_organization_member(BIGINT)
TO authenticated;

-- Acesso à tabela de estabelecimentos.
GRANT SELECT, INSERT, UPDATE
ON public.organizations
TO authenticated;

GRANT USAGE, SELECT
ON SEQUENCE public.organizations_id_seq
TO authenticated;

-- Acesso aos vínculos entre usuários e estabelecimentos.
GRANT SELECT, INSERT, DELETE
ON public.organization_users
TO authenticated;

-- Somente gerente cadastra estabelecimentos.
CREATE POLICY organizations_insert
ON public.organizations
FOR INSERT TO authenticated
WITH CHECK (public.my_role() = 'admin');

-- Gerente e almoxarifado visualizam todos;
-- cliente visualiza somente o seu estabelecimento.
CREATE POLICY organizations_select
ON public.organizations
FOR SELECT TO authenticated
USING (
    public.my_role() IN ('admin', 'estoque')
    OR (
        public.my_role() = 'cliente'
        AND public.is_organization_member(id)
    )
);

-- Somente gerente edita estabelecimentos.
CREATE POLICY organizations_update
ON public.organizations
FOR UPDATE TO authenticated
USING (public.my_role() = 'admin')
WITH CHECK (public.my_role() = 'admin');

-- Gerente administra vínculos.
CREATE POLICY organization_users_admin
ON public.organization_users
FOR ALL TO authenticated
USING (public.my_role() = 'admin')
WITH CHECK (public.my_role() = 'admin');

-- Cliente visualiza somente seu próprio vínculo.
CREATE POLICY organization_users_self
ON public.organization_users
FOR SELECT TO authenticated
USING (
    user_id = (SELECT auth.uid())
);

COMMIT;
