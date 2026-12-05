require('dotenv').config();
const express = require('express');
const path = require('node:path');
const { consultar, municipios } = require('./fontes');
const app = express();
app.disable('x-powered-by');
app.get('/api/health', (_,res)=>res.json({status:'ONLINE'}));
app.get('/api/config', (_,res)=>{
 res.set('Cache-Control','no-store');
 const key=process.env.SUPABASE_PUBLISHABLE_KEY || '';
 let role;
 try { role=JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')).role; } catch {}
 if (key.startsWith('sb_secret_') || role === 'service_role') return res.status(500).json({error:'Chave pública do Supabase configurada incorretamente.'});
 res.json({supabaseUrl:process.env.SUPABASE_URL || '', supabaseKey:key});
});
app.get('/api/dados/:doenca', async(req,res)=>{
 const d=req.params.doenca;
 if(!['dengue','chikungunya','zika'].includes(d)) return res.status(404).json({error:'Doença inválida'});
 const cidade=String(req.query.cidade||'2927408'),fim=String(req.query.fim||new Date().toISOString().slice(0,10)),inicio=String(req.query.inicio||`${Number(fim.slice(0,4))-1}${fim.slice(4)}`);
 if(!/^29\d{5}$/.test(cidade)||![inicio,fim].every(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x)||inicio>fim||inicio<"2010-01-01"||fim>new Date().toISOString().slice(0,10))return res.status(400).json({error:'Filtros inválidos'});
 try { res.json(await consultar(d,cidade,inicio,fim)); } catch(e) { res.status(503).json({status:'INDISPONÍVEL',reason:e.message,records:[]}); }
});
app.get('/api/municipios',async(_,res)=>{try{res.json(await municipios())}catch(e){res.status(503).json({error:e.message})}});
let malha;
app.get('/api/mapa/bahia',async(_,res)=>{try{if(!malha){const r=await fetch('https://servicodados.ibge.gov.br/api/v3/malhas/estados/29?intrarregiao=municipio&formato=application/vnd.geo+json&qualidade=minima',{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('IBGE HTTP '+r.status);const data=await r.json();if(data.type!=='FeatureCollection'||!data.features?.length)throw Error('Malha inválida');malha=data;}res.json(malha);}catch(e){res.status(503).json({error:e.message});}});
const root=path.resolve(__dirname,'..','public');
app.get('/',(_,res)=>res.sendFile(path.join(root,'index.html')));
app.use('/js',express.static(path.join(root,'js')));
app.use('/css',express.static(path.join(root,'css')));
if (require.main === module) app.listen(process.env.PORT||3333,()=>console.log('Servidor iniciado na porta '+(process.env.PORT||3333)));
module.exports = app;
