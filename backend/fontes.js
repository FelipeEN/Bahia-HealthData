
const BASE='https://info.dengue.mat.br/api/alertcity';
const cache=new Map(), pending=new Map();
async function getJSON(url){
 const r=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(35000)});
 if(!r.ok) throw Error('Fonte retornou HTTP '+r.status);
 return r.json();
}
async function municipios(){
 const key='municipios', old=cache.get(key);
 if(old && Date.now()-old.time<86400000)return old.value;
 const data=await getJSON('https://servicodados.ibge.gov.br/api/v1/localidades/estados/29/municipios');
 if(!Array.isArray(data)||!data.length)throw Error('Lista IBGE indisponível');
 const value=data.filter(x=>/^29\d{5}$/.test(String(x.id))).map(x=>({id:String(x.id),nome:x.nome}));
 cache.set(key,{time:Date.now(),value});return value;
}
function dataISO(value){
 if(typeof value==='number'||(typeof value==='string'&&/^\d{13}$/.test(value))){
  const d=new Date(Number(value));return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):'';
 }
 return typeof value==='string'?value.slice(0,10):'';
}
function normalizar(data,doenca,cidade,inicio,fim){
 if(!Array.isArray(data))throw Error('Resposta fora do formato documentado');
 const rows=new Map();let rejeitados=0, foraPeriodo=0; const datas=[];
 for(const x of data){
  if(!x || typeof x!=="object" || Array.isArray(x)){rejeitados++;continue;}
  const date=dataISO(x.data_iniSE??x.data_ini_SE??x.data);
  const raw=x.casos;
  const n=typeof raw==='number'?raw:typeof raw==='string'&&/^\d+$/.test(raw.trim())?Number(raw):NaN;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)||!Number.isSafeInteger(n)||n<0){rejeitados++;continue;}
  if ((x.geocode != null && String(x.geocode)!==cidade.id) || (x.codigo_ibge != null && String(x.codigo_ibge)!==cidade.id) || (x.doenca != null && x.doenca!==doenca) || (x.disease != null && x.disease!==doenca) || new Date(date).getUTCDay()!==0) {rejeitados++;continue;}
  datas.push(date); if(date<inicio||date>fim){foraPeriodo++;continue;}
  if(rows.has(date)){if(rows.get(date).casos!==n)throw Error('Registros conflitantes na mesma semana');continue;}
  rows.set(date,{uf:'BA',doenca,data:date,casos:n,municipio:cidade.nome,codigo_ibge:cidade.id});
 }
 return {records:[...rows.values()].sort((a,b)=>a.data.localeCompare(b.data)),rejeitados,foraPeriodo,recebidos:data.length,periodoDisponivel:datas.length?{inicio:datas.sort()[0],fim:datas.at(-1)}:null};
}
async function consultar(d,codigo,inicio,fim){
 const key=[d,codigo,inicio,fim].join('|'),old=cache.get(key);
 if(old&&Date.now()-old.time<300000)return old.value;
 if(pending.has(key))return pending.get(key);
 const task=(async()=>{
  const cidade=codigo==='2927408'?{id:codigo,nome:'Salvador'}:(await municipios()).find(x=>x.id===codigo);
  if(!cidade)throw Error('Município não pertence à Bahia');
  const url=new URL(BASE);
  url.search=new URLSearchParams({geocode:codigo,disease:d,format:'json',ew_start:'1',ew_end:'53',ey_start:String(Number(inicio.slice(0,4))-1),ey_end:fim.slice(0,4)});
  const data=await getJSON(url);
  const meta=normalizar(data,d,cidade,inicio,fim); const {records,rejeitados,foraPeriodo,periodoDisponivel}=meta;
  const value={...meta,status:records.length?(rejeitados?'PARCIAL':'VALIDADO'):'INDISPONÍVEL',reason:records.length?`${records.length} semanas retornadas; ${foraPeriodo} fora do período; ${rejeitados} registros rejeitados. Casos notificados, sujeitos a revisão; cobertura não presumida.`:`Nenhuma semana utilizável: ${data.length} registros recebidos, ${rejeitados} inválidos, ${foraPeriodo} fora do período. Datas recebidas: ${periodoDisponivel ? periodoDisponivel.inicio+" a "+periodoDisponivel.fim : "nenhuma"}. Amplie o filtro.`,fonte:url.toString(),consultado_em:new Date().toISOString()};
  cache.set(key,{time:Date.now(),value});return value;
 })().finally(()=>pending.delete(key));
 pending.set(key,task);return task;
}
module.exports={consultar,municipios,normalizar};
