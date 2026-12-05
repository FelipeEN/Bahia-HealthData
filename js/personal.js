(() => {
  const app = window.BahiaHealthData, store = app.personalStore;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let profile, favorites = [], history = [], searches = [], epoch = 0;
  const say = text => { $('personal-message').textContent = text; };
  const city = () => ({codigo_ibge:$('city-filter').value, municipio:$('city-filter').selectedOptions[0]?.textContent || ''});
  const disease = () => ['dengue','chikungunya','zika'].includes(app.dashboard.currentPage()) ? app.dashboard.currentPage() : 'todas';
  const filters = () => ({periodo:$('period-filter').value, inicio:$('start-date').value, fim:$('end-date').value});
  function render() {
    const button = $('favorite-toggle');
    button.textContent = favorites.some(x => x.codigo_ibge === city().codigo_ibge) ? '★ Remover favorito' : '☆ Favoritar';
    $('personal-content').innerHTML = `<div class="personal-grid">
      <div><h3>Municípios favoritos</h3>${favorites.length ? favorites.map(x => `<p><button data-action="favorite" data-id="${esc(x.codigo_ibge)}">${esc(x.municipio)}</button></p>`).join('') : '<p>Adicione um município usando a estrela acima.</p>'}</div>
      <div><h3>Pesquisas salvas</h3>${searches.length ? searches.map(x => `<p>${esc(x.nome)} <button data-action="search" data-id="${x.id}">Consultar</button> <button data-action="rename" data-id="${x.id}">Renomear</button> <button data-action="delete-search" data-id="${x.id}">Excluir</button></p>`).join('') : '<p>Salve os filtros para consultá-los novamente.</p>'}</div>
      <div><h3>Últimas consultas</h3>${history.length ? history.slice(0,30).map(x => `<p>${esc(x.municipio)} · ${esc(x.doenca)} · ${esc(new Date(x.consultado_em).toLocaleDateString('pt-BR'))} <button data-action="history" data-id="${x.id}">Reexecutar</button> <button data-action="delete-history" data-id="${x.id}">Excluir</button></p>`).join('') + '<button data-action="clear-history">Limpar histórico</button>' : '<p>Suas consultas aparecerão aqui ao usar “Consultar fontes”.</p>'}</div>
      <div><h3>Preferências</h3><label>Doença <select id="pref-disease"><option value="todas">Todas</option><option value="dengue">Dengue</option><option value="chikungunya">Chikungunya</option><option value="zika">Zika</option></select></label><p>O município e o período atuais serão salvos como padrão.</p><button data-action="preferences">Salvar preferências</button></div></div>`;
    $('pref-disease').value = profile?.doenca_preferida || 'dengue';
  }
  async function refresh() {
    const revision = epoch;
    const values = await Promise.all([store.favorites.list(),store.history.list(),store.searches.list()]);
    if (revision !== epoch) return;
    [favorites,history,searches] = values; render();
  }
  async function run(action) { try { await action(); say(''); } catch (e) { say('Não foi possível concluir a operação: ' + (e.message || 'tente novamente.')); } }
  $('favorite-toggle').addEventListener('click', () => run(async () => {
    const selected = city();
    if (favorites.some(x => x.codigo_ibge === selected.codigo_ibge)) await store.favorites.remove(selected.codigo_ibge);
    else await store.favorites.add(selected);
    await refresh();
  }));
  $('city-filter').addEventListener('change', () => render());
  $('save-search').addEventListener('click', () => run(async () => {
    const nome = prompt('Nome da pesquisa:'); if (!nome?.trim()) return;
    const f = filters(); if (f.periodo === 'custom' && (!f.inicio || !f.fim || f.inicio > f.fim)) throw Error('Escolha um período válido.');
    await store.searches.create({nome:nome.trim(), ...city(), doenca:disease(), filtros:f}); await refresh();
  }));
  $('personal-content').addEventListener('click', e => run(async () => {
    const button = e.target.closest('button[data-action]'); if (!button) return;
    const id = button.dataset.id, action = button.dataset.action;
    if (action === 'favorite') { await app.dashboard.applyFilters({codigo_ibge:id}); render(); }
    if (action === 'search') { const x=searches.find(v=>String(v.id)===id); if(x) await app.dashboard.applyFilters({...x.filtros,codigo_ibge:x.codigo_ibge,doenca:x.doenca}); }
    if (action === 'history') { const x=history.find(v=>String(v.id)===id); if(x) await app.dashboard.applyFilters({codigo_ibge:x.codigo_ibge,doenca:x.doenca,periodo:'custom',inicio:x.data_inicio,fim:x.data_fim}); }
    if (action === 'rename') { const x=searches.find(v=>String(v.id)===id), name=prompt('Nome da pesquisa:',x.nome); if(name?.trim()) await store.searches.update(id,{nome:name.trim()}); }
    if (action === 'delete-search' && confirm('Excluir esta pesquisa?')) await store.searches.remove(id);
    if (action === 'delete-history' && confirm('Excluir esta consulta?')) await store.history.remove(id);
    if (action === 'clear-history' && confirm('Excluir todo o seu histórico?')) await store.history.clear();
    if (action === 'preferences') { profile = await store.profile.update({municipio_preferido:city().codigo_ibge, doenca_preferida:$('pref-disease').value, periodo_preferido:$('period-filter').value, ultimos_filtros:filters()}); }
    if (['rename','delete-search','delete-history','clear-history'].includes(action)) await refresh();
  }));
  app.personal = {
    reset() { epoch++; profile=null; favorites=[]; history=[]; searches=[]; $('personal-content').replaceChildren(); say(''); },
    showError: say,
    async load(p, user) {
      profile=p;
      $('personal-greeting').textContent = 'Olá, ' + ((p?.nome || user.user_metadata?.full_name || 'bem-vindo').split(' ')[0]) + '!';
      if (!p) { say('Seu perfil não foi encontrado. Execute a migração ou contate o administrador.'); return; }
      await refresh();
      if (p.periodo_preferido && [...$('period-filter').options].some(o=>o.value===p.periodo_preferido)) $('period-filter').value=p.periodo_preferido;
      if (p.municipio_preferido) { try { await app.dashboard.applyFilters({codigo_ibge:p.municipio_preferido,doenca:p.doenca_preferida,periodo:p.periodo_preferido || '12',...(p.ultimos_filtros || {})}); } catch { say('Não foi possível restaurar o município preferido.'); } }
    },
    recordQuery(range, page) {
      const d = ['dengue','chikungunya','zika'].includes(page) ? page : 'todas';
      store.history.add({...city(),doenca:d,data_inicio:range.start,data_fim:range.end}).then(refresh).catch(e=>say('A consulta não foi salva no histórico: '+e.message));
    }
  };
})();
