import Decimal from "decimal.js";

export async function readAll(query, orderColumn = "id") {
  const pageSize = 500;
  const rows = [];

  while (true) {
    const start = rows.length;
    const { data, error } = await query().order(orderColumn).range(start, start + pageSize - 1);
    if (error) throw error;
    if (!data.length) return rows;
    rows.push(...data);
  }
}

export async function buildDashboard(database) {
  const [products, movements] = await Promise.all([
    readAll(() =>
      database.from("products").select("id,estoque_inicial,estoque_minimo").eq("ativo", true),
    ),
    readAll(() =>
      database.from("stock_movements").select("product_id,tipo,quantidade,ocorrido_em"),
    ),
  ]);

  const balances = new Map(
    products.map((product) => [product.id, new Decimal(product.estoque_inicial ?? 0)]),
  );
  let entries = 0;
  let exits = 0;

  for (const movement of movements) {
    const { product_id: productId, tipo, quantidade } = movement;
    if (tipo === "entrada") entries += 1;
    if (tipo === "saida") exits += 1;
    if (!balances.has(productId) || !["entrada", "saida", "ajuste"].includes(tipo)) continue;
    const balance = balances.get(productId);
    const quantity = quantidade ?? 0;
    balances.set(productId, tipo === "saida" ? balance.minus(quantity) : balance.plus(quantity));
  }

  const lowStock = products.filter((product) =>
    balances.get(product.id).lte(product.estoque_minimo ?? 0),
  ).length;

  return {
    total_products: products.length,
    low_stock: lowStock,
    entries,
    exits,
    dashboard_movements: movements,
  };
}
