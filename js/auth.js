(() => {
  const app = window.BahiaHealthData;
  const login = document.getElementById('login-screen'), shell = document.getElementById('app-shell');
  const message = document.getElementById('auth-message'), button = document.getElementById('google-login');
  let client, started = false, currentId = null, generation = 0;
  async function changeSession(session) {
    const id = session?.user?.id || null;
    if (id === currentId && started) return;
    const revision = ++generation;
    currentId = id;
    app.personalStore.setUser(id);
    app.personal?.reset();
    shell.hidden = true;
    if (!id) { login.hidden = false; window.dispatchEvent(new Event('login-visible')); message.textContent = 'Entre para acessar o painel.'; return; }
    login.hidden = true;
    const meta = session.user.user_metadata || {};
    const avatar = document.getElementById('user-avatar');
    avatar.hidden = true; avatar.removeAttribute('src');
    if (meta.avatar_url && /^https:\/\//i.test(meta.avatar_url)) { avatar.src = meta.avatar_url; avatar.hidden = false; }
    document.getElementById('user-name').textContent = meta.full_name || meta.name || 'Minha conta';
    if (!started) { started = true; app.dashboard.setup(); }
    try {
      const profile = await app.personalStore.profile.get();
      if (revision !== generation) return;
      await app.personal.load(profile, session.user);
      if (revision !== generation) return;
    } catch (error) { if (revision !== generation) return; app.personal.showError('Não foi possível carregar seus dados: ' + error.message); }
    shell.hidden = false;
    window.dispatchEvent(new Event('dashboard-visible'));
  }
  async function start() {
    button.disabled = true;
    try {
      client = await app.supabaseClient.init();
      client.auth.onAuthStateChange((_event, session) => { setTimeout(() => changeSession(session), 0); });
      const {data, error} = await client.auth.getSession();
      if (error) throw error;
      await changeSession(data.session);
      const oauthError = new URLSearchParams(location.search).get('error_description') || new URLSearchParams(location.hash.slice(1)).get('error_description');
      if (oauthError) message.textContent = 'Não foi possível entrar: ' + oauthError;
      button.disabled = false;
    } catch (error) { login.hidden = false; message.textContent = error.message || 'Não foi possível iniciar a autenticação.'; }
  }
  button.addEventListener('click', async () => {
    button.disabled = true; message.textContent = 'Redirecionando para o Google…';
    try { const {error} = await client.auth.signInWithOAuth({provider:'google', options:{redirectTo:location.origin + '/'}}); if (error) throw error; }
    catch { message.textContent = 'Não foi possível entrar. Tente novamente.'; button.disabled = false; }
  });
  document.getElementById('logout-button').addEventListener('click', async () => {
    const {error} = await client.auth.signOut();
    if (error) { alert('Não foi possível sair. Tente novamente.'); return; }
    await changeSession(null); location.assign('/');
  });
  app.auth = {start};
})();
