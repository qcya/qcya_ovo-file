import assert from 'node:assert/strict';
import fs from 'node:fs';
import {UniverseMap,MAP_GALAXIES,BROWSE_STARS,bodySpacePoint,galacticPosition,systemMapPosition} from './universe-map.js';
import {cameraBasis,cameraDelta,project3,point3,difference3,localOrbitalVector,orbitalFrame,dot3,orbitalCamera} from './atlas-space.js';
import {BODY_CATEGORIES,bodyCategory,displayBodyName,displaySystemName,SOLAR_PLANET_IDS} from './catalog-display.js';
import {GALAXY_VOLUME_DATA} from './atlas-volume-data.js';
import {STAR_ZH} from './atlas-names.js';
import {CAT,LY,AU,body,sys,pos} from './engine.js';
const report={version:'1.0',passed:false,camera:[],precision:[],volume:{},categories:{},labels:{},catalog:{},viewport:[]};
for(const [yaw,elevation]of[[0,0],[0,Math.PI/2],[1.3,.4],[-2,-.8]]){
 const b=cameraBasis(yaw,elevation),axes=[b.right,b.up,b.front];for(let i=0;i<3;i++)for(let j=0;j<3;j++)assert(Math.abs(dot3(axes[i],axes[j])-(i===j?1:0))<1e-12);
 const v=cameraDelta(12,-7,.25,b),p=project3(point3([0,0,0],v),point3([0,0,0]),b,4,[0,0]);assert(Math.abs(p[0]-12)<1e-12&&Math.abs(p[1]+7)<1e-12);
 report.camera.push({yaw,elevation,orthonormal:true,panInverse:true});
}
const origin=point3([26000,0,0]),zPoint=point3([26000,0,0],[0,0,100]),top=project3(zPoint,origin,cameraBasis(0,Math.PI/2),1,[0,0]),edge=project3(zPoint,origin,cameraBasis(0,0),1,[0,0]);assert(Math.abs(top[1])<1e-10&&Math.abs(edge[1]+100)<1e-10);report.camera.push({sameXYDifferentZ:{topY:top[1],edgeY:edge[1]},true3D:true});
const makeMap=(w=520,h=900)=>{const m=Object.create(UniverseMap.prototype);Object.assign(m,{w,h,header:{offsetHeight:168},bottom:{offsetHeight:220},sidePanel:w>=950||(w>=650&&h<620),panelWidth:Math.max(280,Math.min(360,w*.28)),center:[26000,0,0],offset:[0,0,0],yaw:.4,elevation:.7,span:180,selection:{type:'system',id:'sol'},selectedSystem:'sol',layers:new Set(['planet']),pointers:new Map(),canvas:{getBoundingClientRect:()=>({left:0,top:0}),setPointerCapture:()=>{}},searchResults:{hidden:true},invalidate:()=>{}});return m;};
for(const id of['earth','moon','jupiter','saturn','ceres','bennu']){
 const b=body(id),m=makeMap(),q=bodySpacePoint(b);m.center=q.high.slice();m.offset=q.low.slice();m.span=m.objectSpan(b.radius,'body:'+id);const p=m.project(q),s=m.screenCenter();assert(Math.abs(p[0]-s[0])<1e-9&&Math.abs(p[1]-s[1])<1e-9);
 const metre=cameraDelta(1,0,.001/LY,m.basis()),next=point3(q.high,q.low.map((v,i)=>v+metre[i])),delta=m.project(next)[0]-p[0],expected=.001/LY*m.viewSize()/m.span,relativeError=Math.abs(delta/expected-1);assert(relativeError<.0001);
 report.precision.push({id,relativeError,oneMetrePixels:delta});
}
for(const[w,h]of[[390,844],[844,390],[1440,900]]){const m=makeMap(w,h),a=m.opening();assert(a.right>a.left&&a.bottom>a.top&&m.viewSize()>100);m.center=[0,0,0];m.span=140000;const sun=m.project([26000,0,0]);assert(m.inView(sun,0));report.viewport.push({width:w,height:h,opening:a,availableShortSide:m.viewSize(),sunVisible:true});}
const m=makeMap(),before=m.project(point3([26000,0,0]));m.pointerDown({button:2,pointerId:1,pointerType:'mouse',clientX:260,clientY:400,preventDefault(){}});m.pointerMove({pointerId:1,clientX:340,clientY:450});assert(m.yaw<.4&&m.elevation>.7);assert.deepEqual(m.offset,[0,0,0]);m.pointerUp({pointerId:1,button:2,clientX:340,clientY:450});
const r=makeMap();r.pointerDown({button:1,pointerId:1,pointerType:'mouse',clientX:260,clientY:400,preventDefault(){}});r.pointerMove({pointerId:1,clientX:300,clientY:430});const after=r.project(point3([26000,0,0]));assert(Math.abs(after[0]-before[0]-40)<1e-8&&Math.abs(after[1]-before[1]-30)<1e-8);
const select=makeMap();select.pointerDown({button:0,pointerId:1,pointerType:'mouse',clientX:260,clientY:400,preventDefault(){}});select.pointerMove({pointerId:1,clientX:300,clientY:430});assert.deepEqual(select.offset,[0,0,0]);assert.equal(select.yaw,.4);assert.equal(select.elevation,.7);report.camera.push({rightDragRotates:true,downDragRaisesCamera:true,middleDragPans:true,leftDragDoesNotPan:true});
const bin=fs.readFileSync(new URL('./assets/atlas/'+GALAXY_VOLUME_DATA.file,import.meta.url));assert.equal(bin.length,528000);for(const[name,g]of Object.entries(GALAXY_VOLUME_DATA.groups)){let sum=0,min=1e9,max=-1e9;for(let i=0;i<g.count;i++){const z=bin.readInt16LE(g.offset+i*g.stride+4)/GALAXY_VOLUME_DATA.scale;sum+=z*z;min=Math.min(min,z);max=Math.max(max,z);}const rms=Math.sqrt(sum/g.count);assert(rms>.005&&min<-.02&&max>.02);report.volume[name]={count:g.count,normalizedHeightRMS:rms,minZ:min,maxZ:max};}
const sol=CAT.bodies.filter(b=>b.system==='sol'),counts=Object.fromEntries(BODY_CATEGORIES.map(c=>[c.id,sol.filter(b=>bodyCategory(b)===c.id).length]));assert.equal(counts.planet,8);assert.equal(counts.dwarf,5);assert.equal(bodyCategory(body('hygiea')),'asteroid');assert.equal(bodyCategory(body('phobos')),'moon');const solar=makeMap();assert.deepEqual(solar.systemBodies(sys('sol')).map(x=>x.id),SOLAR_PLANET_IDS);assert.equal(displaySystemName(sys('dx')),'DX3906');assert.equal(displayBodyName(body('blue')),'蓝星');report.categories={...counts,defaultVisible:solar.systemBodies(sys('sol')).map(x=>x.id),hygiea:'asteroid'};
// Fixed labels deliberately overlap: prior boxes and other objects cannot move them.
const texts=[],ctx={font:'',measureText:t=>({width:t.length*12}),save(){},restore(){},strokeText(t,x,y){texts.push([t,x,y]);},fillText(){}};solar.ctx=ctx;solar.hits=[];solar.boxes=[{x:0,y:0,w:9999,h:9999}];solar.labelSamples=[];solar.label('测试甲',200,300);solar.label('测试乙',200,300);assert.deepEqual(texts,[['测试甲',200,300],['测试乙',200,300]]);report.labels={fontPixels:12,overlapAllowed:true,anchorFixed:true,collisionRelocation:false};
report.catalog={hygStars:BROWSE_STARS.length-1,galaxies:MAP_GALAXIES.length,navigationBodies:CAT.bodies.length,chineseNameAliases:Object.keys(STAR_ZH).length};assert.equal(MAP_GALAXIES.length,109);assert(CAT.bodies.length>=60);assert(Object.keys(STAR_ZH).length>250);
report.passed=true;fs.writeFileSync(new URL('./atlas-validation-v1.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
