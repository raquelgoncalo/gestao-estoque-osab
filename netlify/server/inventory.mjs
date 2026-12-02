import Decimal from "decimal.js";
import { Router } from "express";
import { readAll } from "./dashboard.mjs";

const financialRoles = new Set(["admin", "gestor", "compras"]);

export function inventoryRouter({ views, requireActiveSession }) {
  const router = Router();

  router.get("/", requireActiveSession, async (request, response) => {
    const { database, profile } = response.locals;

    if (profile.role === "cliente") {
      return response
        .status(403)
        .send("Seu perfil não pode consultar o inventário.");
    }

    const showValues = financialRoles.has(profile.role);
    const columns =
      "id,legacy_id,nome,familia,codigo,descricao,unidade,estoque_inicial,estoque_minimo,ativo";

    const selection = showValues
      ? columns + ",product_financials(valor_unitario)"
      : columns;

    const [products, movements] = await Promise.all([
      readAll(() => database.from("products").select(selection)),
      readAll(() =>
        database.from("stock_movements").select("product_id,tipo,quantidade"),
      ),
    ]);

    const balances = new Map(
      products.map((product) => [
        product.id,
        new Decimal(product.estoque_inicial ?? 0),
      ]),
    );

    for (const movement of movements) {
      const balance = balances.get(movement.product_id);
      if (!balance) continue;

      const quantity = movement.quantidade ?? 0;

      if (movement.tipo === "saida") {
        balances.set(movement.product_id, balance.minus(quantity));
      } else if (movement.tipo === "entrada" || movement.tipo === "ajuste") {
        balances.set(movement.product_id, balance.plus(quantity));
      }
    }

    products.sort((left, right) =>
      left.nome.localeCompare(right.nome, "pt-BR"),
    );

    const inventory = products.map((product) => {
      const balance = balances.get(product.id);

      return {
        ...product,
        saldo: balance.toString(),
        baixo: balance.lte(product.estoque_minimo ?? 0),
        valor_unitario: product.product_financials?.valor_unitario ?? null,
      };
    });

    response.send(
      views.render("inventario.html", {
        produtos: inventory,
        role: profile.role,
        profile,
        hide_export: true,
        csrf_token: () => request.session.csrf,
        get_flashed_messages: () => [],
      }),
    );
  });

  return router;
}
