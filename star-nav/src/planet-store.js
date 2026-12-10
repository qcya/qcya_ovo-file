import {CAT,gas,hash} from './engine.js';
import {canLand,arrivalPolicy} from './landing-policy.js';
const VERSION='surface-2',CATALOG='catalog-v11';
const PALETTES={
 earth:['#0b365b','#16587a','#397256','#719568','#c6b78c'],
 rock:['#404049','#696268','#9a8c81','#c6b8a0'],
 mars:['#754b3c','#9c5a3e','#bd7952','#d4a072'],
 ice:['#455d6c','#869f9f','#c4d4ce','#e3e8df'],
 ocean:['#062941','#094c6c','#18829b','#8db7bc'],
 lava:['#28282f','#454047','#9b4030','#ff9b33'],
 titan:['#493b28','#93723d','#b3904a','#d2b56d'],
 venus:['#8a6c41','#b18d55','#d5b67c','#ead3a0'],
 jupiter:['#806251','#c29c79','#ece1bc','#c5aa8c'],
 saturn:['#9f895c','#d4bf8c','#eddfb5','#cab281'],
 neptune:['#173d78','#2a68a3','#72adcc','#4784b5'],
 icegas:['#3b707e','#72a5a7','#b1d3cf','#83bcbb'],
 asteroid:['#2e3033','#5e605c','#8d8b7c','#b5b09b']
};
export function makeRecipe(b){
 let type='rock';if(gas(b))type='gas';else if(b.radius<30)type='asteroid';else if(['earth','ice','lava','titan','venus'].includes(b.style))type=b.style;
 // LHS 1140 b is deliberately labelled as a water-world hypothesis, not observation.
 if(b.id==='lhsb')type='ocean';
 const known=b.system==='sol',landing=arrivalPolicy(b);
 const rec={bodyId:b.id,bodyName:b.name,seed:hash('xinghai:'+b.id),version:VERSION,catalogRevision:CATALOG,publishedRevision:2,type,
 palette:PALETTES[b.style]||PALETTES[type]||PALETTES.rock,
 seaLevel:type==='ocean'?1:type==='earth'?.51:0,cloudCover:type==='earth'?.37:type==='ocean'?.4:type==='gas'?1:type==='titan'?.7:0,
 roughness:type==='gas'?0:type==='asteroid'?.22:type==='rock'?.35:.16,
 appearanceStatus:b.id==='saturn'?'NASA VTAD 模型随附纹理 · 展示外观，非实时云层':b.id==='jupiter'?'NASA/Cassini 全球云层影像 · 2000 年':b.id==='earth'?'地球全球纹理 · 基地周边地貌模拟':b.real?(known?'天体类别已知 · 局部地形模拟':'表面未测绘 · 程序化外观推演'):'小说虚构天体',
 arrivalMode:landing.mode,canLand:canLand(b),constraint:landing.mode==='orbit'?landing.reason+'；仅轨道观测，无地面基地':b.id==='lhsb'?'水世界只是可选科学假说，全球海洋未被直接确认':'地形细节、未来基地与航线为模拟；天体固态表面依据见目录来源',
 sources:[...(b.id==='saturn'?['https://science.nasa.gov/resource/saturn-3d-model/']:b.id==='jupiter'?['https://science.nasa.gov/photojournal/cassinis-best-maps-of-jupiter-cylindrical-map/']:known?['https://science.nasa.gov/solar-system/']:b.real?['https://exoplanetarchive.ipac.caltech.edu/']:[]),...landing.evidence],
 createdAt:null,cacheKey:`${b.id}@${VERSION}@${CATALOG}${b.id==='saturn'?'@vtad-1':''}`};
 return rec;
}
export class PlanetStore {
 constructor(){this.memory=new Map();this.pending=new Map();this.worker=null;this.jobs=new Map();this.seq=0;this.dbPromise=this.open();this.storageAvailable=true;}
 open(){return new Promise(resolve=>{try{if(!globalThis.indexedDB)return resolve(null);const req=indexedDB.open('xinghai-worlds',1);req.onupgradeneeded=()=>{const db=req.result;db.createObjectStore('planets',{keyPath:'cacheKey'});db.createObjectStore('catalog',{keyPath:'id'});};req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result)};req.onerror=()=>resolve(null);req.onblocked=()=>resolve(null);}catch{resolve(null)}})}
 async get(store,key){const db=await this.dbPromise;if(!db)return null;return new Promise(resolve=>{try{const tx=db.transaction(store,'readonly'),q=tx.objectStore(store).get(key);q.onsuccess=()=>resolve(q.result||null);q.onerror=()=>resolve(null)}catch{resolve(null)}})}
 async save(store,value){const db=await this.dbPromise;if(!db){this.storageAvailable=false;return false}return new Promise(resolve=>{try{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value);tx.oncomplete=()=>resolve(true);tx.onerror=tx.onabort=()=>{this.storageAvailable=false;resolve(false)}}catch{this.storageAvailable=false;resolve(false)}})}
 async list(store){const db=await this.dbPromise;if(!db)return[];return new Promise(resolve=>{try{const q=db.transaction(store,'readonly').objectStore(store).getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>resolve([])}catch{resolve([])}})}
 generator(){
  if(this.worker)return this.worker;
  const worker=new Worker(new URL('./planet-worker-v07.js',location.href),{type:'module'});
  worker.onmessage=({data})=>{const job=this.jobs.get(data.id);if(!job)return;if(data.progress!==undefined)job.progress(data.progress);else{clearTimeout(job.timer);this.jobs.delete(data.id);data.error?job.reject(Error(data.error)):job.resolve(data.result)}};
  worker.onerror=()=>{for(const j of this.jobs.values()){clearTimeout(j.timer);j.reject(Error('后台地形生成不可用'))}this.jobs.clear();worker.terminate();this.worker=null;};
  this.worker=worker;return worker;
 }
 generate(recipe,onProgress){return new Promise((resolve,reject)=>{try{const id=++this.seq,worker=this.generator(),timer=setTimeout(()=>{this.jobs.delete(id);reject(Error('地形细化超时'))},45000);this.jobs.set(id,{resolve,reject,progress:onProgress,timer});worker.postMessage({id,recipe,width:1024,height:512})}catch(e){reject(e)}})}
 async prepare(b,onProgress=()=>{}){
  const base=makeRecipe(b),key=base.cacheKey;
  const report=r=>onProgress(r.coarseOnly?{state:'fallback',message:'使用固定种子的基础模型'}:{state:'ready',cached:r.saved!==false,saved:r.saved!==false});
  if(this.memory.has(key)){const r=this.memory.get(key);report(r);return r}
  if(this.pending.has(key)){const r=await this.pending.get(key);report(r);return r}
  const promise=(async()=>{let cached=await this.get('planets',key);if(cached?.texture?.data&&cached?.version===VERSION){this.memory.set(key,cached);onProgress({state:'ready',cached:true});return cached}
   onProgress({state:'generating',progress:0});let record={...base,createdAt:new Date().toISOString()};
   try{const generated=await this.generate(base,p=>onProgress({state:'generating',progress:p}));Object.assign(record,generated);const saved=await this.save('planets',record);record.saved=saved;this.memory.set(key,record);onProgress({state:'ready',cached:false,saved});return record;}
   catch(e){record.saved=false;record.coarseOnly=true;this.memory.set(key,record);onProgress({state:'fallback',message:e.message});return record;}
  })();this.pending.set(key,promise);try{return await promise}finally{this.pending.delete(key)}
 }
 async addCatalog(record){return this.save('catalog',record)}
 async restoreCatalog(){for(const {system,body} of await this.list('catalog')){if(!system||!body)continue;if(!CAT.systems.some(s=>s.id===system.id))CAT.systems.push(system);if(!CAT.bodies.some(b=>b.id===body.id))CAT.bodies.push(body)}}
}
export function portableRecipe(recipe){const {texture,heightfield,...data}=recipe;return data}
