import { Router } from "express";

export function auditRouter({ views, requireActiveSession }) {
  const router = Router();

  router.get("/", requireActiveSession, async (request, response) => {
    const { database, profile } = response.locals;

    if (profile.role !== "admin") {
      return response.status(403).send(
        "Só administradores podem consultar a auditoria.",
      );
    }

    const { data, error } = await database
      .from("audit_log")
      .select("id,user_id,acao,entidade,entidade_id,created_at")
      .eq("user_id", request.session.userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(300);

    if (error) throw error;

    response.send(views.render("auditoria.html", {
      eventos: data ?? [],
      ownAuditOnly: true,
      hide_export: true,
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => [],
    }));
  });

  return router;
}
