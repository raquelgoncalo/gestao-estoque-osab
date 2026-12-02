import { randomBytes, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import express from "express";
import { rateLimit } from "express-rate-limit";
import session from "express-session";
import nunjucks from "nunjucks";
import { buildDashboard } from "./dashboard.mjs";
import { organizationsRouter } from "./organizations.mjs";
import { movementRoles, movementsRouter } from "./movements.mjs";
import { inventoryRouter } from "./inventory.mjs";
import { controlRouter } from "./control.mjs";
import { supplierRoles, suppliersRouter } from "./suppliers.mjs";
import { invoiceRoles, invoicesRouter } from "./invoices.mjs";
import { reportRoles, reportsRouter } from "./reports.mjs";
import { catalogRoles, catalogRouter } from "./catalog.mjs";
import { purchaseHistoryRouter } from "./purchase-history.mjs";
import { usersRouter } from "./users.mjs";
import { completeInvitation, createAccountInviter } from "./invitations.mjs";
import { auditRouter } from "./audit.mjs";
import { productRoles, productsRouter } from "./products.mjs";

export function createApp({ templateDirectory, staticDirectory, store, secureCookies = false }) {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, NODE_SESSION_SECRET } = process.env;

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !NODE_SESSION_SECRET || NODE_SESSION_SECRET.length < 32) {
    throw new Error("Configure SUPABASE_URL, SUPABASE_ANON_KEY e NODE_SESSION_SECRET.");
  }

  const app = express();
  const views = nunjucks.configure(
    templateDirectory,
    { autoescape: true },
  );
  const dashboardRoles = new Set(["admin", "gestor", "estoque", "compras", "consulta"]);
  const templateRoutes = new Map([
    ["main.index", "/"],
    ["main.dashboard", "/"],
    ["main.logout", "/logout"],
    ["main.movimentacoes", "/movimentacoes"],
    ["main.inventario", "/inventario"],
    ["main.controle", "/controle"],
    ["main.fornecedores", "/fornecedores"],
    ["main.compras", "/compras"],
    ["main.relatorios", "/relatorios"],
    ["main.catalogo", "/catalogo"],
    ["main.historico_compras", "/historico-compras"],
    ["main.usuarios", "/usuarios"],
    ["main.auditoria", "/auditoria"],
    ["organizations.estabelecimentos", "/estabelecimentos"],
    ["main.produtos", "/produtos"],
  ]);

  views.addGlobal("url_for", (endpoint, params) => {
    if (endpoint === "static") return `/static/${params.filename}`;
    if (endpoint === "main.editar_produto") return `/produtos/${params.produto_id}/editar`;
    if (endpoint === "main.alterar_status_produto") return `/produtos/${params.produto_id}/status`;
    if (templateRoutes.has(endpoint)) return templateRoutes.get(endpoint);
    throw new Error("Rota de template não migrada.");
  });

  const supabaseOptions = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  };
  const inviteAccount = createAccountInviter({
    supabaseUrl: SUPABASE_URL,
    secretKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
    publicUrl: process.env.OSAB_PUBLIC_URL,
    secureCookies,
  });
  const cookieName = "osab_node_session";

  app.disable("x-powered-by");
  if (staticDirectory) app.use("/static", express.static(staticDirectory));
  app.get("/health", (_request, response) => {
    response.json({ status: "ok", service: "osab" });
  });

  app.use((_request, response, next) => {
    response.set("Cache-Control", "no-store");
    response.set("X-Content-Type-Options", "nosniff");
    response.set("X-Frame-Options", "DENY");
    next();
  });
  app.use(express.urlencoded({ extended: false, limit: "16kb" }));
  app.use(session({
    name: cookieName,
    secret: NODE_SESSION_SECRET,
    store,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, secure: secureCookies, sameSite: "lax", maxAge: 3_600_000 },
  }));

  const loginLimit = rateLimit({
    windowMs: 60_000,
    limit: 5,
    skipSuccessfulRequests: true,
    message: "Muitas tentativas. Aguarde um minuto.",
  });

  function newToken() {
    return randomBytes(32).toString("hex");
  }

  function checkCsrf(request, response, next) {
    const expected = request.session.csrf;
    const submitted = request.body?.csrf_token ?? request.get("X-CSRFToken");
    if (!expected || typeof submitted !== "string" || !/^[a-f0-9]{64}$/.test(submitted)
        || !timingSafeEqual(Buffer.from(expected), Buffer.from(submitted))) {
      if (request.path === "/login" && request.baseUrl === "") {
        const hasSessionCookie = (request.get("Cookie") ?? "").split(";")
          .some((cookie) => cookie.trimStart().startsWith(`${cookieName}=`));
        console.warn("[OSAB] POST /login | CSRF recusado", {
          hasSessionCookie,
          hasSessionToken: Boolean(expected),
          hasFormToken: typeof submitted === "string" && /^[a-f0-9]{64}$/.test(submitted),
        });
        return renderLogin(request, response, 403, "O formulário expirou. Digite seu e-mail e sua senha novamente.");
      }
      return response.status(403).send("Formulário expirado. Abra a página e tente novamente.");
    }
    next();
  }

  function renderLogin(request, response, status = 200, message = "") {
    request.session.csrf ??= newToken();
    response.status(status).send(views.render("login.html", {
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => message ? [["error", message]] : [],
    }));
  }

  function authenticatedDatabase(accessToken) {
    return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      ...supabaseOptions,
      accessToken: async () => accessToken,
    });
  }

  async function loadProfile(accessToken, userId) {
    const database = authenticatedDatabase(accessToken);
    const { data, error } = await database.from("profiles")
      .select("nome,role,ativo,empresa_id,loja_id,plataforma_admin")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  function homeForRole(role) {
    if (role === "cliente") return "/estabelecimentos";
    return dashboardRoles.has(role) ? "/dashboard" : "/sessao";
  }

  async function requireActiveSession(request, response, next) {
    const { userId, accessToken, expiresAt } = request.session;
    if (!userId || !accessToken || !(expiresAt > Date.now())) {
      return endSession(request, response, next);
    }

    const profile = await loadProfile(accessToken, userId);
    if (!profile?.ativo) return endSession(request, response, next);

    response.locals.profile = profile;
    response.locals.database = authenticatedDatabase(accessToken);
    next();
  }

  app.get("/", requireActiveSession, (_request, response) => {
    response.redirect(homeForRole(response.locals.profile.role));
  });
  app.get("/ativar-conta", (request, response) => {
    request.session.csrf ??= newToken();
    response.send(views.render("ativar_conta.html", {
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => [],
    }));
  });
  app.post(
    "/ativar-conta/concluir",
    express.json({ limit: "16kb" }),
    checkCsrf,
    rateLimit({ windowMs: 60_000, limit: 5 }),
    async (request, response) => {
      const { status, ...result } = await completeInvitation({
        client: createClient(SUPABASE_URL, SUPABASE_ANON_KEY, supabaseOptions),
        loadProfile,
        body: request.body,
      });
      response.status(status).json(result);
    },
  );

  app.get("/login", (request, response) => renderLogin(request, response));
  app.post("/login", checkCsrf, loginLimit, async (request, response, next) => {
    const email = typeof request.body.email === "string" ? request.body.email.trim() : "";
    const password = typeof request.body.password === "string" ? request.body.password : "";
    if (!email || !password) return renderLogin(request, response, 400, "Informe e-mail e senha.");

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, supabaseOptions);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) {
      return renderLogin(request, response, 401, "Não foi possível entrar. Verifique suas credenciais.");
    }

    const profile = await loadProfile(data.session.access_token, data.user.id);
    if (!profile?.ativo) {
      return renderLogin(request, response, 403, "Conta sem perfil ativo. Contate o administrador.");
    }

    request.session.regenerate((regenerateError) => {
      if (regenerateError) return next(regenerateError);
      request.session.userId = data.user.id;
      request.session.accessToken = data.session.access_token;
      request.session.expiresAt = Math.min(Date.now() + 3_600_000, data.session.expires_at * 1000);
      request.session.csrf = newToken();
      request.session.save((saveError) => {
        if (saveError) return next(saveError);
        response.redirect(303, homeForRole(profile.role));
      });
    });
  });

  function endSession(request, response, next) {
    // Navegação anônima pode acontecer enquanto outra aba está com o login aberto.
    if ((request.method === "GET" || request.method === "HEAD")
        && !request.session.userId && !request.session.accessToken) {
      return response.redirect(303, "/login");
    }

    request.session.destroy((error) => {
      if (error) return next(error);
      response.clearCookie(cookieName, { path: "/", secure: secureCookies, sameSite: "lax" });
      response.redirect(303, "/login");
    });
  }

  app.get("/sessao", async (request, response, next) => {
    const { userId, accessToken, expiresAt, csrf } = request.session;
    if (!userId || !accessToken || !(expiresAt > Date.now())) {
      return endSession(request, response, next);
    }

    const profile = await loadProfile(accessToken, userId);
    if (!profile?.ativo) return endSession(request, response, next);

    response.send(views.renderString(
      '{% extends "base.html" %}{% block body %}<main class="login-shell"><section class="login-card">'
      + '<h1>Acesso confirmado</h1><p>{{ nome }} · {{ role }}</p>'
      + '<form action="/logout" method="post"><input type="hidden" name="csrf_token" value="{{ csrf }}">'
      + '<button class="primary" type="submit">Sair</button></form></section></main>{% endblock %}',
      { nome: profile.nome, role: profile.role, csrf },
    ));
  });

  app.get("/dashboard", async (request, response, next) => {
    const { userId, accessToken, expiresAt, csrf } = request.session;
    if (!userId || !accessToken || !(expiresAt > Date.now())) {
      return endSession(request, response, next);
    }

    const profile = await loadProfile(accessToken, userId);
    if (!profile?.ativo) return endSession(request, response, next);
    if (!dashboardRoles.has(profile.role)) {
      return response.status(403).send("Seu perfil não tem acesso ao painel administrativo.");
    }

    const metrics = await buildDashboard(authenticatedDatabase(accessToken));
    response.send(views.render("dashboard.html", {
      ...metrics,
      profile,
      node_dashboard: true,
      module_available: (endpoint) => {
        if (endpoint === "main.movimentacoes") {
          return movementRoles.has(profile.role);
        }

        if (endpoint === "main.inventario" || endpoint === "main.controle") {
          return profile.role !== "cliente";
        }

        if (endpoint === "organizations.estabelecimentos") {
          return ["admin", "estoque", "cliente"].includes(profile.role);
        }

        if (endpoint === "main.fornecedores") return supplierRoles.has(profile.role);

        if (endpoint === "main.compras" || endpoint === "main.historico_compras") {
          return invoiceRoles.has(profile.role);
        }

        if (endpoint === "main.relatorios") return reportRoles.has(profile.role);

        if (endpoint === "main.catalogo") return catalogRoles.has(profile.role);

        if (endpoint === "main.usuarios" || endpoint === "main.auditoria") {
          return profile.role === "admin";
        }

        return endpoint === "main.produtos" && productRoles.has(profile.role);
      },
      csrf_token: () => csrf,
      get_flashed_messages: () => [],
    }));
  });

  app.use("/estabelecimentos", organizationsRouter({ views, requireActiveSession, checkCsrf }));
  app.use("/movimentacoes", movementsRouter({ views, requireActiveSession, checkCsrf }));
  app.use("/inventario", inventoryRouter({ views, requireActiveSession }));
  app.use("/produtos", productsRouter({ views, requireActiveSession, checkCsrf }));
  app.use("/controle", controlRouter({ views, requireActiveSession }));
  app.use("/fornecedores", suppliersRouter({ views, requireActiveSession, checkCsrf }));
  app.use("/compras", invoicesRouter({ views, requireActiveSession, checkCsrf }));
  app.use("/relatorios", reportsRouter({ views, requireActiveSession }));
  app.use("/catalogo", catalogRouter({ views, requireActiveSession, checkCsrf }));
  app.use("/historico-compras", purchaseHistoryRouter({ views, requireActiveSession, checkCsrf }));
  app.use("/usuarios", usersRouter({ views, requireActiveSession, checkCsrf, inviteAccount }));
  app.use("/auditoria", auditRouter({ views, requireActiveSession }));
  app.post("/logout", checkCsrf, endSession);
  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error);
    console.error(
      `[OSAB] ${request.method} ${request.path} | ${error?.code ?? error?.name ?? "Erro"} | ${error?.message ?? "Sem detalhes"}`,
    );
    response.status(503).send("Não foi possível concluir o acesso. Tente novamente.");
  });

  return app;
}
