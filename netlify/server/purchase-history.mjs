import Decimal from "decimal.js";
import { Router } from "express";
import { readAll } from "./dashboard.mjs";
import { invoiceRoles } from "./invoices.mjs";

const path = "/historico-compras";
const columns =
  "id,data_compra,quantidade,preco_unitario,valor_total,consumo_previsto,consumo_real,products(nome,codigo),suppliers(nome)";

const identifier = /^[1-9]\d{0,18}$/;
const quantityFormat = /^\d{1,11}(\.\d{1,3})?$/;
const priceFormat = /^\d{1,10}(\.\d{1,4})?$/;

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) {
    return false;
  }

  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function purchaseHistoryRouter({ views, requireActiveSession, checkCsrf }) {
  const router = Router();

  router.use(requireActiveSession, (_request, response, next) => {
    if (!invoiceRoles.has(response.locals.profile.role)) {
      return response.status(403).send(
        "Seu perfil não pode acessar o histórico de compras.",
      );
    }
    next();
  });

  router.get("/", async (request, response) => {
    const { database } = response.locals;

    const [products, suppliers, purchases] = await Promise.all([
      readAll(() => database.from("products").select("id,nome,codigo").eq("ativo", true)),
      readAll(() => database.from("suppliers").select("id,nome").eq("ativo", true)),
      database.from("purchase_history").select(columns)
        .order("data_compra", { ascending: false })
        .order("id", { ascending: false })
        .limit(500),
    ]);

    if (purchases.error) throw purchases.error;

    const compareNames = (left, right) => left.nome.localeCompare(right.nome, "pt-BR");
    const message = request.session.purchaseHistoryFlash;
    delete request.session.purchaseHistoryFlash;

    response.send(views.render("historico_compras.html", {
      compras: purchases.data ?? [],
      produtos: products.sort(compareNames),
      fornecedores: suppliers.sort(compareNames),
      hide_export: true,
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => message ? [message] : [],
    }));
  });

  router.post("/", checkCsrf, async (request, response, next) => {
    const { database } = response.locals;

    const read = (field) => {
      const value = request.body[field];
      return typeof value === "string" ? value.trim() : "";
    };

    const number = (field) => read(field).replace(",", ".");
    const productId = read("product_id");
    const supplierId = read("supplier_id");
    const purchaseDate = read("data_compra");
    const quantity = number("quantidade");
    const price = number("preco_unitario");
    const expected = number("consumo_previsto") || "0";
    const actual = number("consumo_real") || "0";

    let message = ["error", "Revise o produto, o fornecedor, a data e os valores."];

    if (
      identifier.test(productId)
      && (!supplierId || identifier.test(supplierId))
      && isValidDate(purchaseDate)
      && quantityFormat.test(quantity)
      && Number(quantity) > 0
      && (!price || priceFormat.test(price))
      && quantityFormat.test(expected)
      && quantityFormat.test(actual)
    ) {
      const total = price ? new Decimal(quantity).times(price).toFixed(2) : null;

      if (total !== null && new Decimal(total).gte("1000000000000")) {
        message = ["error", "O valor total da compra excede o limite permitido."];
      } else {
        const { error } = await database.from("purchase_history").insert({
          product_id: productId,
          supplier_id: supplierId || null,
          data_compra: purchaseDate,
          quantidade: quantity,
          preco_unitario: price || null,
          valor_total: total,
          consumo_previsto: expected,
          consumo_real: actual,
          observacao: read("observacao") || null,
          created_by: request.session.userId,
        });

        if (error) {
          message = [
            "error",
            "Não foi possível confirmar a compra. Confira o histórico antes de repetir.",
          ];
        } else {
          message = ["success", "Compra adicionada ao histórico."];

          if (price) {
            const result = await database.from("product_financials").upsert({
              product_id: productId,
              valor_unitario: price,
            });

            if (result.error) {
              message = [
                "error",
                "Compra registrada. O valor unitário do produto ficou sem atualização.",
              ];
            }
          }
        }
      }
    }

    request.session.purchaseHistoryFlash = message;
    request.session.save((error) => {
      if (error) return next(error);
      response.redirect(303, path);
    });
  });

  return router;
}
