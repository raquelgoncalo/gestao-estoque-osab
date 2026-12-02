import { Router } from "express";
import { readAll } from "./dashboard.mjs";

export const invoiceRoles = new Set(["admin", "gestor", "compras"]);

const textFields = [
  "numero", "pedido", "cnpj", "romaneio", "familia", "descricao",
  "status_documento", "status_pagamento",
];

const dateFields = ["emissao", "recebimento", "vencimento", "enviado_financeiro"];

const invoiceColumns =
  "id,numero,pedido,cnpj,romaneio,familia,descricao,emissao,recebimento,vencimento,enviado_financeiro,valor,status_documento,status_pagamento,suppliers(nome)";

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) {
    return false;
  }

  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function invoicesRouter({ views, requireActiveSession, checkCsrf }) {
  const router = Router();

  router.use(requireActiveSession, (_request, response, next) => {
    if (!invoiceRoles.has(response.locals.profile.role)) {
      return response.status(403).send("Seu perfil não pode acessar o Controle NF.");
    }
    next();
  });

  router.get("/", async (request, response) => {
    const { database } = response.locals;

    const [suppliers, invoices] = await Promise.all([
      readAll(() => database.from("suppliers").select("id,nome").eq("ativo", true)),
      database.from("invoices").select(invoiceColumns)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(200),
    ]);

    if (invoices.error) throw invoices.error;

    suppliers.sort((left, right) => left.nome.localeCompare(right.nome, "pt-BR"));

    const message = request.session.invoiceFlash;
    delete request.session.invoiceFlash;

    response.send(views.render("compras.html", {
      compras: invoices.data ?? [],
      fornecedores: suppliers,
      hide_export: true,
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => message ? [message] : [],
    }));
  });

  router.post("/", checkCsrf, async (request, response, next) => {
    const read = (field) => {
      const value = request.body[field];
      return typeof value === "string" ? value.trim() || null : null;
    };

    const fields = [...textFields, ...dateFields];
    const invoice = Object.fromEntries(fields.map((field) => [field, read(field)]));
    const supplierId = read("supplier_id");
    const value = read("valor")?.replace(",", ".") ?? null;

    let message = ["error", "Revise o fornecedor, o valor e as datas."];

    const datesAreValid = dateFields.every(
      (field) => invoice[field] === null || validDate(invoice[field]),
    );
    const supplierIsValid = supplierId === null || /^[1-9]\d{0,18}$/.test(supplierId);
    const valueIsValid = value === null || /^\d{1,12}(\.\d{1,2})?$/.test(value);

    if (datesAreValid && supplierIsValid && valueIsValid) {
      const { error } = await response.locals.database.from("invoices").insert({
        ...invoice,
        supplier_id: supplierId,
        valor: value ?? "0",
        created_by: request.session.userId,
      });

      message = error
        ? ["error", "Não foi possível confirmar o cadastro. Confira a lista antes de tentar novamente."]
        : ["success", "Documento de compra cadastrado."];
    }

    request.session.invoiceFlash = message;
    request.session.save((error) => {
      if (error) return next(error);
      response.redirect(303, "/compras");
    });
  });

  return router;
}
