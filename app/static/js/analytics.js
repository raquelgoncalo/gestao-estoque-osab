// @ts-nocheck

(() => {
  const money = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
  const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
  const norm = (v) =>
    String(v ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR")
      .trim();
  const root = document.querySelector("[data-analytics-page]");
  if (!root) return;
  const rows = [...root.querySelectorAll(".js-data-row")];
  const filters = [...root.querySelectorAll("[data-filter]")];
  const search = root.querySelector("[data-search]");
  const clear = root.querySelector("[data-clear-filters]");
  const summary = root.querySelector("[data-filter-summary]");
  const noResults = root.querySelector("[data-no-results]");
  const group = root.querySelector("[data-group-by]");
  const chart = root.querySelector("[data-dynamic-chart]");
  const metric = root.dataset.chartMetric || "count";
  root.querySelectorAll("[data-money]").forEach((el) => {
    const v = Number(el.dataset.money);
    if (Number.isFinite(v)) el.textContent = money.format(v);
  });
  rows.forEach((r) => {
    r.dataset.searchCache = norm(r.textContent);
    if (r.dataset.date) {
      const d = r.dataset.date.slice(0, 10).split("-");
      if (d.length === 3) {
        r.dataset.year = d[0];
        r.dataset.month = d[1];
      }
    }
  });
  filters.forEach((f) => {
    const key = f.dataset.filter;
    if (f.dataset.optionsFrom) {
      const k = f.dataset.optionsFrom;
      const vals = [
        ...new Set(rows.map((r) => r.dataset[k]).filter(Boolean)),
      ].sort((a, b) => a.localeCompare(b, "pt-BR"));
      vals.forEach((v) => {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = v;
        f.appendChild(o);
      });
    }
    if (key === "year" && !f.dataset.optionsFrom) {
      const vals = [...new Set(rows.map((r) => r.dataset.year).filter(Boolean))]
        .sort()
        .reverse();
      vals.forEach((v) => {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = v;
        f.appendChild(o);
      });
    }
  });
  function visible() {
    const q = norm(search?.value);
    return rows.filter((r) => {
      if (q && !r.dataset.searchCache.includes(q)) return false;
      for (const f of filters) {
        if (!f.value || f.value === "all") continue;
        if ((r.dataset[f.dataset.filter] || "") !== f.value) return false;
      }
      return true;
    });
  }
  function kpis(v) {
    root.querySelectorAll("[data-kpi]").forEach((el) => {
      const k = el.dataset.kpi;
      let x = 0;
      if (k === "count") x = v.length;
      else if (k === "active")
        x = v.filter((r) => r.dataset.active === "1").length;
      else if (k === "inactive")
        x = v.filter((r) => r.dataset.active === "0").length;
      else if (k === "low") x = v.filter((r) => r.dataset.low === "1").length;
      else if (k === "entries")
        x = v
          .filter((r) => r.dataset.type === "entrada")
          .reduce((s, r) => s + (Number(r.dataset.quantity) || 0), 0);
      else if (k === "exits")
        x = v
          .filter((r) => r.dataset.type === "saida")
          .reduce((s, r) => s + (Number(r.dataset.quantity) || 0), 0);
      else if (k === "value")
        x = v.reduce((s, r) => s + (Number(r.dataset.value) || 0), 0);
      else if (k === "quantity")
        x = v.reduce((s, r) => s + (Number(r.dataset.quantity) || 0), 0);
      else if (k === "paid")
        x = v.filter(
          (r) =>
            norm(r.dataset.payment).includes("pago") ||
            norm(r.dataset.payment).includes("em dia"),
        ).length;
      else if (k === "overdue")
        x = v.filter((r) => norm(r.dataset.payment).includes("atras")).length;
      else if (k === "roles")
        x = new Set(v.map((r) => r.dataset.role).filter(Boolean)).size;
      el.textContent = k === "value" ? money.format(x) : num.format(x);
    });
  }
  function draw(v) {
    if (!chart || !group) return;
    chart.replaceChildren();
    const key = group.value || group.options[0]?.value;
    if (!key) return;
    const map = new Map();
    v.forEach((r) => {
      let label = r.dataset[key] || "Sem informação";
      let val =
        metric === "value"
          ? Number(r.dataset.value) || 0
          : metric === "quantity"
            ? Number(r.dataset.quantity) || 0
            : 1;
      map.set(label, (map.get(label) || 0) + val);
    });
    const data = [...map.entries()].sort((a, b) => b[1] - a[1]);
    if (!data.length) {
      const e = document.createElement("div");
      e.className = "chart-empty";
      e.textContent = "Nenhum dado para os filtros selecionados.";
      chart.appendChild(e);
      return;
    }
    const max = Math.max(...data.map((x) => x[1]), 1);
    data.forEach(([label, val]) => {
      const row = document.createElement("div");
      row.className = "dynamic-chart-row";
      const l = document.createElement("div");
      l.className = "dynamic-chart-label";
      l.textContent = label;
      l.title = label;
      const t = document.createElement("div");
      t.className = "dynamic-chart-track";
      const b = document.createElement("div");
      b.className = "dynamic-chart-bar";
      b.style.width = `${Math.max((val / max) * 100, val ? 1 : 0)}%`;
      t.appendChild(b);
      const n = document.createElement("div");
      n.className = "dynamic-chart-value";
      n.textContent = metric === "value" ? money.format(val) : num.format(val);
      row.append(l, t, n);
      chart.appendChild(row);
    });
  }
  function apply() {
    const v = visible();
    const set = new Set(v);
    rows.forEach((r) => (r.hidden = !set.has(r)));
    if (summary)
      summary.textContent = `${v.length} de ${rows.length} registro(s) exibido(s).`;
    if (noResults) noResults.hidden = v.length !== 0 || rows.length === 0;
    kpis(v);
    draw(v);
  }
  [...filters, ...(search ? [search] : []), ...(group ? [group] : [])].forEach(
    (el) => el.addEventListener(el === search ? "input" : "change", apply),
  );
  clear?.addEventListener("click", () => {
    if (search) search.value = "";
    filters.forEach((f) => (f.value = "all"));
    apply();
    search?.focus();
  });
  apply();
})();
