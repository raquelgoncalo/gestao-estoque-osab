// @ts-nocheck
// Painel de estabelecimentos OSAB. Opera exclusivamente sobre registros já
// autorizados e retornados pelo servidor (políticas RLS do Supabase).
(() => {
  const root = document.getElementById("pagina-estabelecimentos");
  if (!root) return;
  const $ = (id) => document.getElementById(id);
  const rows = Array.from(root.querySelectorAll("tr.est-registro"));
  const num = new Intl.NumberFormat("pt-BR");
  const fields = ["est-busca", "est-tipo", "est-status", "est-ano", "est-mes", "est-de", "est-ate"];
  const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  let filtered = [];

  const clean = (v) => (v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const records = rows.map((tr) => ({
    tr,
    date: (tr.dataset.date || "").slice(0, 10),
    tipo: tr.dataset.tipo || "",
    active: tr.dataset.active || "",
    text: clean(tr.innerText || tr.textContent),
  }));

  [...new Set(records.map((r) => r.date.slice(0, 4)).filter(Boolean))]
    .sort((a, b) => b.localeCompare(a))
    .forEach((year) => $("est-ano").add(new Option(year, year)));

  const typeLabel = { loja: "Loja", funeraria: "Funerária", almoxarifado: "Almoxarifado" };

  function apply() {
    const search = clean($("est-busca").value.trim());
    const tipo = $("est-tipo").value;
    const status = $("est-status").value;
    const year = $("est-ano").value;
    const month = $("est-mes").value;
    const from = $("est-de").value;
    const to = $("est-ate").value;
    filtered = records.filter((r) =>
      (!search || r.text.includes(search)) &&
      (tipo === "all" || r.tipo === tipo) &&
      (status === "all" || r.active === status) &&
      (year === "all" || r.date.slice(0, 4) === year) &&
      (month === "all" || r.date.slice(5, 7) === month) &&
      (!from || (r.date && r.date >= from)) &&
      (!to || (r.date && r.date <= to))
    );
    const visible = new Set(filtered.map((r) => r.tr));
    records.forEach((r) => { r.tr.hidden = !visible.has(r.tr); });
    $("est-vazio").hidden = filtered.length !== 0;
    $("est-resumo").textContent = `${num.format(filtered.length)} de ${num.format(records.length)} estabelecimento(s) exibido(s).`;
    const count = (predicate) => filtered.filter(predicate).length;
    $("est-total").textContent = num.format(filtered.length);
    $("est-ativos").textContent = num.format(count((r) => r.active === "1"));
    $("est-inativos").textContent = num.format(count((r) => r.active === "0"));
    $("est-lojas").textContent = num.format(count((r) => r.tipo === "loja"));
    $("est-funerarias").textContent = num.format(count((r) => r.tipo === "funeraria"));
    draw();
  }

  function draw() {
    const chart = $("est-grafico");
    chart.replaceChildren();
    const group = $("est-agrupar").value;
    const totals = new Map();
    for (const r of filtered) {
      let label;
      if (group === "tipo") label = typeLabel[r.tipo] || "Não informado";
      else if (group === "status") label = r.active === "1" ? "Ativos" : "Inativos";
      else if (group === "ano") label = r.date.slice(0, 4) || "Sem data";
      else label = r.date ? r.date.slice(0, 7) : "Sem data";
      totals.set(label, (totals.get(label) || 0) + 1);
    }
    const data = [...totals.entries()].sort((a, b) =>
      group === "ano" || group === "mes" ? a[0].localeCompare(b[0]) : b[1] - a[1]);
    if (!data.length) {
      const empty = document.createElement("div");
      empty.className = "chart-empty";
      empty.textContent = "Nenhum dado para os filtros selecionados.";
      chart.append(empty);
      return;
    }
    const max = Math.max(...data.map(([, value]) => value), 1);
    for (const [label, value] of data) {
      const row = document.createElement("div"); row.className = "dynamic-chart-row";
      const name = document.createElement("div"); name.className = "dynamic-chart-label"; name.textContent = group === "mes" && /^\d{4}-\d{2}$/.test(label) ? `${months[Number(label.slice(5, 7)) - 1]} / ${label.slice(0, 4)}` : label; name.title = name.textContent;
      const track = document.createElement("div"); track.className = "dynamic-chart-track";
      const bar = document.createElement("div"); bar.className = "dynamic-chart-bar"; bar.style.width = `${value / max * 100}%`;
      const amount = document.createElement("div"); amount.className = "dynamic-chart-value"; amount.textContent = num.format(value);
      track.append(bar); row.append(name, track, amount); chart.append(row);
    }
  }

  fields.forEach((id) => $(id).addEventListener(id === "est-busca" ? "input" : "change", apply));
  $("est-agrupar").addEventListener("change", draw);
  $("est-limpar").addEventListener("click", () => {
    fields.forEach((id) => { $(id).value = id === "est-busca" || id === "est-de" || id === "est-ate" ? "" : "all"; });
    $("est-agrupar").value = "tipo";
    apply();
    $("est-busca").focus();
  });
  $("est-exportar").addEventListener("click", () => {
    const cols = ["Nome", "Tipo", "CNPJ", "Telefone", "Endereço", "Cadastro", "Status"];
    const quote = (value) => {
      const raw = String(value ?? "");
      const safe = /^[\s]*[=+@-]/.test(raw) ? "'" + raw : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [cols, ...filtered.map((r) => Array.from(r.tr.cells).map((td) => td.textContent.trim()))]
      .map((cols) => cols.map(quote).join(";")).join("\r\n");
    const blob = new Blob(["\uFEFF", lines], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "osab-estabelecimentos.csv";
    document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  });
  apply();
})();

document.querySelectorAll("[data-data-br]").forEach((elemento) => {
  const data = new Date(elemento.dataset.dataBr);

  if (Number.isNaN(data.getTime())) return;

  const formatoData = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Fortaleza",
  });

  const formatoHora = new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Fortaleza",
  });

  const dia = document.createElement("strong");
  dia.textContent = formatoData.format(data);

  const hora = document.createElement("small");
  hora.textContent = formatoHora.format(data);

  elemento.replaceChildren(dia, hora);
});
