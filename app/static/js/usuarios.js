// @ts-nocheck

"use strict";

document.addEventListener("DOMContentLoaded", () => {
  // ========================================
  // FORMATAR DATA DE CRIAÇÃO
  // ========================================

  document.querySelectorAll("[data-data-br]").forEach((elemento) => {
    const valor = elemento.dataset.dataBr;

    if (!valor) return;

    const data = new Date(valor);

    if (Number.isNaN(data.getTime())) {
      elemento.textContent = "—";
      return;
    }

    const dataFormatada = new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "America/Fortaleza",
    }).format(data);

    const horaFormatada = new Intl.DateTimeFormat("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "America/Fortaleza",
    }).format(data);

    const dataTexto = document.createElement("strong");
    dataTexto.textContent = dataFormatada;

    const horaTexto = document.createElement("small");
    horaTexto.textContent = horaFormatada;

    elemento.replaceChildren(dataTexto, horaTexto);
  });

  // ========================================
  // CONFIRMAR ATIVAÇÃO / DESATIVAÇÃO
  // ========================================

  document.querySelectorAll(".form-status-usuario").forEach((formulario) => {
    formulario.addEventListener("submit", (evento) => {
      const usuario = formulario.dataset.usuario || "este usuário";
      const acao = formulario.dataset.acao || "alterar";

      const confirmado = window.confirm(
        `Deseja realmente ${acao} o acesso de ${usuario}?`
      );

      if (!confirmado) {
        evento.preventDefault();
        return;
      }

      const botao = formulario.querySelector('button[type="submit"]');

      if (botao) {
        botao.disabled = true;
        botao.textContent = "Processando...";
      }
    });
  });
});
