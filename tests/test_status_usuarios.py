
from uuid import uuid4
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from flask import Flask, session
from werkzeug.exceptions import NotFound

from app import routes


ADMIN_ID = uuid4()
OUTRO_ID = uuid4()


def criar_app():
    app = Flask(__name__)
    app.secret_key = "chave-exclusiva-para-testes"
    app.register_blueprint(routes.bp)
    return app


class ConsultaSimulada:
    def __init__(self, usuario):
        self.usuario = usuario
        self.operacao = None

    def select(self, *args, **kwargs):
        self.operacao = "select"
        return self

    def eq(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    def update(self, *args, **kwargs):
        self.operacao = "update"
        return self

    def execute(self):
        if self.operacao == "select":
            dados = [self.usuario] if self.usuario else []
        elif self.operacao == "update":
            dados = [{"id": str(OUTRO_ID)}]
        else:
            dados = []

        return SimpleNamespace(data=dados)


def executar_alteracao(usuario, alvo=None):
    app = criar_app()
    alvo = alvo or OUTRO_ID

    admin = MagicMock()

    admin.table.side_effect = lambda nome: ConsultaSimulada(
        usuario
    )

    with app.test_request_context(
        f"/usuarios/{alvo}/status",
        method="POST",
    ):
        session["user_id"] = str(ADMIN_ID)
        session["access_token"] = "token-simulado"
        session["refresh_token"] = "refresh-simulado"

        with (
            patch.object(
                routes,
                "require_permission",
                return_value=None,
            ),
            patch.object(routes, "client"),
            patch.object(
                routes,
                "current_profile",
                return_value={
                    "role": "admin",
                    "ativo": True,
                },
            ),
            patch.object(
                routes,
                "get_admin_supabase",
                return_value=admin,
            ),
        ):
            resposta = routes.alterar_status_usuario(alvo)

            return resposta, admin


def test_administrador_nao_altera_propria_conta():
    resposta, admin = executar_alteracao(
        {
            "id": str(ADMIN_ID),
            "role": "admin",
            "ativo": True,
        },
        alvo=ADMIN_ID,
    )

    assert resposta.status_code == 302

    # Não deve consultar nem alterar o Supabase.
    admin.table.assert_not_called()


def test_usuario_inexistente_retorna_404():
    with pytest.raises(NotFound):
        executar_alteracao(None)


def test_nao_desativa_ultimo_administrador():
    app = criar_app()
    admin = MagicMock()

    # Registra qualquer tentativa de atualização.
    atualizacoes = []

    class ConsultaAdministradores:
        def __init__(self):
            self.filtros = []

        def select(self, *args, **kwargs):
            return self

        def eq(self, campo, valor):
            self.filtros.append((campo, valor))
            return self

        def limit(self, *args, **kwargs):
            return self

        def update(self, dados):
            atualizacoes.append(dados)
            return self

        def execute(self):
            # Simula somente um administrador ativo.
            if ("role", "admin") in self.filtros:
                return SimpleNamespace(
                    data=[{"id": str(OUTRO_ID)}]
                )

            # Usuário selecionado para desativação.
            return SimpleNamespace(
                data=[{
                    "id": str(OUTRO_ID),
                    "nome": "Administrador Teste",
                    "role": "admin",
                    "ativo": True,
                }]
            )

    admin.table.side_effect = (
        lambda nome: ConsultaAdministradores()
    )

    with app.test_request_context(
        f"/usuarios/{OUTRO_ID}/status",
        method="POST",
    ):
        session["user_id"] = str(ADMIN_ID)
        session["access_token"] = "token-teste"
        session["refresh_token"] = "refresh-teste"

        with (
            patch.object(
                routes,
                "require_permission",
                return_value=None,
            ),
            patch.object(routes, "client"),
            patch.object(
                routes,
                "current_profile",
                return_value={
                    "role": "admin",
                    "ativo": True,
                },
            ),
            patch.object(
                routes,
                "get_admin_supabase",
                return_value=admin,
            ),
        ):
            resposta = routes.alterar_status_usuario(OUTRO_ID)

    # O sistema deve recusar a desativação.
    assert resposta.status_code == 302

    # A rota consultou o Supabase simulado.
    admin.table.assert_any_call("profiles")

    # Nenhuma atualização foi realizada.
    assert atualizacoes == [], (
        "O sistema tentou desativar o último administrador!"
    )
