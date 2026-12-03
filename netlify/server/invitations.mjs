import { createClient } from "@supabase/supabase-js";

export function createAccountInviter({
  supabaseUrl,
  secretKey,
  publicUrl,
  secureCookies,
}) {
  if (!secretKey || !publicUrl) return undefined;

  let redirectTo;
  try {
    const base = new URL(publicUrl);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
    if (
      base.username ||
      base.password ||
      (base.protocol !== "https:" &&
        !(base.protocol === "http:" && local && !secureCookies))
    ) {
      return undefined;
    }
    redirectTo = new URL("/ativar-conta", base).href;
  } catch {
    return undefined;
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return async ({ email, nome, role, empresa_id, loja_id }) => {
    const allowedRoles = new Set([
      "admin",
      "gestor",
      "estoque",
      "cliente",
      "compras",
      "consulta",
    ]);

    const validCompany =
      Number.isSafeInteger(Number(empresa_id)) && Number(empresa_id) > 0;
    const validStore =
      Number.isSafeInteger(Number(loja_id)) && Number(loja_id) > 0;

    if (
      typeof email !== "string" ||
      typeof nome !== "string" ||
      !email.trim() ||
      !nome.trim() ||
      !allowedRoles.has(role) ||
      !validCompany ||
      !validStore
    ) {
      return {
        ok: false,
        message: "Dados do convite inválidos.",
      };
    }

    const { data, error } = await admin.auth.admin.inviteUserByEmail(
      email.trim().toLowerCase(),
      { redirectTo },
    );

    if (error || !data?.user?.id) {
      return {
        ok: false,
        message:
          "Não foi possível enviar o convite. Confira se o e-mail já está cadastrado.",
      };
    }

    const { error: profileError } = await admin.from("profiles").insert({
      id: data.user.id,
      nome: nome.trim(),
      role,
      empresa_id,
      loja_id,
      ativo: true,
      plataforma_admin: false,
    });

    if (profileError) {
      console.error("[OSAB] Convite com perfil pendente", {
        userId: data.user.id,
        errorCode: profileError.code ?? "erro",
      });

      return {
        ok: false,
        message:
          "Convite criado, mas o perfil ficou pendente. Contate o administrador para regularizar o cadastro antes de tentar novamente.",
      };
    }

    return {
      ok: true,
      message: "Usuário vinculado à empresa e convite enviado.",
    };
  };
}

export async function completeInvitation({ client, loadProfile, body }) {
  const { access_token, refresh_token, senha, confirmar_senha } = body ?? {};
  if (
    ![access_token, refresh_token, senha, confirmar_senha].every(
      (value) => typeof value === "string" && value.length > 0,
    ) ||
    senha.length < 12 ||
    senha.length > 128 ||
    senha !== confirmar_senha
  ) {
    return {
      status: 400,
      erro: "Confira os dados do convite e escolha uma senha de 12 a 128 caracteres.",
    };
  }

  const { data: sessionData, error: sessionError } =
    await client.auth.setSession({ access_token, refresh_token });
  if (sessionError || !sessionData?.session?.user?.id) {
    return { status: 401, erro: "Convite inválido ou expirado." };
  }

  const { data, error } = await client.auth.getUser();
  if (
    error ||
    !data?.user?.invited_at ||
    data.user.id !== sessionData.session.user.id
  ) {
    return { status: 401, erro: "Não foi possível validar o convite." };
  }

  const profile = await loadProfile(
    sessionData.session.access_token,
    data.user.id,
  );
  if (!profile?.ativo)
    return {
      status: 403,
      erro: "Conta ainda não autorizada pelo administrador.",
    };

  const { error: passwordError } = await client.auth.updateUser({
    password: senha,
  });
  return passwordError
    ? {
        status: 400,
        erro: "O Supabase recusou a senha. Revise os requisitos e tente novamente.",
      }
    : { status: 200, sucesso: true };
}
