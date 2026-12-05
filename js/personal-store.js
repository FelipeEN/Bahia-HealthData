(() => {
  const app = window.BahiaHealthData;
  let userId = null;
  const client = () => app.supabaseClient.get();
  const owner = () => { if (!userId) throw new Error('Sessão expirada. Entre novamente.'); return userId; };
  async function result(query) { const { data, error } = await query; if (error) throw error; return data; }
  app.personalStore = {
    setUser(id) { userId = id || null; },
    profile: {
      get() { return result(client().from('perfis').select('*').eq('id', owner()).maybeSingle()); },
      update(values) { return result(client().from('perfis').update({ ...values, atualizado_em: new Date().toISOString() }).eq('id', owner()).select().single()); }
    },
    favorites: {
      list() { return result(client().from('favoritos').select('*').eq('usuario_id', owner()).order('municipio')); },
      add(city) { return result(client().from('favoritos').insert({ usuario_id: owner(), ...city }).select().single()); },
      remove(code) { return result(client().from('favoritos').delete().eq('usuario_id', owner()).eq('codigo_ibge', code)); }
    },
    history: {
      list() { return result(client().from('consultas').select('*').eq('usuario_id', owner()).order('consultado_em', {ascending:false}).limit(200)); },
      add(query) { return result(client().from('consultas').insert({ usuario_id: owner(), ...query })); },
      remove(id) { return result(client().from('consultas').delete().eq('usuario_id', owner()).eq('id', id)); },
      clear() { return result(client().from('consultas').delete().eq('usuario_id', owner())); }
    },
    searches: {
      list() { return result(client().from('pesquisas_salvas').select('*').eq('usuario_id', owner()).order('atualizado_em', {ascending:false})); },
      create(query) { return result(client().from('pesquisas_salvas').insert({usuario_id:owner(), ...query})); },
      update(id, values) { return result(client().from('pesquisas_salvas').update({...values, atualizado_em:new Date().toISOString()}).eq('usuario_id',owner()).eq('id',id)); },
      remove(id) { return result(client().from('pesquisas_salvas').delete().eq('usuario_id',owner()).eq('id',id)); }
    }
  };
})();
