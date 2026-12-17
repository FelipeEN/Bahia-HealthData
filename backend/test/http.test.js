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
const app = require('../../app');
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

test('comparação usa semanas coincidentes e preserva zeros reais', () => {
  const { summarize } = require('../../public/js/comparison');
  const a='2927408', b='2910800';
  const make=(city,pairs,status='VALIDADO')=>({city,disease:'dengue',audit:{http:200,status},rows:pairs.map(([day,cases])=>({cityCode:city,disease:'dengue',day,cases}))});
  const first=make(a,[['2025-01-05',0],['2025-01-12',9]]);
  const second=make(b,[['2025-01-05',4]]);
  const result=summarize([first,second],[a,b],'dengue','2025-01-01','2025-01-31');
  assert.equal(result.commonWeeks,1);
  assert.deepEqual(result.cities.map(c=>c.observed),[9,4]);
  assert.deepEqual(result.cities.map(c=>c.comparable),[0,4]);
  assert.deepEqual(summarize([first],[a,b],'dengue','2025-01-01','2025-01-31').cities.map(c=>c.comparable),[null,null]);
  assert.equal(summarize([first,make(b,[['2025-01-19',2]])],[a,b],'dengue','2025-01-01','2025-01-31').commonWeeks,0);
  const wrong=make(b,[['2025-01-05',4]]); wrong.rows[0].cityCode=a;
  assert.equal(summarize([first,wrong],[a,b],'dengue','2025-01-01','2025-01-31').cities[1].observed,null);
});
test('script de comparação é servido', async () => {
  assert.equal((await get('/js/comparison.js')).status,200);
});
