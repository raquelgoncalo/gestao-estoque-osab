import { Router } from "express";

export const movementRoles = new Set(["admin", "estoque"]);

const movementTypes = new Set(["entrada", "saida"]);

export function movementsRouter({ views, requireActiveSession, checkCsrf }) {
  const router = Router();

  router.use(requireActiveSession, (_request, response, next) => {
    if (!movementRoles.has(response.locals.profile.role)) {
      return response.status(403).send(
        "Seu perfil não pode acessar as movimentações.",
      );
    }

    next();
  });

  router.get("/", async (request, response) => {
    const { database, profile } = response.locals;

    const [products, movements] = await Promise.all([
      database
        .from("products")
        .select("id,nome,codigo")
        .eq("ativo", true)
        .eq("tipo_item", "produto")
        .order("nome"),
      database
        .from("stock_movements")
        .select(
          "id,product_id,tipo,quantidade,nota,nota_fiscal,destino,detalhes,ocorrido_em,products(nome,codigo)",
        )
        .order("ocorrido_em", { ascending: false })
        .order("id", { ascending: false })
        .limit(200),
    ]);

    const message = request.session.movementFlash;
    delete request.session.movementFlash;

    const messages = message ? [message] : [];
    const loadError = products.error || movements.error;

    if (loadError) {
      messages.push([
        "error",
        "Não foi possível carregar todas as movimentações. Tente novamente.",
      ]);
    }

    response.status(loadError ? 503 : 200).send(
      views.render("movimentacoes.html", {
        produtos: products.data ?? [],
        movimentacoes: movements.data ?? [],
        profile,
        hide_export: true,
        csrf_token: () => request.session.csrf,
        get_flashed_messages: () => messages,
      }),
    );
  });

  router.post("/", checkCsrf, async (request, response, next) => {
    const read = (field) =>
      typeof request.body[field] === "string" ? request.body[field].trim() : "";

    const productId = read("product_id");
    const type = read("tipo");
    const quantity = read("quantidade");
    const invoice = read("nota_fiscal");
    const destination = read("destino");
    const details = read("detalhes");
    const occurredAt = read("ocorrido_em");

    const validDate = !occurredAt || (
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(occurredAt)
      && Number.isFinite(Date.parse(occurredAt + "Z"))
      && new Date(occurredAt + "Z").toISOString().slice(0, 16) === occurredAt
    );

    let message;

    if (
      !/^[1-9]\d{0,18}$/.test(productId)
      || !movementTypes.has(type)
      || !/^\d{1,11}(\.\d{1,3})?$/.test(quantity)
      || Number(quantity) <= 0
      || !validDate
      || invoice.length > 120
      || destination.length > 200
      || details.length > 500
    ) {
      message = [
        "error",
        "Revise o produto, o tipo, a quantidade, a data e os tamanhos dos campos.",
      ];
    } else {
      const { error } = await response.locals.database.rpc(
        "register_stock_movement_v2",
        {
          p_product_id: productId,
          p_type: type,
          p_quantity: quantity,
          p_invoice: invoice || null,
          p_destination: destination || null,
          p_details: details || null,
          ...(occurredAt ? { p_occurred_at: occurredAt } : {}),
        },
      );

      if (!error) {
        message = ["success", "Movimentação registrada com sucesso."];
      } else if (error.message === "saida superior ao estoque disponivel") {
        message = ["error", "Estoque insuficiente para registrar esta saída."];
      } else {
        message = [
          "error",
          "Não foi possível confirmar a movimentação. Confira o histórico antes de tentar novamente.",
        ];
      }
    }

    request.session.movementFlash = message;

    request.session.save((error) => {
      if (error) return next(error);

      response.redirect(303, "/movimentacoes");
    });
  });

  return router;
}
