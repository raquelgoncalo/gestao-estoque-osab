// @ts-nocheck

"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const formulario = document.getElementById("formAtivacao");
  const novaSenha = document.getElementById("novaSenha");
  const confirmarSenha = document.getElementById("confirmarSenha");
  const mensagem = document.getElementById("mensagemAtivacao");
  const botao = formulario?.querySelector('button[type="submit"]');
  const csrf = document.getElementById("csrfToken");

  if (!formulario || !botao || !csrf) return;

  botao.disabled = true;

  // Lê os tokens do convite recebido.
  const parametros = new URLSearchParams(
    window.location.hash.substring(1)
  );

  const accessToken = parametros.get("access_token");
  const refreshToken = parametros.get("refresh_token");
  const tipo = parametros.get("type");
  const erro = parametros.get("error_description");

  // Remove os tokens da barra de endereço imediatamente.
  if (window.location.hash) {
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search
    );
  }

  function mostrarMensagem(texto, sucesso = false) {
    mensagem.textContent = texto;
    mensagem.style.color = sucesso ? "#277335" : "#e43120";
  }

  if (erro) {
    mostrarMensagem(
      "O convite não pôde ser validado. Solicite um novo convite."
    );
    return;
  }

  if (!accessToken || !refreshToken || tipo !== "invite") {
    mostrarMensagem(
      "Convite inválido ou ausente. Abra o link recebido por e-mail."
    );
    return;
  }

  botao.disabled = false;

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const senha = novaSenha.value;
    const confirmacao = confirmarSenha.value;

    if (senha.length < 12) {
      mostrarMensagem(
        "A senha deve ter pelo menos 12 caracteres."
      );
      return;
    }

    if (senha !== confirmacao) {
      mostrarMensagem("As senhas não coincidem.");
      return;
    }

    botao.disabled = true;
    mostrarMensagem("Validando convite e definindo senha...", true);

    try {
      const resposta = await fetch("/ativar-conta/concluir", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": csrf.value
        },
        body: JSON.stringify({
          access_token: accessToken,
          refresh_token: refreshToken,
          senha: senha,
          confirmar_senha: confirmacao
        })
      });

      const conteudo = await resposta.json().catch(() => ({}));

      if (!resposta.ok || !conteudo.sucesso) {
        throw new Error(
          conteudo.erro || "Não foi possível ativar a conta."
        );
      }

      novaSenha.value = "";
      confirmarSenha.value = "";

      mostrarMensagem(
        "Senha definida! Você já pode acessar o OSAB.",
        true
      );

      botao.textContent = "Conta ativada";
      formulario.reset();

      setTimeout(() => {
        window.location.replace("/login");
      }, 1500);

    } catch (erro) {
      mostrarMensagem(
        erro.message || "Erro ao ativar a conta."
      );

      botao.disabled = false;
    }
  });
});
