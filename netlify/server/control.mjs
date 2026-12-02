import Decimal from "decimal.js";
import { Router } from "express";
import { readAll } from "./dashboard.mjs";

const financialRoles = new Set(["admin", "gestor", "compras"]);
const productColumns = "id,nome,codigo,familia,estoque_inicial,estoque_minimo,ativo";

export function controlRouter({ views, requireActiveSession }) {
  const router = Router();

  router.get("/", requireActiveSession, async (request, response) => {
    const { database, profile } = response.locals;

    if (profile.role === "cliente") {
      return response.status(403).send(
        "Seu perfil não pode acessar o controle de estoque.",
      );
    }

    const showValues = financialRoles.has(profile.role);
    const selection = showValues
      ? productColumns + ",product_financials(valor_unitario)"
      : productColumns;

    const [products, movements] = await Promise.all([
      readAll(() => database.from("products").select(selection)),
      readAll(() =>
        database.from("stock_movements")
          .select("product_id,tipo,quantidade,ocorrido_em"),
      ),
    ]);

    const year = new Date().getFullYear();
    const currentYearPrefix = `${year}-`;
    const byProduct = new Map();

    for (const product of products) {
      byProduct.set(product.id, {
        saldo: new Decimal(product.estoque_inicial ?? 0),
        meses: Array.from({ length: 12 }, () => ({
          entrada: new Decimal(0),
          saida: new Decimal(0),
        })),
      });
    }

    for (const movement of movements) {
      const item = byProduct.get(movement.product_id);
      const { tipo, ocorrido_em: occurredAt } = movement;

      if (!item || !["entrada", "saida", "ajuste"].includes(tipo)) continue;

      const quantity = movement.quantidade ?? 0;
      item.saldo = tipo === "saida"
        ? item.saldo.minus(quantity)
        : item.saldo.plus(quantity);

      if (tipo === "ajuste" || !occurredAt?.startsWith(currentYearPrefix)) continue;

      const month = item.meses[Number(occurredAt.slice(5, 7)) - 1];
      if (month) month[tipo] = month[tipo].plus(quantity);
    }

    products.sort((left, right) => left.nome.localeCompare(right.nome, "pt-BR"));

    const items = products.map((product) => {
      const { saldo, meses } = byProduct.get(product.id);
      const unitPrice = showValues
        ? product.product_financials?.valor_unitario ?? 0
        : 0;

      return {
        nome: product.nome,
        codigo: product.codigo,
        familia: product.familia,
        ativo: product.ativo,
        saldo: saldo.toString(),
        baixo: product.ativo && saldo.lte(product.estoque_minimo ?? 0),
        valor_estoque: saldo.times(unitPrice).toString(),
        meses: meses.map(({ entrada, saida }) => ({
          entrada: entrada.toString(),
          saida: saida.toString(),
        })),
      };
    });

    response.send(views.render("controle.html", {
      itens: items,
      role: profile.role,
      profile,
      ano: year,
      hide_export: true,
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => [],
    }));
  });

  return router;
}
