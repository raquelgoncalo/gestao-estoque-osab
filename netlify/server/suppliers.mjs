import { Router } from "express";
import { readAll } from "./dashboard.mjs";

const writeRoles = new Set(["admin", "gestor", "compras"]);
export const supplierRoles = new Set([...writeRoles, "consulta"]);

export function suppliersRouter({ views, requireActiveSession, checkCsrf }) {
  const router = Router();

  router.use(requireActiveSession, (_request, response, next) => {
    if (!supplierRoles.has(response.locals.profile.role)) {
      return response.status(403).send("Seu perfil não pode consultar fornecedores.");
    }
    next();
  });

  router.get("/", async (request, response) => {
    const { database, profile } = response.locals;

    const suppliers = await readAll(() =>
      database.from("suppliers").select("id,nome,cnpj,contato,endereco,ativo"),
    );

    suppliers.sort((left, right) => left.nome.localeCompare(right.nome, "pt-BR"));

    const message = request.session.supplierFlash;
    delete request.session.supplierFlash;

    response.send(views.render("fornecedores.html", {
      fornecedores: suppliers,
      canManageSuppliers: writeRoles.has(profile.role),
      hide_export: true,
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => message ? [message] : [],
    }));
  });

  router.post("/", checkCsrf, async (request, response, next) => {
    const { database, profile } = response.locals;

    if (!writeRoles.has(profile.role)) {
      return response.status(403).send("Seu perfil não pode cadastrar fornecedores.");
    }

    const read = (field) => {
      const value = request.body[field];
      return typeof value === "string" ? value.trim() : "";
    };

    const nome = read("nome");
    let message = ["error", "Informe o nome do fornecedor."];

    if (nome) {
      const { error } = await database.from("suppliers").insert({
        nome,
        cnpj: read("cnpj") || null,
        contato: read("contato") || null,
        endereco: read("endereco") || null,
        ativo: true,
      });

      message = error
        ? ["error", "Não foi possível confirmar o cadastro. Confira a lista antes de tentar novamente."]
        : ["success", "Fornecedor cadastrado."];
    }

    request.session.supplierFlash = message;
    request.session.save((error) => {
      if (error) return next(error);
      response.redirect(303, "/fornecedores");
    });
  });

  return router;
}
