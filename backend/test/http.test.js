const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const realFetch = global.fetch;
// Respostas isoladas para verificar rotas sem depender das fontes externas.
global.fetch = async (url, options) => {
  const address = String(url);
  if (address.startsWith('https://servicodados.ibge.gov.br/api/v1/')) return Response.json([{id:2927408,nome:'Salvador'}]);
  if (address.startsWith('https://servicodados.ibge.gov.br/api/v3/')) return Response.json({type:'FeatureCollection',features:[{type:'Feature',properties:{codarea:'2927408'},geometry:null}]});
  if (address.startsWith('https://info.dengue.mat.br/')) return Response.json([{data_iniSE:'2025-01-05',casos:4}]);
  return realFetch(url, options);
};
const app = require('../server');
const server = app.listen(0, '127.0.0.1');
after(() => server.close());
async function get(path) { return realFetch(`http://127.0.0.1:${server.address().port}${path}`); }
test('HTML, CSS, JavaScript, health e config', async () => {
  for (const path of ['/', '/css/styles.css', '/js/app.js', '/js/config.js', '/js/auth.js', '/js/supabase-client.js', '/js/personal-store.js', '/js/personal.js', '/js/normalizer.js', '/js/api.js', '/js/dashboard.js']) assert.equal((await get(path)).status, 200, path);
  const health = await get('/api/health'); assert.deepEqual(await health.json(), {status:'ONLINE'});
  const config = await get('/api/config'); assert.equal(config.headers.get('cache-control'), 'no-store');
  const body = await config.json(); assert.ok('supabaseUrl' in body && 'supabaseKey' in body);
});
test('config rejeita chaves privilegiadas sem devolvê-las', async () => {
  const previous = process.env.SUPABASE_PUBLISHABLE_KEY;
  try {
    for (const key of ['sb_secret_test', `x.${Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')}.x`]) {
      process.env.SUPABASE_PUBLISHABLE_KEY = key;
      const response = await get('/api/config');
      assert.equal(response.status, 500);
      assert.ok(!(await response.text()).includes(key));
    }
  } finally {
    if (previous === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = previous;
  }
});
test('rotas epidemiológicas, IBGE e validação de filtros', async () => {
  for (const disease of ['dengue','chikungunya','zika']) {
    const response = await get(`/api/dados/${disease}?cidade=2927408&inicio=2025-01-01&fim=2025-12-31`);
    assert.equal(response.status, 200); assert.equal((await response.json()).records[0].casos, 4);
  }
  assert.equal((await get('/api/dados/invalida')).status,404);
  assert.equal((await get('/api/dados/dengue?cidade=123')).status,400);
  assert.equal((await get('/api/municipios')).status,200);
  assert.equal((await get('/api/mapa/bahia')).status,200);
});
