import { Router } from "express";
import { readAll } from "./dashboard.mjs";
import { invoiceRoles } from "./invoices.mjs";

export const catalogRoles = new Set([...invoiceRoles, "estoque", "consulta"]);
const writeRoles = new Set([...invoiceRoles, "estoque"]);

const detailFields = [
  "item_numero", "marcas_aprovadas", "marcas_reprovadas", "onde_usado",
  "como_usado", "unidade_compra", "imagem_url", "observacao",
];

const commercialFields = [
  "local_compra", "contato_vendedor", "endereco_fornecedor",
  "forma_pagamento", "tipo_entrega",
];

export function catalogRouter({ views, requireActiveSession, checkCsrf }) {
  const router = Router();

  router.use(requireActiveSession, (_request, response, next) => {
    if (!catalogRoles.has(response.locals.profile.role)) {
      return response.status(403).send("Seu perfil não pode acessar as fichas.");
    }
    next();
  });

  router.get("/", async (request, response) => {
    const { database, profile } = response.locals;

    const [products, details, commercial] = await Promise.all([
      readAll(() => database.from("products").select("id,nome,codigo").eq("ativo", true)),
      readAll(() => database.from("product_details")
        .select("*,products(nome,codigo)"), "product_id"),
      invoiceRoles.has(profile.role)
        ? readAll(() => database.from("product_commercial_details")
          .select(["product_id", ...commercialFields].join(",")), "product_id")
        : [],
    ]);

    products.sort((left, right) => left.nome.localeCompare(right.nome, "pt-BR"));

    const commercialByProduct = new Map(commercial.map((row) => [row.product_id, row]));
    const message = request.session.catalogFlash;
    delete request.session.catalogFlash;

    response.send(views.render("catalogo.html", {
      produtos: products,
      detalhes: details.map((row) => ({
        ...row,
        commercial: commercialByProduct.get(row.product_id) ?? {},
      })),
      role: profile.role,
      canManageCatalog: writeRoles.has(profile.role),
      hide_export: true,
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => message ? [message] : [],
    }));
  });

  router.post("/", checkCsrf, async (request, response, next) => {
    const { database, profile } = response.locals;

    if (!writeRoles.has(profile.role)) {
      return response.status(403).send("Seu perfil não pode atualizar fichas.");
    }

    const read = (field) => {
      const value = request.body[field];
      return typeof value === "string" ? value.trim() || null : null;
    };

    const productId = read("product_id");
    const consumption = read("consumo_mensal")?.replace(",", ".") ?? "0";
    const coverage = read("cobertura_estoque_meses")?.replace(",", ".") ?? "0";
    const lastPurchase = read("ultima_compra");
    const date = lastPurchase && new Date(lastPurchase + "T00:00:00Z");

    const validDate = lastPurchase === null || (
      /^\d{4}-\d{2}-\d{2}$/.test(lastPurchase)
      && !lastPurchase.startsWith("0000-")
      && Number.isFinite(date.getTime())
      && date.toISOString().slice(0, 10) === lastPurchase
    );

    let message = ["error", "Revise o produto, o consumo, a cobertura e a data."];

    if (
      /^[1-9]\d{0,18}$/.test(productId ?? "")
      && /^\d{1,11}(\.\d{1,3})?$/.test(consumption)
      && /^\d{1,12}(\.\d{1,2})?$/.test(coverage)
      && validDate
    ) {
      const detail = Object.fromEntries(detailFields.map((field) => [field, read(field)]));

      const { error } = await database.from("product_details").upsert({
        ...detail,
        product_id: productId,
        consumo_mensal: consumption,
        cobertura_estoque_meses: coverage,
        ultima_compra: lastPurchase,
      });

      if (error) {
        message = ["error", "Não foi possível confirmar a atualização da ficha."];
      } else {
        message = ["success", "Ficha do produto atualizada."];

        if (invoiceRoles.has(profile.role)) {
          const commercial = Object.fromEntries(
            commercialFields.map((field) => [field, read(field)]),
          );

          const result = await database.from("product_commercial_details").upsert({
            ...commercial,
            product_id: productId,
          });

          if (result.error) {
            message = [
              "error",
              "Dados operacionais salvos. Confira os dados comerciais e tente salvá-los novamente.",
            ];
          }
        }
      }
    }

    request.session.catalogFlash = message;
    request.session.save((error) => {
      if (error) return next(error);
      response.redirect(303, "/catalogo");
    });
  });

  return router;
}
