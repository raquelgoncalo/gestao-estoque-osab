
# ============================================================
# OSAB - CONTROLE DE PERMISSOES
# ============================================================

PERMISSIONS = {
    "admin": {
        "usuarios_gerenciar",
        "produtos_visualizar",
        "produtos_cadastrar",
        "produtos_editar",
        "produtos_excluir",
        "precos_alterar",
        "estoque_visualizar",
        "estoque_movimentar",
        "pedidos_criar",
        "pedidos_visualizar_todos",
        "pedidos_aprovar",
        "notas_emitir",
        "relatorios_visualizar",
        "estabelecimentos_visualizar", "estabelecimentos_gerenciar",
        "usuarios_vincular",
        "compras_visualizar",
        "auditoria_visualizar",
    },
    "estoque": {
        "produtos_visualizar",
        "estoque_visualizar",
        "estoque_movimentar",
        "pedidos_criar",
        "pedidos_visualizar_todos",
        "pedidos_aprovar",
        "notas_emitir",
        "relatorios_visualizar",
        "estabelecimentos_visualizar",
    },
    "cliente": {
        "produtos_visualizar",
        "estoque_visualizar_proprio",
        "estoque_baixar_proprio",
        "pedidos_criar",
        "pedidos_visualizar_proprios",
        "estabelecimentos_visualizar_proprio",
    },
}


def has_permission(profile, permission):
    if not profile:
        return False

    if not profile.get("ativo", False):
        return False

    role = profile.get("role")
    allowed = PERMISSIONS.get(role, set())

    return permission in allowed
