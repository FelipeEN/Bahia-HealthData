/* Comparação independente: dados observados e semanas comuns, sem imputação de zeros. */
(() => {
  function summarize(results, ids, disease, start, end) {
  const cities = ids.map(id => {
    const result = results.find(r => r.city === id && r.disease === disease);
    const audit = result?.audit;
    const rows = new Map();
    let invalid = false;
    if (audit?.http === 200 && ["VALIDADO", "PARCIAL"].includes(audit.status)) {
      for (const row of result.rows || []) {
        if (row.cityCode !== id || row.disease !== disease || !/^\d{4}-\d{2}-\d{2}$/.test(row.day) || !Number.isFinite(Date.parse(row.day)) || new Date(row.day).toISOString().slice(0,10) !== row.day || row.day < start || row.day > end || !Number.isSafeInteger(row.cases) || row.cases < 0) { invalid = true; continue; }
        if (rows.has(row.day) && rows.get(row.day) !== row.cases) { invalid = true; rows.clear(); break; }
        rows.set(row.day, row.cases);
      }
    }
    const days = [...rows.keys()].sort();
    return { id, rows, weeks: days.length, observed: days.length ? [...rows.values()].reduce((a,b)=>a+b,0) : null, period: days.length ? [days[0],days.at(-1)] : null, status: days.length ? (invalid ? "PARCIAL" : audit.status) : "INDISPONÍVEL", reason: invalid ? "Registros incompatíveis ou conflitantes foram rejeitados." : audit?.reason || "Sem resposta utilizável." };
  });
  const common = cities.length && cities.every(c=>c.weeks) ? [...cities[0].rows.keys()].filter(day=>cities.every(c=>c.rows.has(day))).sort() : [];
  return { disease, commonWeeks: common.length, commonPeriod: common.length ? [common[0],common.at(-1)] : null, cities: cities.map(({rows,...c})=>({...c,comparable:common.length ? common.reduce((sum,day)=>sum+rows.get(day),0) : null})) };
}
  if (typeof module !== "undefined" && module.exports) { module.exports = { summarize }; return; }
  const app = window.BahiaHealthData, $ = id => document.getElementById(id);
  const labels = app.config.diseases;
  let visible = false, rangeKey = "", controller, chart, cityTask, ready = false;
  const fmt = n => n === null ? "Dados não disponíveis" : n.toLocaleString("pt-BR");
  function message(value) { $("comparison-status").textContent = value; }
  function clear() {
    controller?.abort(); controller = null;
    if (chart) { chart.destroy(); chart = null; }
    $("comparison-results").replaceChildren();
    $("comparison-chart-wrap").hidden = true;
    $("comparison-run").disabled = !ready;
  }
  async function loadCities() {
    if (ready || cityTask) return cityTask;
    cityTask = (async () => {
      try {
        const response = await fetch("/api/municipios");
        if (!response.ok) throw Error("IBGE indisponível");
        const cities = await response.json();
        if (!Array.isArray(cities) || cities.length < 2) throw Error("Lista insuficiente");
        const sorted = cities.filter(c=>/^29\d{5}$/.test(String(c.id)) && typeof c.nome === "string").sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
        if (sorted.length < 2) throw Error("Lista insuficiente");
        for (const id of ["comparison-city-a","comparison-city-b"]) {
          $(id).replaceChildren(new Option("Selecione um município",""), ...sorted.map(c=>new Option(c.nome,c.id)));
        }
        $("comparison-city-a").value = $("city-filter").value;
        ready = true;
        $("comparison-run").disabled = false;
        if (visible) message("Escolha dois municípios diferentes e clique em Comparar.");
      } catch {
        if (visible) message("Lista de municípios indisponível. Clique em Recarregar municípios.");
      } finally { cityTask = null; }
    })();
    return cityTask;
  }
  function sync(page, range) {
    const next = page === "municipal", key = range.start + "|" + range.end;
    if (visible !== next || rangeKey !== key) {
      clear();
      if (next) message("Selecione os municípios e consulte o período indicado.");
    }
    visible = next; rangeKey = key;
    $("comparison-panel").hidden = !next;
    $("comparison-period").textContent = range.start && range.end ? range.start + " a " + range.end : "Selecione um período válido acima.";
    if (next) loadCities();
  }
  function render(summary, names) {
    const output = $("comparison-results");
    const table = document.createElement("table"); table.className = "data-table";
    const head = table.createTHead().insertRow();
    for (const name of ["Doença","Município","Casos observados","Semanas retornadas","Período retornado","Casos em semanas comuns","Semanas comuns","Status / fonte"]) {
      const th = document.createElement("th"); th.scope = "col"; th.textContent = name; head.append(th);
    }
    const body = table.createTBody();
    for (const group of summary) for (const city of group.cities) {
      const row = body.insertRow();
      const values = [labels[group.disease].label,names[city.id],fmt(city.observed),String(city.weeks),city.period?.join(" a ") || "—",fmt(city.comparable),String(group.commonWeeks),city.status + " · InfoDengue · " + city.reason];
      for (const value of values) row.insertCell().textContent = value;
    }
    const note = document.createElement("p"); note.className = "note";
    note.textContent = summary.map(g=>labels[g.disease].label + ": " + (g.commonPeriod ? g.commonPeriod.join(" a ") + " (" + g.commonWeeks + " semanas coincidentes)" : "sem semanas comuns")).join(" | ");
    output.replaceChildren(table,note);
    if (!summary.some(g=>g.commonWeeks) || !window.Chart) return;
    $("comparison-chart-wrap").hidden = false;
    chart = new Chart($("comparison-chart"), {type:"bar",data:{labels:summary.map(g=>labels[g.disease].label),datasets:Object.keys(names).map((id,i)=>({label:names[id],data:summary.map(g=>g.cities.find(c=>c.id===id).comparable),backgroundColor:["#278a88","#8474b7"][i]}))},options:{responsive:true,maintainAspectRatio:false,scales:{y:{beginAtZero:true,ticks:{precision:0}}},plugins:{legend:{position:"bottom"}}}});
  }
  async function run() {
    clear();
    const ids = [$("comparison-city-a").value,$("comparison-city-b").value];
    const range = app.dashboard.dateRange(), today = new Date().toISOString().slice(0,10);
    if (!ids.every(id=>/^29\d{5}$/.test(id)) || ids[0] === ids[1]) { message("Selecione dois municípios diferentes."); return; }
    if (!range.start || !range.end || range.start > range.end || range.start < "2010-01-01" || range.end > today) { message("Período inválido. Ajuste o filtro acima."); return; }
    const choice = $("comparison-disease").value;
    const diseases = choice === "all" ? Object.keys(labels) : [choice];
    const names = Object.fromEntries(ids.map((id,i)=>[id,$(i?"comparison-city-b":"comparison-city-a").selectedOptions[0].textContent]));
    const current = new AbortController(); controller = current;
    $("comparison-run").disabled = true; message("Consultando InfoDengue para os municípios selecionados…");
    try {
      // No máximo seis consultas, reutilizando cache, timeout e auditoria existentes.
      const jobs = ids.flatMap(city=>diseases.map(disease=>({city,disease})));
      const results = await Promise.all(jobs.map(async ({city,disease})=>{
        const source = app.config.sources.find(s=>s.id===disease);
        const result = await app.api.querySource(source,location.origin+"/api/dados/"+disease,{...range,city},current.signal);
        return {...result,city,disease};
      }));
      if (current.signal.aborted || controller !== current) return;
      app.dashboard.addComparisonAudit(results.map(r=>({...r.audit,source:r.audit.source+" · "+names[r.city]})));
      const summary = diseases.map(d=>summarize(results,ids,d,range.start,range.end));
      render(summary,names);
      message(summary.some(g=>g.commonWeeks) ? "Comparação concluída. O gráfico usa somente semanas presentes nas duas respostas." : "Não há semanas comuns utilizáveis. Confira os dados observados e a auditoria.");
    } catch { if (!current.signal.aborted) message("Não foi possível concluir a comparação."); }
    finally { if (controller === current) { controller = null; $("comparison-run").disabled = !ready; } }
  }
  function setup() {
    $("comparison-run").addEventListener("click",run);
    $("comparison-reload").addEventListener("click",loadCities);
    for (const id of ["comparison-city-a","comparison-city-b","comparison-disease"]) $(id).addEventListener("change",()=>{clear();message("Filtros alterados. Clique em Comparar.");});
    for (const id of ["period-filter","start-date","end-date"]) $(id).addEventListener("change",()=>sync(app.dashboard.currentPage(),app.dashboard.dateRange()));
  }
  app.comparison = {setup,sync};
})();
