
from flask import (
    Blueprint,
    abort,
    flash,
    redirect,
    render_template,
    request,
    url_for,
)

from .routes import client, require_login, current_profile
from .permissions import has_permission


organizations_bp = Blueprint("organizations", __name__)


@organizations_bp.route(
    "/estabelecimentos",
    methods=["GET", "POST"],
)
def estabelecimentos():
    guard = require_login()

    if guard is not None:
        return guard

    try:
        c = client()
        profile = current_profile(c)
    except Exception:
        abort(503, description="Falha ao verificar o usuário.")

    if not profile or not profile.get("ativo"):
        abort(403)

    pode_gerenciar = has_permission(
        profile, "estabelecimentos_gerenciar"
    )

    pode_visualizar = (
        has_permission(profile, "estabelecimentos_visualizar")
        or has_permission(
            profile, "estabelecimentos_visualizar_proprio"
        )
    )

    if request.method == "POST":
        if not pode_gerenciar:
            abort(403)

        nome = request.form.get("nome", "").strip()
        tipo = request.form.get("tipo", "").strip()
        cnpj = request.form.get("cnpj", "").strip()
        telefone = request.form.get("telefone", "").strip()
        endereco = request.form.get("endereco", "").strip()

        if not nome or tipo not in {
            "loja", "funeraria", "almoxarifado"
        }:
            flash(
                "Informe o nome e um tipo válido.",
                "error"
            )
            return redirect(
                url_for("organizations.estabelecimentos")
            )

        try:
            c.table("organizations").insert({
                "nome": nome,
                "tipo": tipo,
                "cnpj": cnpj or None,
                "telefone": telefone or None,
                "endereco": endereco or None,
                "ativo": True,
            }).execute()

            flash(
                "Estabelecimento cadastrado com sucesso.",
                "success"
            )

        except Exception:
            flash(
                "Não foi possível cadastrar o estabelecimento.",
                "error"
            )

        return redirect(
            url_for("organizations.estabelecimentos")
        )

    if not pode_visualizar:
        abort(403)

    try:
        rows = (
            c.table("organizations")
            .select(
                "id,nome,tipo,cnpj,telefone,endereco,ativo,created_at"
            )
            .order("nome")
            .execute()
            .data
            or []
        )

    except Exception:
        flash(
            "Não foi possível carregar os estabelecimentos.",
            "error"
        )
        rows = []

    return render_template(
        "estabelecimentos.html",
        estabelecimentos=rows,
        profile=profile,
        pode_gerenciar=pode_gerenciar,
    )
