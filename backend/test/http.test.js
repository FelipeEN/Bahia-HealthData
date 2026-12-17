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

const {summarize,validate,collect,timeline,difference}=require('../../public/js/comparison');
const {normalizar}=require('../fontes');
const ids=['2927408','2910800'], range={start:'2025-01-01',end:'2025-02-28'};
const make=(city,pairs,disease='dengue')=>({city,disease,audit:{http:200,status:'VALIDADO'},rows:pairs.map(([day,cases])=>({cityCode:city,disease,day,cases}))});
const sum=(rows,d='dengue')=>summarize(rows,ids,d,range.start,range.end);
test('valida municípios, doenças e calendário',()=>{
 validate(ids,['dengue'],range,ids);validate(ids,['dengue','chikungunya','zika'],range,ids);
 for(const bad of [[ids[0],ids[0]],['2999999',ids[1]],['',ids[1]]])assert.throws(()=>validate(bad,['dengue'],range,ids));
 for(const r of [{start:'2025-02-30',end:'2025-03-01'},{start:'2025-02-01',end:'2025-01-01'},{start:'',end:''},{start:'2009-01-01',end:'2025-01-01'}])assert.throws(()=>validate(ids,['dengue'],r,ids));
 assert.throws(()=>validate(ids,['invalid'],range,ids));
});
test('diferenças, ausência de dados, zeros e lacunas temporais',()=>{
 const a=make(ids[0],[['2025-01-05',0],['2025-01-19',12]]),b=make(ids[1],[['2025-01-05',4]]);
 const g=sum([a,b]);assert.deepEqual(g.cities.map(c=>c.observed),[12,4]);assert.deepEqual(g.cities.map(c=>c.comparable),[0,4]);assert.deepEqual(difference(g),{absolute:4,percent:-100,reference:ids[1]});
 assert.equal(difference(sum([a,make(ids[1],[['2025-01-05',0]])])).percent,null);
 for(const rows of [[],[a]])assert.deepEqual(sum(rows).cities.map(c=>c.comparable),[null,null]);
 assert.equal(sum([a,make(ids[1],[['2025-01-12',3]])]).commonWeeks,0);
 assert.deepEqual(timeline([g]),['2025-01-05','2025-01-12','2025-01-19']);
});
test('cada doença conserva sua cobertura',()=>{
 const rows=['dengue','chikungunya','zika'].flatMap((d,i)=>ids.map(id=>make(id,[[['2025-01-05','2025-01-12','2025-01-19'][i],i]],d)));
 for(const d of ['dengue','chikungunya','zika'])assert.equal(sum(rows,d).commonWeeks,1);
 assert.equal(sum(rows,'zika').cities[0].observed,2);
});
test('rejeita conflitos e registros incompatíveis e deduplica',()=>{
 const a=make(ids[0],[['2025-01-05',2],['2025-01-05',2]]);assert.equal(sum([a]).cities[0].observed,2);
 a.rows.push({...a.rows[0],cases:9});assert.equal(sum([a]).cities[0].observed,null);
 for(const change of [{cityCode:ids[1]},{disease:'zika'},{day:'2025-02-30'},{day:'2025-01-06'},{cases:-1}]){
 const r=make(ids[0],[['2025-01-05',2]]);Object.assign(r.rows[0],change);assert.equal(sum([r]).cities[0].observed,null);
 }
 const run=rows=>normalizar(rows,'dengue',{id:ids[0],nome:'Salvador'},range.start,range.end);
 assert.equal(run([{data:'2025-01-05',casos:0},{data:'2025-01-05',casos:0}]).records.length,1);
 assert.throws(()=>run([{data:'2025-01-05',casos:1},{data:'2025-01-05',casos:2}]));
 assert.equal(run([{data:'2025-02-30',casos:2},{data:'2025-01-05',casos:2,geocode:ids[1]},{data:'2025-01-05',casos:2,disease:'zika'}]).records.length,0);
});
test('fila limita concorrência, deduplica e preserva sucesso parcial',async()=>{
 let active=0,peak=0;const jobs=ids.flatMap(city=>['dengue','zika','chikungunya'].map(disease=>({city,disease})));
 const result=await collect([...jobs,jobs[0]],async j=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,5));active--;if(j.disease==='zika')throw Error('API offline');return {rows:[1]};},new AbortController().signal);
 assert.equal(peak,3);assert.equal(result.length,6);assert.equal(result.filter(r=>r.rows.length).length,4);
});
test('cancelamento interrompe fila e audita consultas iniciadas',async()=>{
 const c=new AbortController();let count=0,audits=0;
 await collect(Array.from({length:8},(_,i)=>({city:String(i),disease:'dengue'})),async()=>{count++;c.abort();return {rows:[]};},c.signal,()=>audits++);
 assert.equal(count,1);assert.equal(audits,1);
});
function apiContext(fetch,timeout=false){
 const app={config:{sources:[]},normalizeResponse:()=>{throw Error('must not normalize failure');}};
 const context={window:{BahiaHealthData:app},URL,URLSearchParams,AbortController,performance,fetch,setTimeout:timeout?fn=>setTimeout(fn,1):setTimeout,clearTimeout};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../../public/js/api.js'),'utf8'),context);
 return app.api;
}
test('falha HTTP, timeout e cancelamento prévio são auditados',async()=>{
 const source={id:'dengue',name:'InfoDengue'},filters={...range,city:ids[0]};
 const bad=await apiContext(async()=>new Response('{}',{status:503})).querySource(source,'http://localhost/api/dados/dengue',filters);
 assert.equal(bad.rows.length,0);assert.match(bad.audit.reason,/503/);
 const hang=(_url,{signal})=>new Promise((resolve,reject)=>{if(signal.aborted)reject(Error('aborted'));else signal.addEventListener('abort',()=>reject(Error('aborted')));});
 const timed=await apiContext(hang,true).querySource(source,'http://localhost/api/dados/dengue',filters);assert.match(timed.audit.reason,/Timeout/);
 const c=new AbortController();c.abort();const cancelled=await apiContext(hang).querySource(source,'http://localhost/api/dados/dengue',filters,c.signal);assert.match(cancelled.audit.reason,/cancelada/);assert.equal(cancelled.audit.city,ids[0]);
});

test('alterações de filtros e limpeza impedem respostas obsoletas',async()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const elements=new Map();
 const el=id=>{if(!elements.has(id))elements.set(id,{value:'',textContent:'',hidden:false,disabled:false,selectedOptions:[{textContent:id}],listeners:{},replaceChildren(){},setAttribute(){},addEventListener(type,fn){this.listeners[type]=fn;}});return elements.get(id);};
 el('city-filter').value=ids[0];el('comparison-disease').value='dengue';
 const pending=[],audits=[];
 const app={config:{diseases:{dengue:{label:'Dengue'}},sources:[{id:'dengue'}]},dashboard:{dateRange:()=>range,currentPage:()=> 'municipal',addComparisonAudit:items=>audits.push(...items)},api:{querySource:(_s,_u,_f,signal)=>new Promise(resolve=>pending.push({resolve,signal}))}};
 const context={window:{BahiaHealthData:app},document:{getElementById:el},Option:function(){},AbortController,location:{origin:'http://localhost'},fetch:async()=>({ok:true,json:async()=>ids.map(id=>({id,nome:id}))})};
 vm.runInNewContext(fs.readFileSync(require.resolve('../../public/js/comparison.js'),'utf8'),context);
 app.comparison.setup();app.comparison.sync('municipal',range);await new Promise(r=>setImmediate(r));
 el('comparison-city-a').value=ids[0];el('comparison-city-b').value=ids[1];
 const first=app.comparison.run();assert.equal(pending.length,2);
 el('comparison-disease').listeners.change();assert.ok(pending.every(p=>p.signal.aborted));
 const second=app.comparison.run();assert.equal(pending.length,4);
 pending.slice(0,2).forEach(p=>p.resolve({rows:[],audit:{source:'InfoDengue'}}));await first;
 assert.equal(el('comparison-run').disabled,true);
 el('comparison-clear').listeners.click();pending.slice(2).forEach(p=>p.resolve({rows:[],audit:{source:'InfoDengue'}}));await second;
 assert.equal(el('comparison-status').textContent,'Comparação limpa.');assert.equal(audits.length,4);
});
