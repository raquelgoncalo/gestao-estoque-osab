
-- OSAB - Cadastro de estabelecimentos
-- Migration 007
-- Executar somente após verificar as migrations anteriores.

BEGIN;

CREATE TABLE IF NOT EXISTS public.organizations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome TEXT NOT NULL,
    tipo TEXT NOT NULL
        CHECK (tipo IN ('almoxarifado', 'loja', 'funeraria')),
    cnpj TEXT,
    telefone TEXT,
    endereco TEXT,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.organization_users (
    organization_id BIGINT NOT NULL
        REFERENCES public.organizations(id),
    user_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_organization_users_user
    ON public.organization_users(user_id);

ALTER TABLE public.organizations
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.organization_users
    ENABLE ROW LEVEL SECURITY;

-- Nenhum usuário comum recebe acesso automático.
REVOKE ALL ON public.organizations FROM anon, authenticated;
REVOKE ALL ON public.organization_users FROM anon, authenticated;

COMMIT;
