import { Router } from "express";
import { readAll } from "./dashboard.mjs";

export const productRoles = new Set(["admin", "estoque"]);

const fields = "id,nome,codigo,familia,descricao,unidade,estoque_inicial,estoque_minimo,ativo";

function readField(body, key) {
  return typeof body[key] === "string" ? body[key].trim() : "";
}

function stockValue(body, key) {
  const value = readField(body, key).replace(",", ".");
  return /^\d{1,11}(\.\d{1,3})?$/.test(value) ? value : null;
}

function productFields(body) {
  return {
    nome: readField(body, "nome"),
    codigo: readField(body, "codigo") || null,
    familia: readField(body, "familia") || null,
    descricao: readField(body, "descricao") || null,
    unidade: readField(body, "unidade").toUpperCase(),
    estoque_minimo: stockValue(body, "estoque_minimo"),
  };
}

function requireAdmin(_request, response, next) {
  if (response.locals.profile.role !== "admin") {
    return response.status(403).send("Só administradores podem alterar produtos.");
  }
  next();
}

function renderProductPage(request, response, views, template, data) {
  const profile = response.locals.profile;
  const message = request.session.productFlash;
  delete request.session.productFlash;

  response.send(views.render(template, {
    ...data,
    profile,
    can_manage_products: profile.role === "admin",
    hide_export: true,
    csrf_token: () => request.session.csrf,
    get_flashed_messages: () => message ? [message] : [],
  }));
}

function redirectWithMessage(request, response, next, path, message) {
  request.session.productFlash = message;
  request.session.save((error) => {
    if (error) return next(error);
    response.redirect(303, path);
  });
}

export function productsRouter({ views, requireActiveSession, checkCsrf }) {
  const router = Router();

  router.use(requireActiveSession, (_request, response, next) => {
    if (!productRoles.has(response.locals.profile.role)) {
      return response.status(403).send("Seu perfil não pode consultar os produtos.");
    }
    next();
  });

  router.param("produtoId", (_request, response, next, id) => {
    if (!/^[1-9]\d{0,18}$/.test(id)) {
      return response.status(404).send("Produto não encontrado.");
    }
    next();
  });

  router.get("/", async (request, response) => {
    const { database } = response.locals;
    const products = await readAll(() => database.from("products").select(fields));
    products.sort((left, right) => left.nome.localeCompare(right.nome, "pt-BR"));
    renderProductPage(request, response, views, "produtos.html", { produtos: products });
  });

  router.post("/", requireAdmin, checkCsrf, async (request, response, next) => {
    const product = productFields(request.body);
    const initialStock = stockValue(request.body, "estoque_inicial");

    let message = ["error", "Revise nome, unidade e os valores de estoque."];

    if (product.nome && product.unidade && product.estoque_minimo !== null
        && initialStock !== null) {
      const { error } = await response.locals.database.from("products")
        .insert({ ...product, estoque_inicial: initialStock, ativo: true });

      message = error
        ? ["error", "Não foi possível confirmar o cadastro. Confira a lista antes de repetir."]
        : ["success", "Produto cadastrado com sucesso."];
    }

    redirectWithMessage(request, response, next, "/produtos", message);
  });

  router.get("/:produtoId/editar", requireAdmin, async (request, response) => {
    const { data, error } = await response.locals.database.from("products")
      .select(fields).eq("id", request.params.produtoId).maybeSingle();

    if (error) throw error;
    if (!data) return response.status(404).send("Produto não encontrado.");

    renderProductPage(request, response, views, "editar_produto.html", { produto: data });
  });

  router.post("/:produtoId/editar", requireAdmin, checkCsrf, async (request, response, next) => {
    const product = productFields(request.body);
    const { produtoId } = request.params;

    if (!product.nome || !product.unidade || product.estoque_minimo === null) {
      return redirectWithMessage(request, response, next, `/produtos/${produtoId}/editar`, [
        "error", "Nome, unidade e estoque mínimo válido são obrigatórios.",
      ]);
    }

    const { data, error } = await response.locals.database.from("products")
      .update(product).eq("id", produtoId).select("id").maybeSingle();

    const message = error || !data
      ? ["error", "Não foi possível confirmar a edição do produto."]
      : ["success", "Produto atualizado com sucesso."];

    redirectWithMessage(request, response, next, "/produtos", message);
  });

  router.post("/:produtoId/status", requireAdmin, checkCsrf, async (request, response, next) => {
    const active = readField(request.body, "ativo");

    if (active !== "true" && active !== "false") {
      return redirectWithMessage(request, response, next, "/produtos", [
        "error", "Status de produto inválido.",
      ]);
    }

    const { error } = await response.locals.database.rpc("set_product_active_status", {
      p_product_id: request.params.produtoId,
      p_active: active === "true",
    });

    const message = error
      ? ["error", "Não foi possível confirmar a alteração de status."]
      : ["success", active === "true" ? "Produto ativado." : "Produto desativado."];

    redirectWithMessage(request, response, next, "/produtos", message);
  });

  return router;
}
