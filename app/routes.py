from werkzeug.exceptions import HTTPException
from collections import defaultdict
from datetime import datetime
from decimal import Decimal, InvalidOperation

from .admin_client import get_admin_supabase

from flask import (
    Blueprint,
    abort,
    flash,
    redirect,
    render_template,
    request,
    session,
    url_for,
    send_file,
)

from .extensions import limiter
from .exports import build_export
from .permissions import has_permission

from .supabase_client import (
    get_authenticated_supabase,
    get_supabase,
)

import os


bp = Blueprint("main", __name__)


# ============================================================
# FUNÇÕES AUXILIARES
# ============================================================

def signed_in():
    return bool(
        session.get("access_token")
        and session.get("refresh_token")
        and session.get("user_id")
    )


def client():
    return get_authenticated_supabase(
        session["access_token"],
        session["refresh_token"],
    )


def dec(value, allow_zero=True):
    try:
        number = Decimal(
            (value or "0").strip().replace(",", ".")
        )
    except (InvalidOperation, AttributeError):
        return None

    if number < 0:
        return None

    if not allow_zero and number == 0:
        return None

    return number


def require_login():
    if not signed_in():
        return redirect(url_for("main.login"))

    try:
        perfil = current_profile(client())
    except Exception:
        abort(
            503,
            description="Não foi possível verificar sua autorização."
        )

    if not perfil or not perfil.get("ativo"):
        session.clear()
        flash(
            "Sua conta está inativa ou não possui acesso autorizado.",
            "error"
        )
        return redirect(url_for("main.login"))

    return None


def current_profile(c):
    response = (
        c.table("profiles")
        .select("nome,role,ativo")
        .eq("id", session["user_id"])
        .execute()
    )

    return (response.data or [None])[0]


def require_permission(permission):
    guard = require_login()

    if guard is not None:
        return guard

    try:
        profile = current_profile(client())
    except Exception:
        from flask import abort
        abort(503, description="Não foi possível verificar suas permissões.")

    if not has_permission(profile, permission):
        from flask import abort
        abort(403, description="Você não tem permissão para acessar esta página.")

    return None



def calculate_balances(products, moves):
    balances = {
        product["id"]: Decimal(
            str(product.get("estoque_inicial") or 0)
        )
        for product in products
    }

    for movement in moves:
        product_id = movement.get("product_id")

        if product_id not in balances:
            continue

        quantity = Decimal(
            str(movement.get("quantidade") or 0)
        )

        movement_type = movement.get("tipo")

        if movement_type == "entrada":
            balances[product_id] += quantity

        elif movement_type == "saida":
            balances[product_id] -= quantity

        elif movement_type == "ajuste":
            balances[product_id] += quantity

    return balances


# ============================================================
# INÍCIO
# ============================================================

@bp.route("/")
def index():
    if not signed_in():
        return redirect(url_for("main.login"))

    try:
        perfil = current_profile(client())
    except Exception:
        abort(503, description="Não foi possível verificar o perfil.")

    if not perfil or not perfil.get("ativo"):
        session.clear()
        return redirect(url_for("main.login"))

    if perfil.get("role") == "cliente":
        return redirect(
            url_for("organizations.estabelecimentos")
        )

    return redirect(url_for("main.dashboard"))



# ============================================================
# LOGIN
# ============================================================

@bp.route("/login", methods=["GET", "POST"])
@limiter.limit("5 per minute", methods=["POST"])
def login():
    if signed_in():
        return redirect(url_for("main.index"))


    if request.method == "POST":
        email = request.form.get("email", "").strip()
        password = request.form.get("password", "")

        if not email or not password:
            flash(
                "Informe o e-mail e a senha.",
                "error",
            )

            return render_template("login.html")

        try:
            auth = (
                get_supabase()
                .auth
                .sign_in_with_password(
                    {
                        "email": email,
                        "password": password,
                    }
                )
            )

            if not auth.session or not auth.user:
                raise ValueError("invalid authentication")

            # O token CSRF pertence à sessão Flask.
            # Preservamos o valor antes de limpar os dados
            # da sessão anterior.
            csrf_token = session.get("csrf_token")

            session.clear()

            if csrf_token:
                session["csrf_token"] = csrf_token

            session["access_token"] = (
                auth.session.access_token
            )

            session["refresh_token"] = (
                auth.session.refresh_token
            )

            session["user_id"] = str(auth.user.id)

            # Confirma que o usuário possui perfil ativo.
            try:
                perfil = current_profile(client())
            except Exception:
                session.clear()
                flash(
                    "Não foi possível verificar seu acesso.",
                    "error",
                )
                return redirect(url_for("main.login"))

            if not perfil or not perfil.get("ativo"):
                session.clear()
                flash(
                    "Conta sem perfil ativo. Contate o administrador.",
                    "error",
                )
                return redirect(url_for("main.login"))

            session.permanent = True

            if perfil.get("role") == "cliente":
                return redirect(
                    url_for("organizations.estabelecimentos")
                )

            return redirect(
                url_for("main.dashboard")
            )

        except Exception:
            flash(
                "Não foi possível entrar. "
                "Verifique suas credenciais.",
                "error",
            )

    return render_template("login.html")

# ============================================================
# PAGINA DE ATIVACAO DE CONTA
# ============================================================

@bp.route("/ativar-conta", methods=["GET"])
def ativar_conta():
    return render_template("ativar_conta.html")

@bp.route("/ativar-conta/concluir", methods=["POST"])
@limiter.limit("5 per minute")
def concluir_ativacao():
    dados = request.get_json(silent=True) or {}

    access_token = dados.get("access_token")
    refresh_token = dados.get("refresh_token")
    senha = dados.get("senha")
    confirmar = dados.get("confirmar_senha")

    if not all([
        access_token,
        refresh_token,
        senha,
        confirmar,
    ]):
        return {
            "erro": "Dados de ativação incompletos."
        }, 400

    if senha != confirmar:
        return {
            "erro": "As senhas não coincidem."
        }, 400

    if len(senha) < 12:
        return {
            "erro": "A senha precisa ter pelo menos 12 caracteres."
        }, 400

    try:
        # Cliente Supabase exclusivo desta operação.
        # Não utiliza a chave administrativa.
        supabase = get_supabase()

        autenticacao = supabase.auth.set_session(
            access_token,
            refresh_token,
        )

        if not autenticacao.user:
            return {
                "erro": "Convite inválido ou expirado."
            }, 401

        # Confirma a identidade usando a sessão autenticada.
        usuario_validado = supabase.auth.get_user()

        if (
            not usuario_validado
            or not usuario_validado.user
            or usuario_validado.user.id != autenticacao.user.id
        ):
            return {
                "erro": "Não foi possível validar a identidade."
            }, 401

        usuario_id = str(usuario_validado.user.id)

        perfil = (
            supabase.table("profiles")
            .select("id,ativo")
            .eq("id", usuario_id)
            .limit(1)
            .execute()
            .data
            or []
        )

        if not perfil or not perfil[0]["ativo"]:
            return {
                "erro": "Conta ainda não autorizada pelo administrador."
            }, 403

        supabase.auth.update_user({
            "password": senha
        })

        return {
            "sucesso": True,
            "mensagem": "Senha definida com sucesso.",
            "redirecionar": url_for("main.login"),
        }, 200

    except Exception:
        return {
            "erro": (
                "Não foi possível ativar a conta. "
                "Verifique o convite ou solicite um novo."
            )
        }, 400


# ============================================================
# LOGOUT
# ============================================================

@bp.route("/logout", methods=["POST"])
def logout():
    session.clear()

    return redirect(url_for("main.login"))


# ============================================================
# DASHBOARD
# ============================================================

@bp.route("/dashboard")
def dashboard():
    guard = require_login()

    if guard is not None:
        return guard

    try:
        perfil = current_profile(client())
    except Exception:
        abort(503, description="Não foi possível verificar o perfil.")

    if not perfil or not perfil.get("ativo"):
        abort(403)

    if perfil.get("role") == "cliente":
        abort(403)

    if perfil.get("role") not in {
        "admin", "gestor", "estoque", "compras", "consulta"
    }:
        abort(403)

    try:
        c = client()

        profile = current_profile(c)

        if not profile or not profile.get("ativo"):
            session.clear()

            return redirect(
                url_for("main.login")
            )

        products = (
            c.table("products")
            .select(
                "id,nome,codigo,"
                "estoque_inicial,"
                "estoque_minimo,ativo"
            )
            .eq("ativo", True)
            .execute()
            .data
            or []
        )

        moves = (
            c.table("stock_movements")
            .select(
                "product_id,tipo,quantidade,ocorrido_em"
            )
            .execute()
            .data
            or []
        )

        balances = calculate_balances(
            products,
            moves,
        )

        low_stock = sum(
            1
            for product in products
            if balances[product["id"]]
            <= Decimal(
                str(
                    product.get(
                        "estoque_minimo"
                    )
                    or 0
                )
            )
        )

        entries = sum(
            1
            for movement in moves
            if movement.get("tipo") == "entrada"
        )

        exits = sum(
            1
            for movement in moves
            if movement.get("tipo") == "saida"
        )

        return render_template(
            "dashboard.html",
            profile=profile,
            total_products=len(products),
            low_stock=low_stock,
            entries=entries,
            exits=exits,
            dashboard_movements=moves,
        )

    except Exception:
        flash(
            "Não foi possível carregar o painel.",
            "error",
        )

        return render_template(
            "dashboard.html",
            profile={},
            total_products="—",
            low_stock="—",
            entries="—",
            exits="—",
            dashboard_movements=[],
        )


# ============================================================
# PRODUTOS
# ============================================================

@bp.route(
    "/produtos",
    methods=["GET", "POST"],
)
def produtos():
    guard = require_login()

    if guard is not None:
        return guard

    # Clientes ainda não podem acessar
    # o catálogo interno do almoxarifado.
    permission = (
        "produtos_cadastrar"
        if request.method == "POST"
        else "estoque_visualizar"
    )

    guard = require_permission(permission)

    if guard is not None:
        return guard

    try:
        c = client()

        if request.method == "POST":
            nome = (
                request.form
                .get("nome", "")
                .strip()
            )

            codigo = (
                request.form
                .get("codigo", "")
                .strip()
            )

            familia = (
                request.form
                .get("familia", "")
                .strip()
            )

            descricao = (
                request.form
                .get("descricao", "")
                .strip()
            )

            unidade = (
                request.form
                .get("unidade", "")
                .strip()
                .upper()
            )

            estoque_inicial = dec(
                request.form.get(
                    "estoque_inicial"
                )
            )

            estoque_minimo = dec(
                request.form.get(
                    "estoque_minimo"
                )
            )

            if (
                not nome
                or not unidade
                or estoque_inicial is None
                or estoque_minimo is None
            ):
                flash(
                    "Revise os campos obrigatórios "
                    "e os valores de estoque.",
                    "error",
                )

                return redirect(
                    url_for("main.produtos")
                )

            c.table("products").insert(
                {
                    "nome": nome,
                    "codigo": codigo or None,
                    "familia": familia or None,
                    "descricao": (
                        descricao or None
                    ),
                    "unidade": unidade,
                    "estoque_inicial": str(
                        estoque_inicial
                    ),
                    "estoque_minimo": str(
                        estoque_minimo
                    ),
                    "ativo": True,
                }
            ).execute()

            flash(
                "Produto cadastrado com sucesso.",
                "success",
            )

            return redirect(
                url_for("main.produtos")
            )

        # IMPORTANTE:
        # Não filtramos ativo=True aqui.
        # A tela precisa mostrar ativos
        # e desativados.
        rows = (
            c.table("products")
            .select(
                "id,nome,codigo,familia,"
                "descricao,unidade,"
                "estoque_inicial,"
                "estoque_minimo,ativo"
            )
            .order("nome")
            .execute()
            .data
            or []
        )

        return render_template(
            "produtos.html",
            produtos=rows,
        )

    except Exception:
        flash(
            "Não foi possível concluir "
            "a operação.",
            "error",
        )

        return render_template(
            "produtos.html",
            produtos=[],
        )


# ============================================================
# EDITAR PRODUTO
# ============================================================

@bp.route(
    "/produtos/<int:produto_id>/editar",
    methods=["GET", "POST"],
)
def editar_produto(produto_id):
    guard = require_permission("produtos_editar")

    if guard is not None:
        return guard

    try:
        c = client()

        if request.method == "POST":
            nome = (
                request.form
                .get("nome", "")
                .strip()
            )

            codigo = (
                request.form
                .get("codigo", "")
                .strip()
            )

            familia = (
                request.form
                .get("familia", "")
                .strip()
            )

            descricao = (
                request.form
                .get("descricao", "")
                .strip()
            )

            unidade = (
                request.form
                .get("unidade", "")
                .strip()
                .upper()
            )

            estoque_minimo = dec(
                request.form.get(
                    "estoque_minimo"
                )
            )

            if (
                not nome
                or not unidade
                or estoque_minimo is None
            ):
                flash(
                    "Nome, unidade e estoque "
                    "mínimo válido são obrigatórios.",
                    "error",
                )

                return redirect(
                    url_for(
                        "main.editar_produto",
                        produto_id=produto_id,
                    )
                )

            response = (
                c.table("products")
                .update(
                    {
                        "nome": nome,
                        "codigo": (
                            codigo or None
                        ),
                        "familia": (
                            familia or None
                        ),
                        "descricao": (
                            descricao or None
                        ),
                        "unidade": unidade,
                        "estoque_minimo": str(
                            estoque_minimo
                        ),
                    }
                )
                .eq("id", produto_id)
                .execute()
            )

            if response.data:
                flash(
                    "Produto atualizado "
                    "com sucesso.",
                    "success",
                )

            else:
                flash(
                    "Produto não encontrado "
                    "ou alteração não autorizada.",
                    "error",
                )

            return redirect(
                url_for("main.produtos")
            )

        # Permite abrir também um produto
        # atualmente desativado.
        rows = (
            c.table("products")
            .select(
                "id,nome,codigo,familia,"
                "descricao,unidade,"
                "estoque_minimo,ativo"
            )
            .eq("id", produto_id)
            .execute()
            .data
            or []
        )

        if not rows:
            flash(
                "Produto não encontrado.",
                "error",
            )

            return redirect(
                url_for("main.produtos")
            )

        return render_template(
            "editar_produto.html",
            produto=rows[0],
        )

    except Exception:
        flash(
            "Não foi possível editar "
            "o produto.",
            "error",
        )

        return redirect(
            url_for("main.produtos")
        )


# ============================================================
# ATIVAR / DESATIVAR PRODUTO
# ============================================================

@bp.route(
    "/produtos/<int:produto_id>/status",
    methods=["POST"],
)
def alterar_status_produto(produto_id):
    guard = require_permission("produtos_excluir")

    if guard is not None:
        return guard

    novo_status = (
        request.form
        .get("ativo", "")
        .strip()
        .lower()
    )

    if novo_status not in {
        "true",
        "false",
    }:
        flash(
            "Status de produto inválido.",
            "error",
        )

        return redirect(
            url_for("main.produtos")
        )

    ativo = novo_status == "true"

    try:
        c = client()

        # A ativação/desativação passa pela RPC protegida
        # da migration 004/006; o banco valida a função do usuário.
        c.rpc(
            "set_product_active_status",
            {
                "p_product_id": produto_id,
                "p_active": ativo,
            },
        ).execute()

        if ativo:
            flash(
                "Produto ativado com sucesso.",
                "success",
            )

        else:
            flash(
                "Produto desativado com sucesso.",
                "success",
            )

    except Exception:
        flash(
            "Não foi possível alterar "
            "o status do produto.",
            "error",
        )

    return redirect(
        url_for("main.produtos")
    )


# ============================================================
# MOVIMENTAÇÕES
# ============================================================

@bp.route(
    "/movimentacoes",
    methods=["GET", "POST"],
)
def movimentacoes():
    guard = require_permission("estoque_movimentar")

    if guard is not None:
        return guard

    try:
        c = client()

        if request.method == "POST":
            product_id = (
                request.form
                .get("product_id", "")
                .strip()
            )

            movement_type = (
                request.form
                .get("tipo", "")
                .strip()
            )

            quantity = dec(
                request.form.get(
                    "quantidade"
                ),
                allow_zero=False,
            )

            if (
                not product_id.isdigit()
                or movement_type
                not in {"entrada", "saida"}
                or quantity is None
            ):
                flash(
                    "Revise produto, tipo "
                    "e quantidade.",
                    "error",
                )

                return redirect(
                    url_for(
                        "main.movimentacoes"
                    )
                )

            # RPC oficial da migration 006. As regras críticas
            # também são validadas no PostgreSQL.
            occurred_at = request.form.get("ocorrido_em", "").strip()
            if occurred_at:
                occurred_at = f"{occurred_at}:00"
            else:
                occurred_at = datetime.now().isoformat(timespec="seconds")

            c.rpc(
                "register_stock_movement_v2",
                {
                    "p_product_id": int(product_id),
                    "p_type": movement_type,
                    "p_quantity": str(quantity),
                    "p_invoice": (request.form.get("nota_fiscal", "").strip() or None),
                    "p_destination": (request.form.get("destino", "").strip() or None),
                    "p_details": (request.form.get("detalhes", "").strip() or None),
                    "p_occurred_at": occurred_at,
                },
            ).execute()

            flash(
                "Movimentação registrada "
                "com sucesso.",
                "success",
            )

            return redirect(
                url_for(
                    "main.movimentacoes"
                )
            )

        # Produto desativado NÃO aparece
        # para novas movimentações.
        products = (
            c.table("products")
            .select(
                "id,nome,codigo"
            )
            .eq("ativo", True)
            .order("nome")
            .execute()
            .data
            or []
        )

        # O histórico continua mostrando
        # movimentações antigas, inclusive
        # de produtos posteriormente
        # desativados.
        moves = (
            c.table("stock_movements")
            .select(
                "id,product_id,tipo,"
                "quantidade,nota,nota_fiscal,destino,detalhes,"
                "ocorrido_em,"
                "products(nome,codigo)"
            )
            .order(
                "ocorrido_em",
                desc=True,
            )
            .limit(200)
            .execute()
            .data
            or []
        )

        return render_template(
            "movimentacoes.html",
            produtos=products,
            movimentacoes=moves,
        )

    except Exception:
        flash(
            "Não foi possível concluir a "
            "movimentação. Em saídas, "
            "confira se há saldo suficiente.",
            "error",
        )

        try:
            c = client()

            products = (
                c.table("products")
                .select("id,nome,codigo")
                .eq("ativo", True)
                .order("nome")
                .execute()
                .data
                or []
            )

        except Exception:
            products = []

        return render_template(
            "movimentacoes.html",
            produtos=products,
            movimentacoes=[],
        )


# ============================================================
# INVENTÁRIO
# ============================================================

@bp.route("/inventario")
def inventario():

    guard = require_login()

    if guard is not None:
        return guard

    try:
        profile = current_profile(client())
    except Exception:
        abort(503, description="Não foi possível verificar o acesso.")

    if not profile or not profile.get("ativo"):
        abort(403)

    if profile.get("role") == "cliente":
        abort(403)

    try:
        c = client()
        profile = current_profile(c) or {}
        role = profile.get("role")
        products = (c.table("products").select("id,legacy_id,nome,familia,codigo,descricao,unidade,estoque_inicial,estoque_minimo,ativo").order("nome").execute().data or [])
        moves = (c.table("stock_movements").select("product_id,tipo,quantidade").execute().data or [])
        balances = calculate_balances(products, moves)
        value_map = {}
        if role in {"admin", "gestor", "compras"}:
            try:
                vals = c.table("product_financials").select("product_id,valor_unitario").execute().data or []
                value_map = {v["product_id"]: v.get("valor_unitario") for v in vals}
            except Exception:
                value_map = {}
        for product in products:
            product["saldo"] = balances[product["id"]]
            product["baixo"] = product["saldo"] <= Decimal(str(product.get("estoque_minimo") or 0))
            product["valor_unitario"] = value_map.get(product["id"])
        return render_template("inventario.html", produtos=products, role=role, profile=profile)
    except Exception:
        flash("Não foi possível carregar o inventário.", "error")
        return render_template("inventario.html", produtos=[], role=None, profile={})



# ============================================================
# CONTROLE AUTOMÁTICO
# ============================================================

@bp.route("/controle")
def controle():

    guard = require_login()

    if guard is not None:
        return guard

    try:
        profile = current_profile(client())
    except Exception:
        abort(503, description="Não foi possível verificar o acesso.")

    if not profile or not profile.get("ativo"):
        abort(403)

    if profile.get("role") == "cliente":
        abort(403)

    try:
        c = client()
        profile = current_profile(c) or {}
        role = profile.get("role")
        products = c.table("products").select("id,nome,codigo,familia,estoque_inicial,estoque_minimo,ativo").order("nome").execute().data or []
        moves = c.table("stock_movements").select("product_id,tipo,quantidade,ocorrido_em").execute().data or []
        balances = calculate_balances(products, moves)
        value_map = {}
        if role in {"admin", "gestor", "compras"}:
            vals = c.table("product_financials").select("product_id,valor_unitario").execute().data or []
            value_map = {v["product_id"]: Decimal(str(v.get("valor_unitario") or 0)) for v in vals}

        year = datetime.now().year
        monthly = defaultdict(lambda: defaultdict(lambda: {"entrada": Decimal(0), "saida": Decimal(0)}))
        for m in moves:
            try:
                dt = datetime.fromisoformat((m.get("ocorrido_em") or "").replace("Z", "+00:00"))
            except Exception:
                continue
            if dt.year != year:
                continue
            pid = m.get("product_id")
            tipo = m.get("tipo")
            if tipo in {"entrada", "saida"}:
                monthly[pid][dt.month][tipo] += Decimal(str(m.get("quantidade") or 0))

        rows = []
        for p in products:
            saldo = balances[p["id"]]
            minimo = Decimal(str(p.get("estoque_minimo") or 0))
            uv = value_map.get(p["id"], Decimal(0))
            months = []
            for month in range(1, 13):
                ent = monthly[p["id"]][month]["entrada"]
                sai = monthly[p["id"]][month]["saida"]
                months.append({"mes": month, "entrada": ent, "saida": sai, "total": ent - sai})
            rows.append({**p, "saldo": saldo, "baixo": bool(p.get("ativo")) and saldo <= minimo, "valor_unitario": uv, "valor_estoque": saldo * uv, "meses": months})

        return render_template("controle.html", itens=rows, role=role, ano=year)
    except Exception:
        flash("Não foi possível carregar o controle automático.", "error")
        return render_template("controle.html", itens=[], role=None, ano=datetime.now().year)

# ============================================================
# FORNECEDORES
# ============================================================

@bp.route(
    "/fornecedores",
    methods=["GET", "POST"],
)
def fornecedores():

    guard = require_login()

    if guard is not None:
        return guard

    try:
        profile = current_profile(client())
    except Exception:
        abort(503, description="Não foi possível verificar o acesso.")

    if not profile or not profile.get("ativo"):
        abort(403)

    if profile.get("role") == "cliente":
        abort(403)


    try:
        c = client()

        if request.method == "POST":
            nome = (
                request.form
                .get("nome", "")
                .strip()
            )

            if not nome:
                flash(
                    "Informe o nome "
                    "do fornecedor.",
                    "error",
                )

                return redirect(
                    url_for(
                        "main.fornecedores"
                    )
                )

            c.table("suppliers").insert(
                {
                    "nome": nome,
                    "cnpj": (
                        request.form
                        .get("cnpj", "")
                        .strip()
                        or None
                    ),
                    "contato": (
                        request.form
                        .get("contato", "")
                        .strip()
                        or None
                    ),
                    "endereco": (
                        request.form
                        .get("endereco", "")
                        .strip()
                        or None
                    ),
                    "ativo": True,
                }
            ).execute()

            flash(
                "Fornecedor cadastrado.",
                "success",
            )

            return redirect(
                url_for(
                    "main.fornecedores"
                )
            )

        rows = (
            c.table("suppliers")
            .select(
                "id,nome,cnpj,"
                "contato,endereco,ativo"
            )
            .order("nome")
            .execute()
            .data
            or []
        )

        return render_template(
            "fornecedores.html",
            fornecedores=rows,
        )

    except Exception:
        flash(
            "Não foi possível concluir "
            "a operação.",
            "error",
        )

        return render_template(
            "fornecedores.html",
            fornecedores=[],
        )


# ============================================================
# COMPRAS / NOTAS FISCAIS
# ============================================================

@bp.route(
    "/compras",
    methods=["GET", "POST"],
)
def compras():
    guard = require_permission("compras_visualizar")

    if guard is not None:
        return guard

    try:
        c = client()

        suppliers = (
            c.table("suppliers")
            .select("id,nome")
            .eq("ativo", True)
            .order("nome")
            .execute()
            .data
            or []
        )

        if request.method == "POST":
            supplier_id = (
                request.form
                .get("supplier_id", "")
                .strip()
            )

            value = dec(
                request.form.get("valor")
            )

            data = {
                "numero": (
                    request.form
                    .get("numero", "")
                    .strip()
                    or None
                ),
                "pedido": (
                    request.form
                    .get("pedido", "")
                    .strip()
                    or None
                ),
                "supplier_id": (
                    int(supplier_id)
                    if supplier_id.isdigit()
                    else None
                ),
                "cnpj": (
                    request.form
                    .get("cnpj", "")
                    .strip()
                    or None
                ),
                "romaneio": (
                    request.form
                    .get("romaneio", "")
                    .strip()
                    or None
                ),
                "familia": (
                    request.form
                    .get("familia", "")
                    .strip()
                    or None
                ),
                "descricao": (
                    request.form
                    .get("descricao", "")
                    .strip()
                    or None
                ),
                "emissao": (
                    request.form.get(
                        "emissao"
                    )
                    or None
                ),
                "recebimento": (
                    request.form.get(
                        "recebimento"
                    )
                    or None
                ),
                "vencimento": (
                    request.form.get(
                        "vencimento"
                    )
                    or None
                ),
                "enviado_financeiro": (
                    request.form.get(
                        "enviado_financeiro"
                    )
                    or None
                ),
                "valor": (
                    str(value)
                    if value is not None
                    else None
                ),
                "status_documento": (
                    request.form
                    .get(
                        "status_documento",
                        "",
                    )
                    .strip()
                    or None
                ),
                "status_pagamento": (
                    request.form
                    .get(
                        "status_pagamento",
                        "",
                    )
                    .strip()
                    or None
                ),
                "created_by": (
                    session["user_id"]
                ),
            }

            c.table("invoices").insert(
                data
            ).execute()

            flash(
                "Documento de compra "
                "cadastrado.",
                "success",
            )

            return redirect(
                url_for("main.compras")
            )

        rows = (
            c.table("invoices")
            .select(
                "id,numero,pedido,cnpj,romaneio,familia,descricao,emissao,recebimento,vencimento,enviado_financeiro,valor,status_documento,status_pagamento,suppliers(nome)"
            )
            .order(
                "created_at",
                desc=True,
            )
            .limit(200)
            .execute()
            .data
            or []
        )

        return render_template(
            "compras.html",
            compras=rows,
            fornecedores=suppliers,
        )

    except Exception:
        flash(
            "Não foi possível carregar "
            "Compras e NF. Verifique "
            "sua permissão.",
            "error",
        )

        return render_template(
            "compras.html",
            compras=[],
            fornecedores=[],
        )


# ============================================================
# RELATÓRIOS / PANORAMA
# ============================================================

@bp.route("/relatorios")
def relatorios():
    guard = require_permission("relatorios_visualizar")

    if guard is not None:
        return guard

    try:
        c = client()

        products = (
            c.table("products")
            .select(
                "id,nome,codigo,"
                "estoque_inicial,"
                "estoque_minimo,ativo"
            )
            .eq("ativo", True)
            .execute()
            .data
            or []
        )

        moves = (
            c.table("stock_movements")
            .select(
                "product_id,tipo,"
                "quantidade,ocorrido_em"
            )
            .order("ocorrido_em")
            .execute()
            .data
            or []
        )

        balances = calculate_balances(
            products,
            moves,
        )

        monthly = defaultdict(
            lambda: {
                "entrada": Decimal(0),
                "saida": Decimal(0),
            }
        )

        consumption = defaultdict(Decimal)

        for movement in moves:
            quantity = Decimal(
                str(
                    movement.get(
                        "quantidade"
                    )
                    or 0
                )
            )

            product_id = movement.get(
                "product_id"
            )

            if (
                movement.get("tipo")
                == "saida"
            ):
                consumption[
                    product_id
                ] += quantity

            try:
                occurred_at = (
                    movement.get(
                        "ocorrido_em"
                    )
                    or ""
                )

                dt = datetime.fromisoformat(
                    occurred_at.replace(
                        "Z",
                        "+00:00",
                    )
                )

                key = (
                    f"{dt.year:04d}-"
                    f"{dt.month:02d}"
                )

                movement_type = (
                    movement.get("tipo")
                )

                if movement_type in {
                    "entrada",
                    "saida",
                }:
                    monthly[key][
                        movement_type
                    ] += quantity

            except Exception:
                pass

        inventory = []

        for product in products:
            balance = balances[
                product["id"]
            ]

            minimum = Decimal(
                str(
                    product.get(
                        "estoque_minimo"
                    )
                    or 0
                )
            )

            inventory.append(
                {
                    **product,
                    "saldo": balance,
                    "baixo": (
                        balance <= minimum
                    ),
                    "consumo": (
                        consumption[
                            product["id"]
                        ]
                    ),
                }
            )

        months = []

        for key in sorted(
            monthly.keys()
        )[-12:]:
            months.append(
                {
                    "mes": key,
                    "entrada": (
                        monthly[key][
                            "entrada"
                        ]
                    ),
                    "saida": (
                        monthly[key][
                            "saida"
                        ]
                    ),
                }
            )

        invoices = []

        try:
            invoices = (
                c.table("invoices")
                .select(
                    "id,numero,vencimento,"
                    "valor,status_documento,"
                    "status_pagamento"
                )
                .order("vencimento")
                .execute()
                .data
                or []
            )
        except Exception:
            pass

        total_stock_value = None

        try:
            values = (
                c.table(
                    "product_financials"
                )
                .select(
                    "product_id,"
                    "valor_unitario"
                )
                .execute()
                .data
                or []
            )

            value_map = {
                value["product_id"]:
                Decimal(
                    str(
                        value.get(
                            "valor_unitario"
                        )
                        or 0
                    )
                )
                for value in values
            }

            total_stock_value = sum(
                (
                    product["saldo"]
                    * value_map.get(
                        product["id"],
                        Decimal(0),
                    )
                    for product
                    in inventory
                ),
                Decimal(0),
            )

        except Exception:
            # Usuários sem permissão financeira
            # não recebem o valor.
            pass

        return render_template(
            "relatorios.html",
            meses=months,
            inventario=inventory,
            notas=invoices,
            total_stock_value=(
                total_stock_value
            ),
        )

    except Exception:
        flash(
            "Não foi possível carregar "
            "o panorama.",
            "error",
        )

        return render_template(
            "relatorios.html",
            meses=[],
            inventario=[],
            notas=[],
            total_stock_value=None,
        )


# ============================================================
# CATÁLOGO / FICHA DO PRODUTO
# ============================================================

@bp.route(
    "/catalogo",
    methods=["GET", "POST"],
)
def catalogo():

    guard = require_login()

    if guard is not None:
        return guard

    try:
        profile = current_profile(client())
    except Exception:
        abort(503, description="Não foi possível verificar o acesso.")

    if not profile or not profile.get("ativo"):
        abort(403)

    if profile.get("role") == "cliente":
        abort(403)


    try:
        c = client()
        profile = current_profile(c) or {}
        role = profile.get("role")

        products = (
            c.table("products")
            .select(
                "id,nome,codigo"
            )
            .eq("ativo", True)
            .order("nome")
            .execute()
            .data
            or []
        )

        if request.method == "POST":
            product_id = (
                request.form
                .get("product_id", "")
                .strip()
            )

            if not product_id.isdigit():
                flash(
                    "Selecione um produto.",
                    "error",
                )

                return redirect(
                    url_for(
                        "main.catalogo"
                    )
                )

            consumption = dec(
                request.form.get(
                    "consumo_mensal"
                )
            )

            coverage = dec(
                request.form.get(
                    "cobertura_estoque_meses"
                )
            )

            # Somente os campos operacionais
            # ficam em product_details.
            data = {
                "product_id": int(
                    product_id
                ),
                "item_numero": (
                    request.form
                    .get("item_numero", "")
                    .strip()
                    or None
                ),
                "marcas_aprovadas": (
                    request.form
                    .get(
                        "marcas_aprovadas",
                        "",
                    )
                    .strip()
                    or None
                ),
                "marcas_reprovadas": (
                    request.form
                    .get(
                        "marcas_reprovadas",
                        "",
                    )
                    .strip()
                    or None
                ),
                "onde_usado": (
                    request.form
                    .get("onde_usado", "")
                    .strip()
                    or None
                ),
                "como_usado": (
                    request.form
                    .get("como_usado", "")
                    .strip()
                    or None
                ),
                "unidade_compra": (
                    request.form
                    .get(
                        "unidade_compra",
                        "",
                    )
                    .strip()
                    or None
                ),
                "consumo_mensal": str(
                    consumption
                    if consumption
                    is not None
                    else 0
                ),
                "cobertura_estoque_meses": (
                    str(coverage)
                    if coverage is not None
                    else None
                ),
                "ultima_compra": (request.form.get("ultima_compra", "").strip() or None),
                "imagem_url": (request.form.get("imagem_url", "").strip() or None),
                "observacao": (request.form.get("observacao", "").strip() or None),
            }

            c.table(
                "product_details"
            ).upsert(data).execute()

            # Os dados comerciais foram
            # separados na migration 003.
            commercial_data = {
                "product_id": int(
                    product_id
                ),
                "local_compra": (
                    request.form
                    .get("local_compra", "")
                    .strip()
                    or None
                ),
                "contato_vendedor": (
                    request.form
                    .get(
                        "contato_vendedor",
                        "",
                    )
                    .strip()
                    or None
                ),
                "endereco_fornecedor": (
                    request.form
                    .get(
                        "endereco_fornecedor",
                        "",
                    )
                    .strip()
                    or None
                ),
                "forma_pagamento": (
                    request.form
                    .get(
                        "forma_pagamento",
                        "",
                    )
                    .strip()
                    or None
                ),
                "tipo_entrega": (
                    request.form
                    .get("tipo_entrega", "")
                    .strip()
                    or None
                ),
            }

            # Se o usuário não tiver acesso
            # comercial, o RLS impedirá.
            # Não usamos service_role para
            # contornar essa proteção.
            try:
                c.table(
                    "product_commercial_details"
                ).upsert(
                    commercial_data
                ).execute()
            except Exception:
                pass

            flash(
                "Ficha do produto atualizada.",
                "success",
            )

            return redirect(
                url_for("main.catalogo")
            )

        details = (
            c.table("product_details")
            .select(
                "*,products(nome,codigo)"
            )
            .execute()
            .data
            or []
        )

        commercial_map = {}
        if role in {"admin", "gestor", "compras"}:
            try:
                commercial = c.table("product_commercial_details").select("*").execute().data or []
                commercial_map = {x["product_id"]: x for x in commercial}
            except Exception:
                commercial_map = {}

        for item in details:
            item["commercial"] = commercial_map.get(item.get("product_id"), {})

        return render_template(
            "catalogo.html",
            produtos=products,
            detalhes=details,
            role=role,
        )

    except Exception:
        flash(
            "Não foi possível carregar "
            "as fichas.",
            "error",
        )

        return render_template(
            "catalogo.html",
            produtos=[],
            detalhes=[],
            role=None,
        )


# ============================================================
# HISTÓRICO DE COMPRAS
# ============================================================

@bp.route(
    "/historico-compras",
    methods=["GET", "POST"],
)
def historico_compras():

    guard = require_login()

    if guard is not None:
        return guard

    try:
        profile = current_profile(client())
    except Exception:
        abort(503, description="Não foi possível verificar o acesso.")

    if not profile or not profile.get("ativo"):
        abort(403)

    if profile.get("role") == "cliente":
        abort(403)


    try:
        c = client()

        products = (
            c.table("products")
            .select(
                "id,nome,codigo"
            )
            .eq("ativo", True)
            .order("nome")
            .execute()
            .data
            or []
        )

        suppliers = (
            c.table("suppliers")
            .select("id,nome")
            .eq("ativo", True)
            .order("nome")
            .execute()
            .data
            or []
        )

        if request.method == "POST":
            product_id = (
                request.form
                .get("product_id", "")
                .strip()
            )

            quantity = dec(
                request.form.get(
                    "quantidade"
                ),
                allow_zero=False,
            )

            price = dec(
                request.form.get(
                    "preco_unitario"
                )
            )

            purchase_date = (
                request.form.get(
                    "data_compra"
                )
            )

            if (
                not product_id.isdigit()
                or quantity is None
                or not purchase_date
            ):
                flash(
                    "Produto, data e quantidade "
                    "são obrigatórios.",
                    "error",
                )

                return redirect(
                    url_for(
                        "main.historico_compras"
                    )
                )

            supplier_id = (
                request.form
                .get("supplier_id", "")
                .strip()
            )

            total = (
                quantity * price
                if price is not None
                else None
            )

            expected_consumption = dec(
                request.form.get(
                    "consumo_previsto"
                )
            )

            actual_consumption = dec(
                request.form.get(
                    "consumo_real"
                )
            )

            data = {
                "product_id": int(
                    product_id
                ),
                "supplier_id": (
                    int(supplier_id)
                    if supplier_id.isdigit()
                    else None
                ),
                "data_compra": (
                    purchase_date
                ),
                "quantidade": str(
                    quantity
                ),
                "preco_unitario": (
                    str(price)
                    if price is not None
                    else None
                ),
                "valor_total": (
                    str(total)
                    if total is not None
                    else None
                ),
                "consumo_previsto": str(
                    expected_consumption
                    if expected_consumption
                    is not None
                    else 0
                ),
                "consumo_real": str(
                    actual_consumption
                    if actual_consumption
                    is not None
                    else 0
                ),
                "observacao": (
                    request.form
                    .get("observacao", "")
                    .strip()
                    or None
                ),
                "created_by": (
                    session["user_id"]
                ),
            }

            c.table(
                "purchase_history"
            ).insert(data).execute()

            if price is not None:
                c.table(
                    "product_financials"
                ).upsert(
                    {
                        "product_id": int(
                            product_id
                        ),
                        "valor_unitario": str(
                            price
                        ),
                    }
                ).execute()

            flash(
                "Compra adicionada "
                "ao histórico.",
                "success",
            )

            return redirect(
                url_for(
                    "main.historico_compras"
                )
            )

        rows = (
            c.table("purchase_history")
            .select(
                "id,data_compra,"
                "quantidade,preco_unitario,"
                "valor_total,"
                "consumo_previsto,"
                "consumo_real,"
                "products(nome,codigo),"
                "suppliers(nome)"
            )
            .order(
                "data_compra",
                desc=True,
            )
            .limit(500)
            .execute()
            .data
            or []
        )

        return render_template(
            "historico_compras.html",
            compras=rows,
            produtos=products,
            fornecedores=suppliers,
        )

    except Exception:
        flash(
            "Não foi possível carregar "
            "o histórico. Verifique "
            "sua permissão.",
            "error",
        )

        return render_template(
            "historico_compras.html",
            compras=[],
            produtos=[],
            fornecedores=[],
        )


# ============================================================
# USUÁRIOS
# ============================================================


@bp.route("/usuarios", methods=["GET"])
def usuarios():
    guard = require_permission("usuarios_gerenciar")

    if guard is not None:
        return guard

    try:
        c = client()

        # Buscar estabelecimentos ativos
        estabelecimentos = (
            c.table("organizations")
            .select("id,nome,tipo")
            .eq("ativo", True)
            .order("nome")
            .execute()
            .data
            or []
        )

        # Buscar usuários cadastrados
        rows = (
            c.table("profiles")
            .select(
                "id,nome,role,ativo,created_at"
            )
            .order("created_at")
            .execute()
            .data
            or []
        )

        return render_template(
            "usuarios.html",
            usuarios=rows,
            estabelecimentos=estabelecimentos,
        )

    except Exception:
        flash(
            "Não foi possível carregar os usuários.",
            "error",
        )

        return render_template(
            "usuarios.html",
            usuarios=[],
            estabelecimentos=[],
        )

# ============================================================
# CADASTRAR USUARIO E ENVIAR CONVITE
# ============================================================

@bp.route("/usuarios/criar", methods=["POST"])
def criar_usuario():
    guard = require_permission("usuarios_gerenciar")

    if guard is not None:
        return guard

    nome = request.form.get("nome", "").strip()
    email = request.form.get("email", "").strip().lower()
    role = request.form.get("role", "").strip()
    organization_id = request.form.get(
        "organization_id", ""
    ).strip()

    destino = url_for("main.usuarios")

    if not nome or not email or "@" not in email:
        flash("Informe nome e e-mail válidos.", "error")
        return redirect(destino)

    if role not in {"admin", "estoque", "cliente"}:
        flash("Perfil de acesso inválido.", "error")
        return redirect(destino)

    if role == "cliente":
        if not organization_id.isdigit():
            flash(
                "Selecione o estabelecimento do cliente.",
                "error"
            )
            return redirect(destino)

        try:
            estabelecimento = (
                client()
                .table("organizations")
                .select("id")
                .eq("id", int(organization_id))
                .eq("ativo", True)
                .limit(1)
                .execute()
                .data
                or []
            )

            if not estabelecimento:
                flash(
                    "Estabelecimento inválido ou inativo.",
                    "error"
                )
                return redirect(destino)

        except Exception:
            flash(
                "Não foi possível validar o estabelecimento.",
                "error"
            )
            return redirect(destino)

    admin = None
    novo_usuario_id = None

    try:
        admin = get_admin_supabase()

        # Cria a conta e envia um convite por e-mail.
        convite = admin.auth.admin.invite_user_by_email(
            email,
            options={
                "redirect_to": f"{os.environ['APP_URL'].rstrip('/')}/ativar-conta"
            }
        )

        if not convite.user:
            raise RuntimeError("Convite sem usuário retornado.")

        novo_usuario_id = str(convite.user.id)

        # Inicialmente, a conta fica sem acesso.
        admin.table("profiles").insert({
            "id": novo_usuario_id,
            "nome": nome,
            "role": "consulta",
            "ativo": False,
        }).execute()

        # Vincula o cliente ao estabelecimento.
        if role == "cliente":
            admin.table("organization_users").insert({
                "organization_id": int(organization_id),
                "user_id": novo_usuario_id,
            }).execute()

        # Ativa o perfil após criar o vínculo necessário.
        resultado = (
            admin.table("profiles")
            .update({
                "nome": nome,
                "role": role,
                "ativo": True,
            })
            .eq("id", novo_usuario_id)
            .execute()
        )

        if not resultado.data:
            raise RuntimeError(
                "Não foi possível confirmar a ativação do usuário."
            )

        flash(
            "Usuário cadastrado. Convite enviado por e-mail.",
            "success"
        )


    except Exception:
        # Não modificar automaticamente contas existentes.
        # Se o convite criou uma conta nova e alguma etapa
        # falhou, o administrador deverá revisar o cadastro.

        flash(
            "Não foi possível concluir o cadastro. "
            "Verifique se o e-mail já está cadastrado "
            "e consulte os usuários no Supabase Auth.",
            "error",
        )

    return redirect(destino)


# ============================================================
# ATIVAR / DESATIVAR USUARIO
# ============================================================

@bp.route("/usuarios/<uuid:user_id>/status", methods=["POST"])
def alterar_status_usuario(user_id):
    guard = require_permission("usuarios_gerenciar")

    if guard is not None:
        return guard

    destino = url_for("main.usuarios")

    try:
        c = client()
        perfil_admin = current_profile(c)

        if (
            not perfil_admin
            or not perfil_admin.get("ativo")
            or perfil_admin.get("role") != "admin"
        ):
            abort(403)

        admin_id = str(session.get("user_id", ""))

        # Impede que o administrador desative a própria conta.
        if str(user_id) == admin_id:
            flash(
                "Você não pode alterar o status da sua própria conta.",
                "error"
            )
            return redirect(destino)

        admin = get_admin_supabase()

        # Consulta o usuário que será alterado.
        resposta = (
            admin.table("profiles")
            .select("id,nome,role,ativo")
            .eq("id", str(user_id))
            .limit(1)
            .execute()
        )

        usuarios = resposta.data or []

        if not usuarios:
            abort(404)

        usuario = usuarios[0]
        novo_status = not usuario["ativo"]

        # Impede desativar o último administrador ativo.
        if usuario["role"] == "admin" and not novo_status:
            ativos = (
                admin.table("profiles")
                .select("id")
                .eq("role", "admin")
                .eq("ativo", True)
                .execute()
                .data
                or []
            )

            if len(ativos) <= 1:
                flash(
                    "O sistema precisa ter pelo menos um administrador ativo.",
                    "error"
                )
                return redirect(destino)

        resultado = (
            admin.table("profiles")
            .update({"ativo": novo_status})
            .eq("id", str(user_id))
            .eq("ativo", usuario["ativo"])
            .execute()
        )

        if not resultado.data:
            flash(
                "O status foi alterado por outra operação. Atualize a página.",
                "error"
            )
            return redirect(destino)

        flash(
            "Usuário ativado com sucesso."
            if novo_status
            else "Usuário desativado com sucesso.",
            "success"
        )

    except HTTPException:
        raise

    except Exception:
        flash(
            "Não foi possível alterar o status do usuário.",
            "error"
        )

    return redirect(destino)

# ============================================================
# AUDITORIA
# ============================================================

@bp.route("/auditoria")
def auditoria():
    guard = require_permission("auditoria_visualizar")

    if guard is not None:
        return guard

    try:
        rows = (
            client()
            .table("audit_log")
            .select(
                "id,user_id,acao,"
                "entidade,entidade_id,"
                "metadata,created_at"
            )
            .order(
                "created_at",
                desc=True,
            )
            .limit(300)
            .execute()
            .data
            or []
        )

        return render_template(
            "auditoria.html",
            eventos=rows,
        )

    except Exception:
        flash(
            "Você não possui permissão "
            "para consultar a auditoria.",
            "error",
        )

        return render_template(
            "auditoria.html",
            eventos=[],
        )

# ============================================================
# EXPORTAÇÃO EXCEL
# ============================================================

@bp.route("/exportar/<module>")
def exportar_excel(module):
    guard = require_login()
    if guard:
        return guard

    allowed = {
        "dashboard", "produtos", "movimentacoes", "inventario", "controle",
        "fornecedores", "compras", "relatorios", "catalogo",
        "historico-compras", "usuarios", "auditoria",
    }
    if module not in allowed:
        flash("Exportação inválida.", "error")
        return redirect(url_for("main.dashboard"))

    try:
        c = client()
        profile = current_profile(c)

    except Exception:
        abort(
            503,
            description="Não foi possível verificar suas permissões."
        )

    if not profile or not profile.get("ativo"):
        abort(403)

    if profile.get("role") == "cliente":
        abort(
            403,
            description="Clientes não podem exportar dados administrativos."
        )

    try:
        output, filename = build_export(c, profile.get("role"), module)
        return send_file(
            output,
            as_attachment=True,
            download_name=filename,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            max_age=0,
        )
    except PermissionError:
        flash("Seu perfil não possui permissão para exportar esses dados.", "error")
    except Exception:
        flash("Não foi possível gerar o arquivo Excel.", "error")

    fallback = {
        "dashboard": "main.dashboard", "produtos": "main.produtos",
        "movimentacoes": "main.movimentacoes", "inventario": "main.inventario", "controle": "main.controle",
        "fornecedores": "main.fornecedores", "compras": "main.compras",
        "relatorios": "main.relatorios", "catalogo": "main.catalogo",
        "historico-compras": "main.historico_compras", "usuarios": "main.usuarios",
        "auditoria": "main.auditoria",
    }
    return redirect(url_for(fallback[module]))
