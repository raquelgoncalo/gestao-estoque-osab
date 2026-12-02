import Decimal from "decimal.js";
import { Router } from "express";
import { readAll } from "./dashboard.mjs";
import { invoiceRoles } from "./invoices.mjs";

export const reportRoles = new Set(["admin", "estoque"]);

export function reportsRouter({ views, requireActiveSession }) {
  const router = Router();

  router.get("/", requireActiveSession, async (request, response) => {
    const { database, profile } = response.locals;

    if (!reportRoles.has(profile.role)) {
      return response.status(403).send("Seu perfil não pode acessar o Panorama.");
    }

    const showFinancials = invoiceRoles.has(profile.role);
    const fields = "id,nome,estoque_inicial,estoque_minimo";
    const selection = showFinancials
      ? fields + ",product_financials(valor_unitario)"
      : fields;

    const [products, movements, invoices] = await Promise.all([
      readAll(() => database.from("products").select(selection).eq("ativo", true)),
      readAll(() => database.from("stock_movements")
        .select("product_id,tipo,quantidade,ocorrido_em")),
      showFinancials
        ? readAll(() => database.from("invoices")
          .select("id,numero,vencimento,valor,status_documento,status_pagamento"))
        : [],
    ]);

    const balances = new Map(products.map((product) => [
      product.id,
      {
        saldo: new Decimal(product.estoque_inicial ?? 0),
        consumo: new Decimal(0),
      },
    ]));
    const monthly = new Map();

    for (const movement of movements) {
      const { product_id: productId, tipo, ocorrido_em: occurredAt } = movement;
      if (!["entrada", "saida", "ajuste"].includes(tipo)) continue;

      const quantity = new Decimal(movement.quantidade ?? 0);
      const product = balances.get(productId);

      if (product) {
        product.saldo = tipo === "saida"
          ? product.saldo.minus(quantity)
          : product.saldo.plus(quantity);

        if (tipo === "saida") product.consumo = product.consumo.plus(quantity);
      }

      const month = occurredAt?.slice(0, 7);
      if (tipo === "ajuste" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? "")) {
        continue;
      }

      const totals = monthly.get(month) ?? {
        entrada: new Decimal(0),
        saida: new Decimal(0),
      };

      totals[tipo] = totals[tipo].plus(quantity);
      monthly.set(month, totals);
    }

    let totalStockValue = new Decimal(0);

    const inventory = products.map((product) => {
      const { saldo, consumo } = balances.get(product.id);

      if (showFinancials) {
        const price = product.product_financials?.valor_unitario ?? 0;
        totalStockValue = totalStockValue.plus(saldo.times(price));
      }

      return {
        nome: product.nome,
        estoque_minimo: product.estoque_minimo,
        saldo: saldo.toString(),
        consumo: consumo.toString(),
        baixo: saldo.lte(product.estoque_minimo ?? 0),
      };
    });

    const months = [...monthly.keys()].sort().slice(-12).map((month) => {
      const { entrada, saida } = monthly.get(month);
      return {
        mes: month,
        entrada: entrada.toString(),
        saida: saida.toString(),
      };
    });

    const monthlyMax = months.reduce(
      (max, month) => Math.max(max, Number(month.entrada), Number(month.saida)),
      1,
    );

    invoices.sort((left, right) =>
      (left.vencimento ?? "9999-12-31").localeCompare(right.vencimento ?? "9999-12-31"),
    );

    response.send(views.render("relatorios.html", {
      meses: months,
      maxv: monthlyMax,
      inventario: inventory,
      notas: invoices,
      total_stock_value: showFinancials ? totalStockValue.toString() : null,
      hide_export: true,
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => [],
    }));
  });

  return router;
}
