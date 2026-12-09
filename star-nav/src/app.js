import {CAT,build,state,body,sys,gas,port,AU,LY,C,YR,DAY,clamp} from './engine.js';
import {PlanetRenderer} from './renderer.js';
import {UniverseMap} from './universe-map.js';
import {NavigatorVoice} from './speech.js';
import {PlanetStore,makeRecipe,portableRecipe} from './planet-store.js';
import {searchArchive,addArchiveResults} from './catalog-search.js';
const $=id=>document.getElementById(id),el=(tag,cls,text)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(text!==undefined)a.textContent=text;return a};
let renderer;
try{renderer=new PlanetRenderer($('universe'))}catch(e){$('fatalMessage').textContent='图形画布无法启动：'+e.message;$('fatalError').classList.remove('hidden');$('loading').classList.add('loaded');$('retryButton').onclick=()=>location.reload();throw e}
const worlds=new PlanetStore();
let mission=null,flightTime=0,playing=false,phase='ready',overview=false,lastFrame=0,lastHud=0,runToken=0,planToken=0,said=new Set(),recording=false,selected='proxb',category='recommended',recipe=null,worldState='idle',originReady=Promise.resolve(),cameraResult=null,toastTimer=0,frameCount=0,archiveSeq=0,broken=false,routeBlocked=false,mapVisible=false;
let frameCpuMs=0,frameIntervalMs=0;
const voice=new NavigatorVoice({onCaption:text=>$('caption').textContent=text,onSpeechState:event=>{$('caption').dataset.state=event.state;$('voiceButton').dataset.state=event.state;},onAvailability:v=>{$('voiceInfo').textContent=v.available?`当前声线：${v.voiceName}`:'当前设备未提供可用普通话声线 · 字幕可用'},onBusy:busy=>$('voiceButton').classList.toggle('speaking',busy)});
const universeMap=new UniverseMap($('universeMapHost'),{onNavigate:async(from,to)=>{await plan(from,to)},onClose:()=>{mapVisible=false;$('app').classList.remove('map-open');$('app').dataset.view='flight';lastFrame=0;}});
function openUniverseMap(){pause();for(const d of document.querySelectorAll('dialog[open]'))d.close();mapVisible=true;$('app').classList.add('map-open');$('app').dataset.view='map';universeMap.open({originId:mission.a.id,destinationId:mission.b.id,mission});}
function distance(km,full=false){if(km>=.01*LY)return `${(km/LY).toFixed(km<LY?3:2)} 光年`;if(km>=.1*AU)return `${(km/AU).toFixed(2)} AU`;if(km>=10000)return `${(km/10000).toFixed(km>1e7?0:1)} 万公里`;if(km>=1)return `${Math.round(km).toLocaleString('zh-CN')} ${full?'公里':'km'}`;return `${Math.max(0,Math.round(km*1000))} m`}
function duration(s){if(s>=YR){const y=Math.floor(s/YR),m=Math.round((s/YR-y)*12);return `${y+Math.floor(m/12)}年${m%12?m%12+'个月':''}`}if(s>=DAY)return `${Math.floor(s/DAY)}天${Math.floor(s%DAY/3600)?Math.floor(s%DAY/3600)+'小时':''}`;if(s>=3600)return `${Math.floor(s/3600)}小时${Math.floor(s%3600/60)}分`;return `${Math.max(1,Math.ceil(s/60))}分钟`}
function date(s){const d=new Date(Date.UTC(2684,0,1,8)+s*1000);return `${d.getUTCFullYear()}年${d.getUTCMonth()+1}月${d.getUTCDate()}日`}
function timer(t){const seconds=Math.floor(t+1e-7);return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`}
function showToast(t){if(recording)return;$('toast').textContent=t;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3400)}
function pause(){playing=false;runToken++;voice.cancel();if(phase==='intro')phase='ready';$('playLabel').textContent=routeBlocked?'重新选择航线':phase==='ready'?'开始导航':phase==='arrived'?'再次航行':'继续航行';$('playButton').classList.add('paused');$('playButton').querySelector('.play-symbol').textContent='▶'}
function openSheet(id){pause();for(const d of document.querySelectorAll('dialog[open]'))d.close();$(id).showModal();}
function setPlaying(){playing=true;lastFrame=0;$('playLabel').textContent='暂停航行';$('playButton').classList.remove('paused');$('playButton').querySelector('.play-symbol').textContent='Ⅱ'}
function prepareDestination(m,token){
 const target=m.b;worldState='generating';$('cacheNote').textContent='航行途中自动准备目的地';
 worlds.prepare(target,p=>{if(token!==planToken)return;worldState=p.state;$('cacheNote').textContent=p.state==='ready'?(p.cached?'目的地已从本机缓存载入':p.saved?'目的地已生成并缓存到本机':'目的地已生成 · 本次可用'):p.state==='fallback'?'目的地使用即时程序模型':`正在准备目的地 ${Math.round((p.progress||0)*100)}%`;if($('planetDialog').open)showPlanetInfo(false)}).then(r=>{if(token!==planToken)return;recipe=r;renderer.setRecipe(target.id,r);if($('planetDialog').open)showPlanetInfo(false)});
}
async function plan(from,to){
 const a=body(from),b=body(to);if(!a||!b)throw Error('请选择星表中存在的两个天体');
 const next=build(a,b,true);routeBlocked=false;pause();mission=next;selected=to;flightTime=0;phase='ready';overview=false;said.clear();const token=++planToken;recipe=makeRecipe(b);worldState='idle';renderer.setRecipe(a.id,makeRecipe(a));renderer.setRecipe(b.id,recipe);renderer.setMission(mission);universeMap.setMission(mission);
 $('timeline').max=mission.preview;$('timeline').value=0;$('caption').textContent='航线已就绪，点击开始导航';$('caption').dataset.state='ready';$('playLabel').textContent='开始导航';$('playButton').classList.remove('paused');$('overviewButton').querySelector('span').textContent='全览';$('originSelect').value=a.id;
 const strip=$('routeStripSegments');strip.replaceChildren();for(const s of mission.stages){const i=el('i');i.style.height=`${s.preview/mission.preview*100}%`;i.style.background=s.kind==='warp'?'#36c796':s.kind==='jump'?'#ae9bed':'#80a6cd';strip.append(i)}
 const chapters=$('chapterButtons');chapters.replaceChildren();const examples=[['起飞',0],['入轨',mission.stages.find(s=>s.kind==='near'&&!s.arr&&s.phaseIndex===1)?.v0],['离轨',mission.stages.find(s=>s.kind==='near'&&!s.arr&&s.phaseIndex===2)?.v0],['远航',mission.stages.find(s=>s.kind==='warp'||s.kind==='system')?.v0],['到港',mission.stages.find(s=>s.kind==='near'&&s.arr)?.v0],['着陆',mission.stages.at(-1).v0]];
 for(const [name,t] of examples){if(t===undefined)continue;const b=el('button','',name);b.onclick=()=>{seek(t);$('moreDialog').close()};chapters.append(b)}
 originReady=worlds.prepare(a).then(r=>{if(token===planToken)renderer.setRecipe(a.id,r)});prepareDestination(mission,token);updateHUD(state(mission,0));
}
async function start(){
 if(!mission)return;if(routeBlocked){openRoutePicker();return}if(playing){pause();return}if(phase==='arrived'){flightTime=0;phase='ready';said.clear();renderer.setMission(mission)}
 if(phase==='ready'){
  const token=++runToken;phase='intro';setPlaying();$('playLabel').textContent='准备出发';$('caption').textContent='';
  const [result]=await Promise.all([voice.speak(voice.intro(mission),{interrupt:true}),Promise.race([originReady,new Promise(r=>setTimeout(r,1500))])]);
  if(token!==runToken||!playing)return;
  if(!result.spoken)await new Promise(r=>setTimeout(r,1600));
  if(token!==runToken||!playing)return;
  phase='flight';setPlaying();announce(state(mission,flightTime));
 }else{phase='flight';setPlaying();$('caption').textContent='';voice.speak(voice.stage(state(mission,flightTime)),{interrupt:true})}
}
function announce(n){if(said.has(n.j))return;said.add(n.j);$('caption').textContent='';voice.speak(voice.stage(n),{interrupt:true});}
function seek(t){pause();flightTime=clamp(t,0,mission.preview);phase=flightTime<=0?'ready':flightTime>=mission.preview?'arrived':'flight';said=new Set(mission.stages.map((s,i)=>s.v0<=flightTime?i:null).filter(x=>x!==null));$('caption').textContent=phase==='ready'?'航线已就绪，点击开始导航':phase==='arrived'?voice.arrival(mission):voice.stage(state(mission,flightTime));$('playLabel').textContent=routeBlocked?'重新选择航线':phase==='ready'?'开始导航':phase==='arrived'?'再次航行':'继续航行';updateHUD(state(mission,flightTime));}
function updateHUD(n){
 const ground=phase==='ready'||phase==='intro',done=phase==='arrived',s=n.s;
 $('instructionEyebrow').textContent=ground?(phase==='intro'?'出港检查 · 全员就位':'航线已规划'):done?'航程结束':s.kind==='warp'?'曲率航道已接入':s.kind==='jump'?'虫洞接驳':'保持规划航迹';
 $('instructionTitle').textContent=ground?'准备出发':done?'已抵达目的地':s.kind==='near'?s.title:s.kind==='system'?s.title:s.kind==='jump'?'虫洞通行':`前方 ${distance(n.next)}`;
 $('instructionSubtitle').textContent=ground?`${mission.a.name}${port(mission.a)} · 苏星海船长`:done?`${mission.b.name}${port(mission.b)} · 欢迎抵达`:s.kind==='warp'?`前往 ${s.target}`:s.kind==='jump'?'正在切换出口参考系':s.kind==='near'?`${s.body.name} · ${s.arr?'进港航道':'离港航道'}`:`${s.system.name} · 曲率保持锁止`;
 let speed=ground||done?0:n.v,unit=speed>=.01*C?'c':speed>=1?'km/s':'m/s';$('speed').textContent=unit==='c'?(speed/C).toFixed(2):unit==='km/s'?speed.toFixed(speed>100?0:1):(speed*1000).toFixed(speed<.001?0:1);$('speedUnit').textContent=unit;$('speed').style.fontSize=$('speed').textContent.length>5?'19px':'25px';
 $('enginePill').textContent=ground||done?'停泊':s.mode;$('enginePill').style.color=s.kind==='warp'&&!ground?'#76e5ba':'#d6e1ed';
 $('sceneName').textContent=ground?`${mission.a.name} · ${gas(mission.a)?'浮空港':'地表港'}`:done?`${mission.b.name} · 抵达`:s.kind==='near'?`${s.body.name} · ${s.arr?'进港空间':'近地空间'}`:s.kind==='system'?s.system.name:s.kind==='warp'?'星际高速航道':'虫洞连接';
 $('altitude').textContent=ground?'地表待命':done?'停泊完成':n.heightKm!==null?`${gas(s.body)?'参考层上方':'高度'} ${distance(n.heightKm)}`:s.kind==='warp'?`${distance(n.remain)} 后抵达目的地`:'沿分配航道航行';
 $('heading').textContent=ground||done?'方位 — 停泊':`方位 ${(n.az??0).toFixed(12)}°`;$('elevation').textContent=ground||done?'仰角 — 停泊':`仰角 ${(n.el??0)>=0?'+':''}${(n.el??0).toFixed(12)}°`;
 $('placeTag').textContent=ground?mission.a.name+port(mission.a):done?mission.b.name+port(mission.b):s.kind==='near'?s.body.name+(s.arr?'进港航道':'离港航道'):s.kind==='system'?s.system.name:s.kind==='jump'?'虫洞接驳通道':'曲率高速航道';
 $('remaining').textContent=done?'已抵达 · '+mission.b.name:`${duration(Math.max(0,mission.duration-(ground?0:n.elapsed)))}  ·  ${distance(ground?mission.distance:n.remain)}`;
 $('eta').textContent=done?'星海号已完成本次航行':`${date(mission.duration)} 预计到达${ground?' · 约 3 分钟演示':''}`;
 $('routePosition').style.bottom=`${clamp(flightTime/mission.preview*100,0,99)}%`;$('timeline').value=flightTime;$('timelineTime').textContent=`${timer(flightTime)} / ${timer(mission.preview)}`;
 $('app').dataset.phase=phase;$('app').dataset.stage=String(n.j);$('app').dataset.time=flightTime.toFixed(3);
 if(cameraResult){const diagnostics=renderer.diagnostics();$('app').dataset.renderer=diagnostics.renderer;$('app').dataset.renderProfile=JSON.stringify(diagnostics.performance||{});$('app').dataset.frameCpuMs=frameCpuMs.toFixed(2);$('app').dataset.frameIntervalMs=frameIntervalMs.toFixed(2);$('app').dataset.headingDot=String(cameraResult.headingDot);$('app').dataset.screenHeadingDot=String(cameraResult.screenHeadingDot);$('app').dataset.noseScreenDy=String((cameraResult.noseScreen?.y??0)-(cameraResult.shipScreen?.y??0));$('app').dataset.nozzleTilt=String(cameraResult.nozzleTiltDegrees??'');$('app').dataset.heightKm=String(n.heightKm??'');$('app').dataset.frames=String(frameCount);}
}
function renderLabels(result){
 const host=$('mapLabels');if(!result?.labels){host.replaceChildren();return}
 let svg=host.querySelector('svg');if(!svg){svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','map-label-lines');svg.setAttribute('aria-hidden','true');host.append(svg)}
 const labels=result.labels.slice(0,12);while(host.children.length-1>labels.length)host.lastChild.remove();while(svg.children.length>labels.length)svg.lastChild.remove();
 labels.forEach((q,i)=>{let a=host.children[i+1];if(!a){a=el('span','map-label');host.append(a)}a.textContent=q.text||q.name||'';a.style.left=`${q.x}px`;a.style.top=`${q.y}px`;a.style.display=q.visible===false?'none':'';
  let line=svg.children[i];if(!line){line=document.createElementNS('http://www.w3.org/2000/svg','line');svg.append(line)}const valid=Number.isFinite(q.anchorX)&&Number.isFinite(q.anchorY)&&q.visible!==false;
  line.style.display=valid?'':'none';if(valid){line.setAttribute('x1',q.anchorX);line.setAttribute('y1',q.anchorY);line.setAttribute('x2',q.x);line.setAttribute('y2',q.y)}
 });
}
function tick(now){
 if(broken)return;requestAnimationFrame(tick);if(!mission)return;if(mapVisible){lastFrame=now;return;}const cpuStart=performance.now(),dt=lastFrame?Math.min(1,(now-lastFrame)/1000):0;if(dt>0)frameIntervalMs=frameIntervalMs?frameIntervalMs*.85+dt*150:dt*1000;lastFrame=now;
 if(playing&&phase==='flight'){flightTime=Math.min(mission.preview,flightTime+dt);const n=state(mission,flightTime);if(n.atEnd){playing=false;phase='arrived';$('playLabel').textContent='再次航行';$('playButton').querySelector('.play-symbol').textContent='▶';$('caption').textContent='';voice.speak(voice.arrival(mission),{interrupt:true})}else announce(n)}
 const n=state(mission,flightTime);try{cameraResult=renderer.render(n,{time:flightTime,wallTime:now/1000,overview,preflight:phase==='ready'||phase==='intro',arrived:phase==='arrived',playing});}catch(e){fatal(e);return}
 frameCpuMs=performance.now()-cpuStart;if(now-lastHud>100||frameCount<3){updateHUD(n);renderLabels(cameraResult);lastHud=now}frameCount++;
}
function resize(){const r=$('app').getBoundingClientRect();renderer.resize(r.width,r.height);universeMap.resize()}
function populateOrigins(){const val=$('originSelect').value||'earth';$('originSelect').replaceChildren();for(const s of CAT.systems){const group=el('optgroup');group.label=s.name;for(const b of CAT.bodies.filter(b=>b.system===s.id)){const o=el('option','',b.name);o.value=b.id;group.append(o)}$('originSelect').append(group)}$('originSelect').value=val}
function openRoutePicker(){
 if(!mission)return;
 populateOrigins();
 if(!routeBlocked){$('originSelect').value=mission.a.id;selected=mission.b.id;$('destinationSearch').value='';}
 $('routeError').textContent='';results();openSheet('routeDialog');
}
function bodyType(b){if(!b.real)return'小说虚构';if(b.radius<30)return'小天体';if(gas(b))return b.estimatedType?'气体包层推断':'气态 / 冰巨行星';if(b.parent)return'天然卫星';if(b.system!=='sol')return'系外行星 · 表面未知';return b.style==='ice'?'冰质天体':'岩石天体'}
function results(){
 const q=$('destinationSearch').value.trim().toLowerCase(),preferred=['earth','moon','mars','jupiter','europa','titan','proxb','trape','lhsb','55e','bennu','blue'];let list=CAT.bodies.filter(b=>b.id!==$('originSelect').value);
 if(q)list=list.filter(b=>`${b.id} ${b.name} ${sys(b.system).name}`.toLowerCase().includes(q));else if(category==='recommended')list=preferred.map(body).filter(b=>b&&b.id!==$('originSelect').value);else if(category==='sol')list=list.filter(b=>b.system==='sol');else if(category==='extrasolar')list=list.filter(b=>b.system!=='sol'&&b.real);
 const host=$('destinationResults');host.replaceChildren();for(const b of list){const button=el('button','destination-card'+(selected===b.id?' selected':''));const orb=el('span','mini-planet'),r=makeRecipe(b);orb.style.background=`radial-gradient(at 30% 22%,${r.palette.at(-1)},${r.palette[1]},${r.palette[0]})`;button.append(orb);const copy=el('span');copy.append(el('b','',b.name),el('small','',`${sys(b.system).name} · ${bodyType(b)}`));button.append(copy);if(selected===b.id)button.append(el('i','check','✓'));button.onclick=()=>{archiveSeq++;selected=b.id;results()};host.append(button)}
 if(!list.length)host.append(el('p','small-note','本地星表中没有匹配结果。可用天文学名称查询 NASA 星表。'));
 const chosen=body(selected);$('selectedDestination').replaceChildren();if(chosen){$('selectedDestination').append('目的地：',el('strong','',chosen.name));if(chosen.system!=='sol')$('selectedDestination').append(` · 距太阳约 ${sys(chosen.system).ly?.toFixed(2)||'未知'} 光年`)}
 const same=chosen?.id===$('originSelect').value;
 if(same&&!routeBlocked){routeBlocked=true;pause();}
 $('routeError').textContent=same?'出发地和目的地不能相同，请重新选择。':'';
 const keep=$('keepRoute');keep.classList.toggle('hidden',!routeBlocked);
 if(routeBlocked)keep.textContent=`保留原航线：${mission.a.name} → ${mission.b.name}`;
 $('archiveSearch').classList.toggle('hidden',!q||q.length<2);$('confirmRoute').disabled=!chosen||same;
}
function showPlanetInfo(open=true){
 if(!mission)return;const b=mission.b,r=recipe||makeRecipe(b),s=sys(b.system);$('planetTitle').textContent=b.name;
 const entries=[['天体类别',bodyType(b)],['所属系统',s.name],['近似半径',`${b.radius.toLocaleString('zh-CN')} km`],['系统位置',s.id==='sol'?'太阳系内':`赤经 ${s.ra??'—'}° · 赤纬 ${s.dec??'—'}° · ${s.ly?.toFixed(2)||'—'} 光年`],['表面依据',r.appearanceStatus],['约束与假设',r.constraint],['模型版本',`${r.version} · 种子 ${r.seed}`]];
 if(b.estimates?.length)entries.push(['缺失资料',`${b.estimates.join('、')} 使用演示估计值`]);const facts=$('planetFacts');facts.replaceChildren();for(const [k,v] of entries)facts.append(el('dt','',k),el('dd','',v));
 const card=$('planetGeneration');card.replaceChildren();const loaded=worldState==='ready';card.append(el('strong','',loaded?'目的地已准备好':worldState==='fallback'?'即时模型已就绪':'正在准备目的地'));card.append(loaded?(r.saved===false?'已在本次航行中生成，设备未允许持久缓存。':'已生成固定配方与表面材质，下次可从本机缓存复用。'):worldState==='fallback'?'细化生成不可用，当前使用固定种子的基础模型。':'纹理在后台生成，出发与航行动画继续运行。');if(open)openSheet('planetDialog');
}
function fatal(e){broken=true;playing=false;voice.cancel();$('fatalMessage').textContent=`${e.message||e}。请使用支持 WebGL 2 的现代浏览器，或开启设备的硬件加速。`;$('fatalError').classList.remove('hidden');$('loading').classList.add('loaded');console.error(e)}
$('playButton').onclick=()=>start().catch(e=>{pause();showToast(e.message)});$('routeButton').onclick=openRoutePicker;
$('universeMapButton').onclick=openUniverseMap;$('moreButton').onclick=()=>openSheet('moreDialog');$('exitButton').onclick=()=>{pause();seek(0);showToast('已返回出发港')};$('overviewButton').onclick=()=>{overview=!overview;$('overviewButton').querySelector('span').textContent=overview?'跟随':'全览';$('overviewButton').setAttribute('aria-label',overview?'返回跟随视角':'全览航线');$('moreDialog').close()};
$('voiceButton').onclick=()=>{voice.setEnabled(!voice.enabled);$('voiceButton').classList.toggle('muted',!voice.enabled);$('voiceButton').setAttribute('aria-label',voice.enabled?'关闭语音播报':'开启语音播报');showToast(voice.enabled?(voice.available?'语音播报已开启':'当前设备没有普通话声线，继续显示字幕'):'语音已关闭，字幕保留')};
$('recordButton').onclick=()=>{recording=!recording;$('app').classList.toggle('recording',recording);$('recordState').textContent=recording?'已开启':'关闭';if(recording)$('moreDialog').close()};$('fullscreenButton').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($('app').requestFullscreen)await $('app').requestFullscreen();else showToast('当前浏览器不支持网页全屏，可使用浏览器全屏模式');$('moreDialog').close();resize()}catch{showToast('浏览器未允许全屏，竖屏视图仍可录制')}};
$('restartButton').onclick=()=>{seek(0);$('moreDialog').close()};$('timeline').oninput=()=>seek(+$('timeline').value);$('planetInfoButton').onclick=()=>showPlanetInfo();$('feedbackButton').onclick=()=>openSheet('feedbackDialog');
$('feedbackForm').onsubmit=e=>{e.preventDefault();let link;try{link=new URL($('feedbackSource').value)}catch{return}if(!['https:','http:'].includes(link.protocol)){showToast('请填写可访问的资料网页链接');return}const r=recipe||makeRecipe(mission.b),bodyText=`天体：${mission.b.name} (${mission.b.id})\n模型版本：${r.version} / ${r.publishedRevision}\n生成种子：${r.seed}\n修正项目：${$('feedbackField').value}\n\n建议：\n${$('feedbackText').value.trim()}\n\n依据：\n${link.href}\n\n当前模型说明：${r.appearanceStatus}\n${r.constraint}\n\n此建议需要维护者核对来源并审核；不自动改变当前航程。`;const url=new URL('https://github.com/qcya/qcya_ovo-file/issues/new');url.searchParams.set('title',`[星际地图修正] ${mission.b.name} · ${$('feedbackField').value}`);url.searchParams.set('body',bodyText);window.open(url.href,'_blank','noopener,noreferrer')};
$('exportRecipe').onclick=()=>{const r=recipe||makeRecipe(mission.b),blob=new Blob([JSON.stringify(portableRecipe(r),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=`xinghai-${mission.b.id.replace(/[^a-zA-Z0-9_-]/g,'_')}-recipe.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('destinationSearch').oninput=()=>{archiveSeq++;selected='';$('archiveMessage').textContent='';results()};$('originSelect').onchange=results;for(const b of document.querySelectorAll('[data-category]'))b.onclick=()=>{category=b.dataset.category;for(const q of document.querySelectorAll('[data-category]'))q.classList.toggle('selected',q===b);results()};
$('confirmRoute').onclick=async()=>{try{await plan($('originSelect').value,selected);$('routeDialog').close()}catch(e){routeBlocked=true;pause();results();$('routeError').textContent=e.message}};
$('keepRoute').onclick=()=>{routeBlocked=false;pause();$('routeDialog').close()};
$('archiveSearch').onclick=async()=>{const q=$('destinationSearch').value.trim(),request=++archiveSeq;$('archiveSearch').disabled=true;$('archiveMessage').textContent='正在查询 NASA 系外行星档案…';try{const found=await searchArchive(q),r=await addArchiveResults(found,worlds);if(request!==archiveSeq||$('destinationSearch').value.trim()!==q||!$('routeDialog').open)return;if(!r.bodies.length){$('archiveMessage').textContent='未找到符合范围与坐标要求的天体。请使用星表中的英文名称，例如 GJ 1214 b。';return}populateOrigins();selected=r.bodies[0].id;category='all';results();$('archiveMessage').textContent=`已加入 ${r.added} 个天体${r.saved?'并保存到本机':''}。地形将在航行时生成；未测定的物理参数会注明。`}catch(e){if(request===archiveSeq)$('archiveMessage').textContent=e.message}finally{$('archiveSearch').disabled=false}};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientY<r.top||e.clientX<r.left||e.clientX>r.right)d.close()}});
$('retryButton').onclick=()=>location.reload();window.addEventListener('resize',resize);document.addEventListener('visibilitychange',()=>{lastFrame=0;if(document.hidden&&playing)pause()});document.addEventListener('keydown',e=>{if(e.code==='Space'&&!mapVisible&&!document.querySelector('dialog[open]')&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)){e.preventDefault();start()}});
// This diagnostic surface is for reproducible project checks, never a player control panel.
window.navGame={CAT,build,state,get mission(){return mission},get time(){return flightTime},get phase(){return phase},get playing(){return playing},get diagnostics(){return {renderer:renderer.diagnostics(),frameCount,worldState,voice:voice.voiceName}},seek,plan};
window.addEventListener('error',e=>{if(!frameCount)fatal(e.error||e.message)});
async function init(){await worlds.restoreCatalog();populateOrigins();resize();await plan('earth','proxb');requestAnimationFrame(tick);voice.ready();await Promise.race([originReady,new Promise(r=>setTimeout(r,1500))]);$('loading').classList.add('loaded');}
init().catch(fatal);
