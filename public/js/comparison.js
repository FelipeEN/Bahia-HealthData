/* Comparação independente: dados observados e semanas comuns, sem imputação de zeros. */
(() => {
  const validDate = day => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10) === day;
  function validate(ids, diseases, range, available) {
    if (ids.length < 2 || new Set(ids).size !== ids.length || !ids.every(id=>available.includes(id))) throw Error('Selecione municípios diferentes da lista do IBGE.');
    if (!diseases.length || !diseases.every(d=>['dengue','chikungunya','zika'].includes(d))) throw Error('Doença inválida.');
    if (![range.start,range.end].every(validDate) || range.start>range.end || range.start<'2010-01-01' || range.end>new Date().toISOString().slice(0,10)) throw Error('Período inválido.');
  }
  async function collect(jobs, query, signal, onResult=()=>{}) {
    const unique=[...new Map(jobs.map(j=>[j.city+'|'+j.disease,j])).values()];
    const results=[]; let cursor=0;
    await Promise.all(Array.from({length:Math.min(3,unique.length)},async()=>{
      while(!signal.aborted && cursor<unique.length) {
        const job=unique[cursor++]; let result;
        try { result=await query(job); } catch(error) { result={rows:[],audit:{status:'INDISPONÍVEL',reason:error.message}}; }
        const item={...result,...job}; results.push(item); onResult(item);
      }
    }));
    return results;
  }
  function timeline(summary) {
    const dates=summary.flatMap(g=>g.cities.flatMap(c=>Object.keys(c.series))).sort();
    if(!dates.length)return [];
    const days=new Set(dates);
    for(let time=Date.parse(dates[0]);time<=Date.parse(dates.at(-1));time+=7*86400000)days.add(new Date(time).toISOString().slice(0,10));
    return [...days].sort();
  }
  function difference(group) {
    const [a,b]=group.cities;
    const delta=a.comparable===null || b.comparable===null ? null : a.comparable-b.comparable;
    return {absolute:delta===null?null:Math.abs(delta),percent:delta===null || b.comparable===0?null:100*delta/b.comparable,reference:b.id};
  }
  function summarize(results, ids, disease, start, end) {
  const cities = ids.map(id => {
    const result = results.find(r => r.city === id && r.disease === disease);
    const audit = result?.audit;
    const rows = new Map();
    let invalid = false;
    if (audit?.http === 200 && ["VALIDADO", "PARCIAL"].includes(audit.status)) {
      for (const row of result.rows || []) {
        if (row.cityCode !== id || row.disease !== disease || !/^\d{4}-\d{2}-\d{2}$/.test(row.day) || !Number.isFinite(Date.parse(row.day)) || new Date(row.day).toISOString().slice(0,10) !== row.day || new Date(row.day).getUTCDay() !== 0 || row.day < start || row.day > end || !Number.isSafeInteger(row.cases) || row.cases < 0) { invalid = true; continue; }
        if (rows.has(row.day) && rows.get(row.day) !== row.cases) { invalid = true; rows.clear(); break; }
        rows.set(row.day, row.cases);
      }
    }
    const days = [...rows.keys()].sort();
    return { id, rows, series:Object.fromEntries(rows), weeks: days.length, observed: days.length ? [...rows.values()].reduce((a,b)=>a+b,0) : null, period: days.length ? [days[0],days.at(-1)] : null, status: days.length ? (invalid ? "PARCIAL" : audit.status) : (audit?.status === "NÃO VALIDADO" ? audit.status : "INDISPONÍVEL"), reason: invalid ? "Registros incompatíveis ou conflitantes foram rejeitados." : audit?.reason || "Sem resposta utilizável." };
  });
  const common = cities.length && cities.every(c=>c.weeks) ? [...cities[0].rows.keys()].filter(day=>cities.every(c=>c.rows.has(day))).sort() : [];
  return { disease, commonWeeks: common.length, commonPeriod: common.length ? [common[0],common.at(-1)] : null, cities: cities.map(({rows,...c})=>({...c,comparable:common.length ? common.reduce((sum,day)=>sum+rows.get(day),0) : null})) };
}
  if (typeof module !== "undefined" && module.exports) { module.exports = { summarize, validate, collect, timeline, difference }; return; }
  const app = window.BahiaHealthData, $ = id => document.getElementById(id);
  const labels = app.config.diseases;
  let visible = false, rangeKey = "", controller, chart, lineChart, map, cityTask, ready = false, cities = [], mapRevision = 0;
  const colors=['#278a88','#8474b7'];
  const fmt = n => n === null ? "Dados não disponíveis" : n.toLocaleString("pt-BR");
  function message(value) { $("comparison-status").textContent = value; }
  function clear() {
    controller?.abort(); controller = null;
    if (chart) { chart.destroy(); chart = null; }
    if(lineChart){lineChart.destroy();lineChart=null;}
    mapRevision++; if(map){map.remove();map=null;}
    $('comparison-visuals').hidden=true;
    $('comparison-panel').setAttribute('aria-busy','false');
    $("comparison-results").replaceChildren();
    $("comparison-chart-wrap").hidden = true;
    $("comparison-run").disabled = !ready;
  }
  async function loadCities() {
    if (cityTask) return cityTask;
    if (ready) return;
    cityTask = (async () => {
      try {
        const response = await fetch("/api/municipios");
        if (!response.ok) throw Error("IBGE indisponível");
        cities = await response.json();
        if (!Array.isArray(cities) || cities.length < 2) throw Error("Lista insuficiente");
        const sorted = cities.filter(c=>/^29\d{5}$/.test(String(c.id)) && typeof c.nome === "string").sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
        cities = sorted;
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
    const diff=document.createElement('p'); diff.className='note';
    diff.textContent=summary.map(g=>{const d=difference(g);return labels[g.disease].label+': diferença absoluta '+fmt(d.absolute)+'; variação de '+names[g.cities[0].id]+' em relação a '+names[d.reference]+' (referência): '+(d.percent===null?'não calculável':d.percent.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%');}).join(' | ');
    output.replaceChildren(table,note,diff);
    $('comparison-visuals').hidden=false;
    drawMap(summary,names);
    if(window.Chart){
      const days=timeline(summary);
      lineChart=new Chart($('comparison-line'),{type:'line',data:{labels:days,datasets:summary.flatMap((g,d)=>g.cities.map((c,i)=>({label:names[c.id]+' · '+labels[g.disease].label,data:days.map(day=>c.series[day]??null),borderColor:colors[i],backgroundColor:colors[i],borderDash:[[],[6,3],[2,3]][d],spanGaps:false,tension:0,pointRadius:2})))},options:{responsive:true,maintainAspectRatio:false,scales:{x:{title:{display:true,text:'Início da semana epidemiológica'}},y:{beginAtZero:true,title:{display:true,text:'Casos notificados'}}},plugins:{legend:{position:'bottom'}}}});
    }
    if (!summary.some(g=>g.commonWeeks) || !window.Chart) return;
    $("comparison-chart-wrap").hidden = false;
    chart = new Chart($("comparison-chart"), {type:"bar",data:{labels:summary.map(g=>labels[g.disease].label),datasets:summary[0].cities.map(({id},i)=>({label:names[id],data:summary.map(g=>g.cities.find(c=>c.id===id).comparable),backgroundColor:["#278a88","#8474b7"][i]}))},options:{responsive:true,maintainAspectRatio:false,scales:{y:{beginAtZero:true,ticks:{precision:0}}},plugins:{legend:{position:"bottom"},tooltip:{callbacks:{afterLabel:context=>{const g=summary[context.dataIndex];return g.commonWeeks+' semanas comuns · '+g.commonPeriod?.join(' a ')+' · InfoDengue';}}}}}});
  }
  async function run() {
    clear();
    const ids = [$("comparison-city-a").value,$("comparison-city-b").value];
    const range = app.dashboard.dateRange(), today = new Date().toISOString().slice(0,10);
    if (!ids.every(id=>/^29\d{5}$/.test(id)) || ids[0] === ids[1]) { message("Selecione dois municípios diferentes."); return; }
    if (!range.start || !range.end || range.start > range.end || range.start < "2010-01-01" || range.end > today) { message("Período inválido. Ajuste o filtro acima."); return; }
    const choice = $("comparison-disease").value;
    const diseases = choice === "all" ? Object.keys(labels) : [choice];
    try{validate(ids,diseases,range,cities.map(c=>String(c.id)));}catch(e){message(e.message);return;}
    const names = Object.fromEntries(ids.map((id,i)=>[id,$(i?"comparison-city-b":"comparison-city-a").selectedOptions[0].textContent]));
    const current = new AbortController(); controller = current;
    $("comparison-run").disabled = true; message("Consultando InfoDengue para os municípios selecionados…");
    try {
      $('comparison-panel').setAttribute('aria-busy','true');
      // No máximo três consultas simultâneas, reutilizando cache, timeout e auditoria existentes.
      const jobs = ids.flatMap(city=>diseases.map(disease=>({city,disease})));
      const results = await collect(jobs,async ({city,disease})=>{
        const source = app.config.sources.find(s=>s.id===disease);
        const result = await app.api.querySource(source,location.origin+"/api/dados/"+disease,{...range,city},current.signal);
        return {...result,city,disease};
      },current.signal,r=>app.dashboard.addComparisonAudit([{...r.audit,source:r.audit.source+' · '+names[r.city]+' ('+r.city+') · '+r.disease}]));
      if (current.signal.aborted || controller !== current) return;
      const summary = diseases.map(d=>summarize(results,ids,d,range.start,range.end));
      render(summary,names);
      message(summary.some(g=>g.commonWeeks) ? "Comparação concluída. O gráfico usa somente semanas presentes nas duas respostas." : "Não há semanas comuns utilizáveis. Confira os dados observados e a auditoria.");
    } catch { if (!current.signal.aborted) message("Não foi possível concluir a comparação."); }
    finally { if (controller === current) { controller = null; $("comparison-run").disabled = !ready; $("comparison-panel").setAttribute("aria-busy","false"); } }
  }
  async function drawMap(summary,names){
    const revision=++mapRevision, note=$('comparison-map-note'); note.textContent='Carregando malha IBGE…';
    try{
      const geo=await app.dashboard.geometry();
      if(revision!==mapRevision || !visible)return;
      if(!window.L)throw Error('Leaflet indisponível');
      map=L.map('comparison-map',{scrollWheelZoom:false});
      const ids=summary[0].cities.map(c=>c.id);
      const layer=L.geoJSON(geo,{style:f=>{const i=ids.indexOf(String(f.properties?.codarea));return {color:'#fff',weight:1,fillOpacity:.8,fillColor:i<0?'#c5dce0':colors[i]};},onEachFeature:(f,l)=>{
        const id=String(f.properties?.codarea),i=ids.indexOf(id),tooltip=document.createElement('span');
        tooltip.textContent=i<0?'Município não consultado':names[id]+' · '+summary.map(g=>labels[g.disease].label+': '+fmt(g.cities[i].observed)+' · '+g.cities[i].status).join(' | ');l.bindTooltip(tooltip);
      }}).addTo(map);map.fitBounds(layer.getBounds());
      note.textContent=ids.map((id,i)=>names[id]+' ('+(i?'roxo':'verde')+')').join(' · ')+' · Demais municípios: sem consulta. Cores de seleção, não incidência. Fonte: IBGE.';
    }catch{if(revision===mapRevision)note.textContent='Mapa indisponível. Consulte a tabela.';}
  }
  function setup() {
    $('comparison-clear').addEventListener('click',()=>{clear();message('Comparação limpa.');});
    $('comparison-search').addEventListener('input',()=>{
      const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),term=normalize($('comparison-search').value);
      for(const id of ['comparison-city-a','comparison-city-b']){
        const select=$(id),selected=select.value;
        select.replaceChildren(new Option('Selecione um município',''),...cities.filter(c=>String(c.id)===selected || normalize(c.nome).includes(term)).map(c=>new Option(c.nome,c.id)));select.value=selected;
      }
    });
    $("comparison-run").addEventListener("click",run);
    $("comparison-reload").addEventListener("click",()=>{clear();ready=false;$("comparison-run").disabled=true;loadCities();});
    for (const id of ["comparison-city-a","comparison-city-b","comparison-disease"]) $(id).addEventListener("change",()=>{clear();message("Filtros alterados. Clique em Comparar.");});
    for (const id of ["period-filter","start-date","end-date"]) $(id).addEventListener("input",()=>sync(app.dashboard.currentPage(),app.dashboard.dateRange()));
  }
  app.comparison = {setup,sync,run};
})();
