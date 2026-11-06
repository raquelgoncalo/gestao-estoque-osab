
from unittest.mock import patch

from flask import Flask, session

from app import routes


def criar_app():
    app = Flask(__name__)
    app.secret_key = "chave-exclusiva-para-testes"

    @app.route("/login", endpoint="main.login")
    def login_teste():
        return "Login de teste"

    return app


def simular_acesso(perfil, falha=False):
    app = criar_app()

    with app.test_request_context("/"):
        session["access_token"] = "token-teste"
        session["refresh_token"] = "refresh-teste"
        session["user_id"] = "usuario-teste"

        with patch.object(routes, "client") as cliente:
            with patch.object(routes, "current_profile") as perfil_atual:

                if falha:
                    perfil_atual.side_effect = RuntimeError(
                        "Supabase indisponivel"
                    )
                else:
                    perfil_atual.return_value = perfil

                resposta = routes.require_login()

                if resposta is None:
                    return "permitido"

                return resposta.status_code


def test_usuario_ativo():
    assert simular_acesso({
        "role": "admin",
        "ativo": True,
    }) == "permitido"


def test_usuario_inativo():
    assert simular_acesso({
        "role": "cliente",
        "ativo": False,
    }) == 302


def test_usuario_sem_perfil():
    assert simular_acesso(None) == 302


def test_supabase_indisponivel():
    app = criar_app()

    with app.test_request_context("/"):
        session["access_token"] = "token-teste"
        session["refresh_token"] = "refresh-teste"
        session["user_id"] = "usuario-teste"

        with patch.object(routes, "client"), patch.object(
            routes, "current_profile",
            side_effect=RuntimeError("Supabase indisponivel")
        ):
            try:
                routes.require_login()
            except Exception as erro:
                assert getattr(erro, "code", None) == 503
            else:
                raise AssertionError("Deveria bloquear com HTTP 503")
