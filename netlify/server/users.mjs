import { Router } from "express";
import { readAll } from "./dashboard.mjs";

const profileFields = "id,nome,role,ativo,created_at";

export function usersRouter({ views, requireActiveSession }) {
  const router = Router();

  router.get("/", requireActiveSession, async (request, response) => {
    const { database, profile } = response.locals;

    if (profile.role !== "admin") {
      return response.status(403).send(
        "Só administradores podem consultar esta tela.",
      );
    }

    const userId = request.session.userId;
    const { data: memberships, error } = await database
      .from("organization_users")
      .select("organization_id")
      .eq("user_id", userId)
      .limit(2);

    if (error) throw error;

    const hasSingleStore = memberships.length === 1;
    const userIds = new Set([userId]);

    if (hasSingleStore) {
      const members = await readAll(
        () => database
          .from("organization_users")
          .select("user_id")
          .eq("organization_id", memberships[0].organization_id),
        "user_id",
      );

      for (const member of members) {
        userIds.add(member.user_id);
      }
    }

    const ids = [...userIds];
    const users = [];

    for (let start = 0; start < ids.length; start += 100) {
      const { data, error: profilesError } = await database
        .from("profiles")
        .select(profileFields)
        .in("id", ids.slice(start, start + 100));

      if (profilesError) throw profilesError;
      users.push(...data);
    }

    users.sort((left, right) =>
      (left.nome ?? "").localeCompare(right.nome ?? "", "pt-BR"),
    );

    const messages = hasSingleStore ? [] : [
      ["error", "Sua conta não tem um vínculo único de loja. A lista exibe apenas sua conta."],
    ];

    response.send(views.render("usuarios.html", {
      usuarios: users,
      currentUserId: userId,
      readOnlyUsers: true,
      hide_export: true,
      csrf_token: () => request.session.csrf,
      get_flashed_messages: () => messages,
    }));
  });

  return router;
}
