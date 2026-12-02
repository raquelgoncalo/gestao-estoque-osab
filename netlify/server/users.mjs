import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { readAll } from "./dashboard.mjs";

const profileFields = "id,nome,role,ativo,created_at";
const companyRoles = new Map([
  ["admin", "Administrador"],
  ["gestor", "Gerente do almoxarifado"],
  ["estoque", "Assistente do almoxarifado"],
  ["cliente", "Cliente"],
  ["compras", "Compras"],
  ["consulta", "Consulta"],
]);

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function usersRouter({ views, requireActiveSession, checkCsrf, inviteAccount }) {
  const router = Router();

  router.use(requireActiveSession, async (request, response, next) => {
    const { database, profile } = response.locals;
    if (profile.role !== "admin") {
      return response.status(403).send("Só administradores podem acessar esta tela.");
    }

    let scope = profile;
    if (["empresa_id", "plataforma_admin"].some((field) => !Object.hasOwn(profile, field))) {
      const { data, error } = await database.from("profiles")
        .select("empresa_id,plataforma_admin")
        .eq("id", request.session.userId)
        .single();
      if (error) throw error;
      scope = data;
    }

    response.locals.isPlatformAdmin = scope.plataforma_admin === true;
    response.locals.companyId = scope.empresa_id;
    next();
  });

  router.get("/", async (request, response) => {
    const { database, companyId, isPlatformAdmin } = response.locals;
    const userId = request.session.userId;
    const canInvite = Boolean(inviteAccount) && companyId != null && !isPlatformAdmin;

    const users = await readAll(() => {
      const query = database.from("profiles").select(profileFields);
      if (isPlatformAdmin) return query;
      if (companyId == null) return query.eq("id", userId);
      return query.eq("empresa_id", companyId);
    });
    users.sort((left, right) =>
      (left.nome ?? "").localeCompare(right.nome ?? "", "pt-BR"),
    );

    const stores = canInvite
      ? await readAll(() => database.from("lojas").select("id,nome,tipo")
        .eq("empresa_id", companyId).eq("ativo", true))
      : [];
    const messages = request.session.usersFlash ? [request.session.usersFlash] : [];
    delete request.session.usersFlash;
    if (companyId == null && !isPlatformAdmin) {
      messages.push(["error", "Sua conta não está vinculada a uma empresa. A lista exibe apenas sua conta."]);
    } else if (!inviteAccount && !isPlatformAdmin) {
      messages.push(["error", "O envio de convites ainda não está configurado no servidor."]);
    } else if (canInvite && !stores.length) {
      messages.push(["error", "Cadastre uma loja ativa para convidar usuários."]);
    }

    response.send(views.render("usuarios.html", {
      usuarios: users,
      currentUserId: userId,
      estabelecimentos: stores,
      perfisCadastro: Array.from(companyRoles, ([value, label]) => ({ value, label })),
      nodeInviteEnabled: canInvite && stores.length > 0,
      readOnlyUsers: true,
      hide_export: true,
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => messages,
    }));
  });

  const inviteLimit = rateLimit({
    windowMs: 60_000,
    limit: 5,
    keyGenerator: (request) => request.session.userId,
    message: "Muitos convites em pouco tempo. Aguarde um minuto.",
  });

  router.post("/convites", checkCsrf, inviteLimit, async (request, response, next) => {
    const { database, companyId, isPlatformAdmin } = response.locals;
    if (companyId == null || isPlatformAdmin) {
      return response.status(403).send("Use uma conta administrativa vinculada a uma empresa.");
    }
    if (!inviteAccount) return response.status(503).send("Convites indisponíveis no servidor.");

    function finish(type, message) {
      request.session.usersFlash = [type, message];
      request.session.save((error) => {
        if (error) return next(error);
        response.redirect(303, "/usuarios");
      });
    }

    const nome = text(request.body?.nome);
    const email = text(request.body?.email).toLowerCase();
    const role = text(request.body?.role);
    const storeId = text(request.body?.loja_id);

    if (!nome || nome.length > 150 || email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
        || !companyRoles.has(role) || !/^[1-9]\d{0,18}$/.test(storeId)
        || BigInt(storeId) > 9_223_372_036_854_775_807n) {
      return finish("error", "Confira o nome, o e-mail, o perfil e a loja.");
    }

    const { data: store, error } = await database.from("lojas").select("id,empresa_id")
      .eq("id", storeId).eq("empresa_id", companyId).eq("ativo", true).maybeSingle();
    if (error) throw error;
    if (!store) return finish("error", "Selecione uma loja ativa da sua empresa.");

    const result = await inviteAccount({
      email, nome, role, empresa_id: companyId, loja_id: storeId,
    });
    return finish(result.ok ? "success" : "error", result.message);
  });

  return router;
}
