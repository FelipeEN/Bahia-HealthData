(() => {
  let client;
  window.BahiaHealthData.supabaseClient = {
    async init() {
      if (client) return client;
      const response = await fetch('/api/config', { cache: 'no-store' });
      if (!response.ok) throw new Error('Não foi possível obter a configuração.');
      const config = await response.json();
      if (!config.supabaseUrl || !config.supabaseKey || !window.supabase) throw new Error('Autenticação indisponível. Configure o Supabase no servidor.');
      client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);
      return client;
    },
    get() { if (!client) throw new Error('Cliente não inicializado.'); return client; }
  };
})();
