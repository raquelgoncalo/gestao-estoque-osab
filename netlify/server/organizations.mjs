import { Router } from "express";

const organizationTypes = new Set(["loja", "funeraria", "almoxarifado"]);
const fields = "id,nome,tipo,cnpj,telefone,endereco,ativo,created_at";

export function organizationsRouter({ views, requireActiveSession, checkCsrf }) {
  const router = Router();
  router.use(requireActiveSession);

  router.get("/", async (request, response) => {
    const { database, profile } = response.locals;
    if (!["admin", "estoque", "cliente"].includes(profile.role)) {
      return response.status(403).send("Seu perfil não pode consultar estabelecimentos.");
    }

    let query = database.from("organizations");
    if (profile.role === "cliente") {
      query = query
        .select(`${fields},organization_users!inner(user_id)`)
        .eq("organization_users.user_id", request.session.userId);
    } else {
      query = query.select(fields);
    }

    const { data, error } = await query.order("nome");
    const messages = request.session.organizationFlash
      ? [request.session.organizationFlash]
      : [];
    delete request.session.organizationFlash;

    if (error) {
      messages.push(["error", "Não foi possível carregar os estabelecimentos."]);
    }

    response.status(error ? 503 : 200).send(
      views.render("estabelecimentos.html", {
        estabelecimentos: error ? [] : data,
        profile,
        pode_gerenciar: profile.role === "admin",
        hide_export: true,
        csrf_token: () => request.session.csrf,
        get_flashed_messages: () => messages,
      }),
    );
  });

  router.post("/", checkCsrf, async (request, response, next) => {
    const { database, profile } = response.locals;
    if (profile.role !== "admin") {
      return response.status(403).send("Só administradores podem cadastrar estabelecimentos.");
    }

    const read = (field) =>
      typeof request.body[field] === "string" ? request.body[field].trim() : "";
    const nome = read("nome");
    const tipo = read("tipo");
    const cnpj = read("cnpj");
    const telefone = read("telefone");
    const endereco = read("endereco");

    if (
      !nome || nome.length > 200 || !organizationTypes.has(tipo) ||
      cnpj.length > 20 || telefone.length > 25 || endereco.length > 300
    ) {
      request.session.organizationFlash = ["error", "Confira o nome, o tipo e o tamanho dos campos."];
    } else {
      const { error } = await database.from("organizations").insert({
        nome, tipo, cnpj: cnpj || null, telefone: telefone || null,
        endereco: endereco || null, ativo: true,
      });
      request.session.organizationFlash = error
        ? ["error", "Não foi possível cadastrar o estabelecimento."]
        : ["success", "Estabelecimento cadastrado com sucesso."];
    }

    request.session.save((error) => {
      if (error) return next(error);
      response.redirect(303, "/estabelecimentos");
    });
  });

  return router;
}
