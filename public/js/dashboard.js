/* Renderização dos indicadores, gráficos, mapa e auditoria. */
(() => {
  const app = window.BahiaHealthData;
  const { diseases, sources } = app.config;
  let page = "overview";
  let records = [];
  let evidence = [];
  let audit = [];
  let charts = [];
  let map = null;
  let loading = false;

  const $ = id => document.getElementById(id);
  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const fmt = value => Number(value).toLocaleString("pt-BR");

  function dateRange() {
    const end = new Date();
    const mode=$("period-filter").value;
    if(mode==="all") return {start:"2010-01-01",end:end.toISOString().slice(0,10)};
    if(mode==="custom") return {start:$("start-date").value,end:$("end-date").value};
    const start = new Date(end);
    start.setMonth(start.getMonth() - Number($("period-filter").value));
    return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
  }
  function currentRows(disease) {
    return records.filter(row => !disease || row.disease === disease);
  }
  function sourcePeriod(rows) {
    const dates = rows.map(row => row.day).sort();
    return dates.length ? `${dates[0]} a ${dates.at(-1)}` : "Dados não disponíveis";
  }
  function sourceLabel(rows) {
    return [...new Set(rows.map(row => sources.find(s => s.id === row.source)?.name || row.source))].join(", ");
  }
  function evidenceFor(disease) {
    return evidence.filter(item => item.diseases.includes(disease));
  }
  function stateFor(disease) {
    if (loading) return "NÃO VALIDADO";
    const relevant = evidenceFor(disease);
    if (!relevant.length) return "INDISPONÍVEL";
    if (currentRows(disease).length && relevant.some(item => item.status === "VALIDADO")) {
      return relevant.some(item => item.status === "PARCIAL") ? "PARCIAL" : "VALIDADO";
    }
    return relevant.some(item => item.status === "PARCIAL") ? "PARCIAL" : "INDISPONÍVEL";
  }
  function badge(status) {
    const cls = status === "VALIDADO" ? "valid" : status === "PARCIAL" ? "partial" : "off";
    return `<span class="badge ${cls}">${escapeHTML(status)}</span>`;
  }
  function panel(title, subtitle, body) {
    return `<section class="panel"><div class="panel-head"><div><h2>${escapeHTML(title)}</h2><p class="panel-sub">${escapeHTML(subtitle)}</p></div></div>${body}</section>`;
  }
  function empty() { return '<div class="empty">Dados não disponíveis</div>'; }
  function kpi(name, value, foot, icon, color) {
    return `<article class="card kpi"><div class="kpi-top"><span class="kpi-name">${escapeHTML(name)}</span><span class="icon-box ${color}"><i data-lucide="${icon}"></i></span></div><div class="kpi-value">${escapeHTML(value)}</div><div class="kpi-foot">${escapeHTML(foot)}</div></article>`;
  }
  function chartBox(id, rows) {
    return rows.length ? `<div class="chart-area"><canvas id="${id}" role="img" aria-label="${id === "line-chart" ? "Evolução temporal" : "Comparação municipal"}"></canvas></div>` : empty();
  }

  function render() {
    charts.forEach(chart => chart.destroy());
    charts = [];
    if (map) { map.remove(); map = null; }

    const titles = {
      overview: ["Bahia HealthData", "Monitoramento epidemiológico de arboviroses no município selecionado da Bahia."],
      dengue: ["Dengue", "Indicadores e evidências retornados pelas fontes configuradas."],
      chikungunya: ["Chikungunya", "Indicadores e evidências retornados pelas fontes configuradas."],
      zika: ["Zika", "Indicadores e evidências retornados pelas fontes configuradas."],
      municipal: ["Análise por Município", "Comparação somente entre municípios identificados em respostas válidas."],
      about: ["Sobre o Projeto", "Acesso técnico, integração e critérios de validação."]
    };
    const [title, subtitle] = titles[page];
    $("page-title").textContent = title;
    document.body.dataset.page = page;
    $('refresh-button').textContent = page === 'municipal' ? 'Comparar municípios' : 'Consultar fontes';
    $('city-filter').parentElement.hidden = page === 'municipal';
    $('favorite-toggle').hidden = page === 'municipal';
    $('save-search').hidden = page === 'municipal';
    $("page-subtitle").textContent = subtitle;
    $("breadcrumb").textContent = `Painel epidemiológico / ${title}`;

    const selectedDiseases = ["dengue", "chikungunya", "zika"].includes(page) ? [page] : Object.keys(diseases);
    const rows = currentRows().filter(row => selectedDiseases.includes(row.disease));
    let html = "";

    if (page === "about") {
      html = `<div class="about-grid">
        ${panel("Uma visão integrada da saúde pública", "Propósito e critérios", '<p class="about-copy">O Bahia HealthData organiza indicadores epidemiológicos de Dengue, Chikungunya e Zika para o estado da Bahia.</p><p class="about-copy">Os indicadores só aparecem quando uma consulta retorna dados compatíveis com o contrato definido. Nenhum valor é carregado como demonstração.</p>')}
        ${panel("Limites desta implementação", "Acesso técnico", '<p class="about-copy">O backend consulta as fontes oficiais e bloqueia indicadores ainda não validados.</p><div class="notice">As fontes são consultadas automaticamente. Consulte o painel de auditoria para ver as chamadas realizadas nesta sessão.</div>')}
      </div>`;
    } else {
      const valid = rows.length > 0 && !loading;
      const foot = valid ? `${sourceLabel(rows)} · ${sourcePeriod(rows)}` : "Dados não disponíveis";
      const cases = valid ? fmt(rows.reduce((sum, row) => sum + row.cases, 0)) : "Dados não disponíveis";
      const deathsAvailable = false;
      const deaths = deathsAvailable ? fmt(rows.reduce((sum, row) => sum + row.deaths, 0)) : "Dados não disponíveis";
      const cities = valid ? rows.filter(row => row.city) : [];
      const cityCount = cities.length ? fmt(new Set(cities.map(row => row.city)).size) : "Dados não disponíveis";

      if (page === "overview") html += `<section class="disease-grid">${selectedDiseases.map((d,i)=>{const r=rows.filter(x=>x.disease===d);return kpi(diseases[d].label, r.length && !loading ? fmt(r.reduce((a,x)=>a+x.cases,0)) : "Dados não disponíveis", r.length && !loading ? "Casos notificados · "+sourcePeriod(r) : "Sem registros no período", "activity", ["blue","red","purple"][i]);}).join("")}</section>`;
      html += `<section class="kpi-grid">
        ${kpi("Casos notificados", cases, foot, "users", "blue")}
        ${kpi("Semanas com registros", valid ? fmt(new Set(rows.map(r=>r.day)).size) : "Dados não disponíveis", foot, "calendar", "red")}
        ${kpi("Municípios identificados", cityCount, cities.length ? foot : "Dados não disponíveis", "map-pin", "purple")}
        ${kpi("Doenças com evidência", selectedDiseases.filter(d => currentRows(d).length).length.toString(), "Somente registros recebidos nesta sessão", "activity", "orange")}
      </section>`;

      const cityRows = rows.filter(row => row.city);
      html += `<div class="charts-grid featured-charts">
        ${panel("Evolução semanal de casos", `Casos notificados · ${foot}`, chartBox("line-chart", rows))}
        ${panel("Mapa da Bahia", "Malha municipal do IBGE · clique para selecionar", '<div id="map" class="map-wrap"></div><p class="note map-legend"><span class="swatch selected"></span> Município consultado <span class="swatch"></span> Demais municípios (sem consulta)</p><p id="map-note" class="note">Carregando malha geográfica…</p>')}
      </div>`;
      html += panel("Evidência por doença", "Estado independente por componente",
        selectedDiseases.map(disease => {
          const details = evidenceFor(disease);
          const description = details.length
            ? details.map(item => `${item.source}: ${item.status} · ${item.reason || "Resposta reconhecida"}`).join(" | ")
            : "Nenhuma resposta com evidência para esta doença.";
          const diseaseRows = currentRows(disease);
          return `<div class="source-row"><strong>${diseases[disease].label}</strong> ${badge(stateFor(disease))}<br>${escapeHTML(description)}<br>Indicador: ${escapeHTML(diseaseRows.length ? `${sourceLabel(diseaseRows)} · ${sourcePeriod(diseaseRows)}` : "Dados não disponíveis")}</div>`;
        }).join("")
      );

      html += `<div class="lower-grid">${panel("Casos no município", foot, chartBox("bar-chart", cityRows))}${panel("Distribuição por doença", foot, rows.some(r=>r.cases>0)?'<div class="donut-wrap"><canvas id="donut-chart"></canvas></div>':empty())}</div>`;
      const ranking = new Map();
      cityRows.forEach(row => ranking.set(row.city, (ranking.get(row.city) || 0) + row.cases));
      const table = ranking.size
        ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Posição</th><th>Município</th><th>Casos notificados</th><th>Fonte e período</th></tr></thead><tbody>${[...ranking].sort((a,b) => b[1]-a[1]).map(([city,total],i) => `<tr><td>${i+1}</td><td>${escapeHTML(city)}</td><td>${fmt(total)}</td><td>${escapeHTML(foot)}</td></tr>`).join("")}</tbody></table></div>`
        : empty();
      html += panel(page === "municipal" ? "Detalhamento municipal" : "Ranking e tabela municipal", `Somente municípios presentes em respostas válidas · ${cityRows.length ? foot : "Dados não disponíveis"}`, table);
    }

    app.comparison.sync(page, dateRange());
    $("dashboard").innerHTML = page === "municipal" ? "" : html;
    drawMap(rows);
    if (!loading) drawVisuals(rows);
    if (window.lucide) window.lucide.createIcons();
  }

  function drawVisuals(rows) {
    if (!rows.length || !window.Chart) return;
    Chart.defaults.color = "#526b78"; Chart.defaults.borderColor = "#dce7eb";
    const base = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } }, scales: { y: { beginAtZero: true } } };
    const days = [...new Set(rows.map(row => row.day))].sort();
    const datasets = Object.keys(diseases).filter(d => rows.some(row => row.disease === d)).map(d => ({
      label: diseases[d].label,
      data: days.map(day => {const matches=rows.filter(row=>row.day===day && row.disease===d);return matches.length?matches.reduce((sum,row)=>sum+row.cases,0):null;}),
      borderColor: diseases[d].color, backgroundColor: diseases[d].color, tension: .25, pointRadius: 0, borderWidth: 2.5, spanGaps: false
    }));
    const line = $("line-chart");
    if (line) charts.push(new Chart(line, { type: "line", data: { labels: days, datasets }, options: base }));

    const bar = $("bar-chart");
    if (bar) {
      const totals = new Map();
      rows.filter(row => row.city).forEach(row => totals.set(row.city, (totals.get(row.city) || 0) + row.cases));
      const top = [...totals].sort((a,b) => b[1]-a[1]).slice(0,10);
      charts.push(new Chart(bar, { type: "bar", data: { labels: top.map(x => x[0]), datasets: [{ label: "Casos notificados", data: top.map(x => x[1]), backgroundColor: "#72b5a5" }] }, options: { ...base, indexAxis: "y", plugins: { legend: { display: false } } } }));
    }

    const donut = $("donut-chart");
    if (donut) {
      const totals = Object.keys(diseases).map(d => rows.some(row=>row.disease===d)?rows.filter(row => row.disease === d).reduce((sum,row) => sum + row.cases, 0):null);
      charts.push(new Chart(donut, { type: "doughnut", data: { labels: Object.values(diseases).map(d => d.label), datasets: [{ data: totals, backgroundColor: Object.values(diseases).map(d => d.color) }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } } }));
    }

  }
  let geometryPromise;
  function geometry(){
    if(!geometryPromise)geometryPromise=fetch('/api/mapa/bahia').then(r=>{if(!r.ok)throw Error('IBGE indisponível');return r.json();}).catch(e=>{geometryPromise=null;throw e;});
    return geometryPromise;
  }
  function drawMap(rows){
    const el=$("map"); if(!el)return;
    if(!window.L){$("map-note").textContent="Biblioteca do mapa indisponível.";return;}
    const cityId=$("city-filter").value;
    geometry().then(geo=>{
      if(!el.isConnected)return;
      const select=$("city-filter");
      map=L.map(el,{scrollWheelZoom:false,attributionControl:false});
      const layer=L.geoJSON(geo,{style:f=>({color:'#ffffff',weight:.7,fillOpacity:1,fillColor:String(f.properties?.codarea)===cityId?'#328d89':'#c5dce0'}),onEachFeature:(f,l)=>{const id=String(f.properties?.codarea);const option=[...select.options].find(o=>o.value===id);const name=option?.textContent||id;l.bindTooltip(escapeHTML(name)+(id===cityId&&rows.length&&!loading?' · '+fmt(rows.reduce((a,r)=>a+r.cases,0))+' notificações retornadas':''));l.on('click',()=>{if([...select.options].some(o=>o.value===id)){select.value=id;queryAll();}});}}).addTo(map);
      map.fitBounds(layer.getBounds(),{padding:[12,12]});
      $("map-note").textContent='Fonte cartográfica: IBGE. As cores identificam a seleção, não incidência estadual.';
    }).catch(()=>{if(el.isConnected)$("map-note").textContent='Não foi possível carregar a malha do IBGE. Consulte novamente.';});
  }

  function renderSources() {
    $("source-list").innerHTML = sources.map(source => {
      const state = app.registry[source.id];
      return `<div class="source-row"><strong>${escapeHTML(source.name)}</strong> ${badge(state.status)}<br>Cobertura esperada: ${escapeHTML(source.coverage)}<br>Limitação: ${escapeHTML(source.limit)}<br>Endpoint configurado: ${state.url ? escapeHTML(app.api.safeUrl(state.url)) : "não configurado"}<br>Motivo: ${escapeHTML(state.reason)}</div>`;
    }).join("");
  }
  function renderAudit() {
    $("audit-list").innerHTML = audit.length ? audit.slice().reverse().map(item =>
      `<article class="audit-row"><strong>${escapeHTML(item.source)}</strong> · ${escapeHTML(item.time)} · ${escapeHTML(item.method)} ${badge(item.status)}<br>Endpoint chamado: ${escapeHTML(item.endpoint)}<br>HTTP: ${escapeHTML(item.http ?? "sem resposta")} · Duração: ${escapeHTML(item.duration)} ms · Registros: ${escapeHTML(item.count ?? "Dados não disponíveis")}<br>Período retornado: ${escapeHTML(item.period ?? "Dados não disponíveis")} · Recorte: ${escapeHTML(item.geo ?? "Dados não disponíveis")} · Atualização informada: ${escapeHTML(item.updated ?? "Dados não disponíveis")}<br>Falha/observação: ${escapeHTML(item.reason || "nenhuma")}<br>Prévia segura: <div class="audit-preview">${escapeHTML(item.preview ?? "Dados não disponíveis")}</div></article>`
    ).join("") : '<div class="empty">Nenhuma requisição realizada.</div>';
    $("global-status").lastChild.textContent = loading ? " Consultando fontes" : audit.length ? ` ${audit.length} tentativa(s) registrada(s)` : " Aguardando configuração";
  }

  async function updateCities() {
    if ($("city-filter").options.length > 1) return;
    try {
      const r=await fetch('/api/municipios'); if(!r.ok)return;
      const cities=await r.json();
      const select=$("city-filter"), selected=select.value;
      select.replaceChildren(...cities.map(c=>new Option(c.nome,c.id)));
      select.value=selected;
    } catch {}
  }

  async function queryAll() {
    const range=dateRange();
    if(!range.start||!range.end||range.start>range.end||range.start<"2010-01-01"||range.end>new Date().toISOString().slice(0,10)){ $("filter-note").textContent="Período inválido; ajuste as datas e consulte novamente."; return; }
    if (app.controller) app.controller.abort();
    app.controller = new AbortController();
    const signal = app.controller.signal;
    records = [];
    evidence = [];
    loading = true;
    updateCities();
    $("refresh-button").disabled = true;
    $("filter-note").textContent = "Consultando endpoints configurados…";
    render();

    const configured = sources.filter(source => app.registry[source.id].url);
    if (!configured.length) {
      loading = false;
      $("refresh-button").disabled = false;
      $("filter-note").textContent = "Dados não disponíveis · nenhum endpoint configurado.";
      renderSources(); render(); renderAudit();
      return;
    }

    const { start, end } = dateRange();
    const city = $("city-filter").value;
    const results = await Promise.all(configured.map(source =>
      app.api.querySource(source, app.registry[source.id].url, { start, end, city }, signal)
    ));
    if (signal.aborted) return;

    results.forEach(result => {
      audit.push(result.audit);
      const source = sources.find(s => s.name === result.audit.source);
      if(source) Object.assign(app.registry[source.id], {status:result.audit.status,reason:result.audit.reason});
      if (result.rows.length) {
        records.push(...result.rows);
        evidence.push({
          source: result.audit.source,
          status: result.audit.status,
          reason: result.audit.reason || "Resposta reconhecida com recorte Bahia.",
          diseases: result.diseases
        });
      } else if (true) {
        evidence.push({
          source: result.audit.source, status: result.audit.status,
          reason: result.audit.reason, diseases: result.diseases
        });
      }
    });

    loading = false;
    updateCities();
    $("refresh-button").disabled = false;
    $("filter-note").textContent = records.length
      ? `Consulta concluída · ${records.length} registro(s) utilizável(is).`
      : "Dados não disponíveis · consulte a auditoria.";
    renderSources(); renderAudit(); render();
  }

  function setup() {
    window.addEventListener('dashboard-visible', () => { if (map) map.invalidateSize(); });
    app.registry = Object.fromEntries(sources.map(source => [source.id, {
      url: "", status: "NÃO VALIDADO", reason: "Endpoint não configurado"
    }]));
    app.controller = null;

    sources.forEach(source => { app.registry[source.id].url = location.origin + '/api/dados/' + source.id; });
    app.comparison.setup();
    $("apply-endpoints").addEventListener("click", () => page === "municipal" ? app.comparison.run() : queryAll());
    queryAll();
    $("refresh-button").addEventListener("click", () => { if(page === "municipal") return app.comparison.run(); const r=dateRange(); if(r.start && r.end && r.start<=r.end && r.start>='2010-01-01' && r.end<=new Date().toISOString().slice(0,10)) app.personal?.recordQuery(r, page); queryAll(); });
    $("start-date").value="2020-01-01";
    $("end-date").value=new Date().toISOString().slice(0,10);
    $("end-date").max=$("end-date").value;
    $("period-filter").addEventListener("change",()=>{const custom=$("period-filter").value==="custom"; $("custom-period").hidden=!custom; if(!custom)queryAll(); else {if(app.controller)app.controller.abort(); $("refresh-button").disabled=false; records=[]; evidence=[]; loading=false; render(); $("filter-note").textContent="Escolha as datas e clique em Consultar fontes.";}});
    $("city-filter").addEventListener("change", queryAll);

    document.querySelectorAll(".nav-btn").forEach(button => button.addEventListener("click", () => {
      page = button.dataset.page;
      document.querySelectorAll(".nav-btn").forEach(item => item.classList.toggle("active", item === button));
      $("sidebar").classList.remove("open");
      $("sidebar-shade").classList.remove("open");
      $("menu-toggle").setAttribute("aria-expanded","false");
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }));
    $("menu-toggle").addEventListener("click", () => {
      const open = $("sidebar").classList.toggle("open");
      $("sidebar-shade").classList.toggle("open",open);
      $("menu-toggle").setAttribute("aria-expanded",String(open));
    });
    $("sidebar-shade").addEventListener("click", () => {
      $("sidebar").classList.remove("open");
      $("sidebar-shade").classList.remove("open");
      $("menu-toggle").setAttribute("aria-expanded","false");
    });

    renderSources(); renderAudit(); render();
    if (window.lucide) window.lucide.createIcons();
  }

  async function applyFilters(filters) {
    await updateCities();
    const city = $("city-filter");
    if (![...city.options].some(o => o.value === filters.codigo_ibge)) throw new Error('Município indisponível na lista do IBGE.');
    city.value = filters.codigo_ibge;
    if (filters.periodo) $("period-filter").value = filters.periodo;
    if (filters.periodo === 'custom') { $('start-date').value = filters.inicio; $('end-date').value = filters.fim; }
    $('custom-period').hidden = $('period-filter').value !== 'custom';
    if (filters.doenca && ['dengue','chikungunya','zika','todas'].includes(filters.doenca)) {
      page = filters.doenca === 'todas' ? 'overview' : filters.doenca;
      document.querySelectorAll('.nav-btn').forEach(item => item.classList.toggle('active', item.dataset.page === page));
    }
    return queryAll();
  }
  app.dashboard = { geometry, setup, applyFilters, dateRange, currentPage: () => page, addComparisonAudit(items) { audit.push(...items); renderAudit(); } };
})();
