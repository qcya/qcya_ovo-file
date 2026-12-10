import assert from 'node:assert/strict';
import {test} from 'node:test';
import {CAT} from '../engine.js';
import * as map from '../universe-map.js';

const pollux=map.BROWSE_STARS.find(s=>s.id==='hyg-37718');
function withMappedHost(fn){
 const existing=CAT.systems.find(s=>s.atlasStarId===pollux.id);
 const host=existing||{id:'test-pollux-route',name:'北河三恒星系',archiveName:'HD 62509',aliases:['Pollux','HIP 37826'],atlasStarId:pollux.id,class:'K',spect:'K0IIIvar',xyz:[-13,26,15],ly:33.7,radius:6000000};
 if(!existing)CAT.systems.push(host);
 try{return fn(host);}finally{if(!existing)CAT.systems.splice(CAT.systems.indexOf(host),1);}
}

test('mapped HYG stars expose their canonical route system',()=>withMappedHost(host=>{
 assert.equal(pollux.routeSystem,host.id);
}));

test('a route added after map import immediately updates its existing HYG entry',()=>{
 const star=map.BROWSE_STARS.find(s=>s.id==='hyg-32263');
 assert.equal(star.routeSystem,undefined);
 const host={id:'test-late-sirius-route',name:'天狼星恒星系',atlasStarId:star.id};
 CAT.systems.push(host);
 try{assert.equal(star.routeSystem,host.id);}finally{CAT.systems.splice(CAT.systems.indexOf(host),1);}
 assert.equal(star.routeSystem,undefined);
});

test('a HYG star selection opens its canonical route host and uses its measured coordinates',()=>withMappedHost(host=>{
 const m=Object.create(map.UniverseMap.prototype),assets=[];let flown;
 Object.assign(m,{updateCard(){},asset(id){assets.push(id);},objectSpan(){return 1;},flyTo(point){flown=point;}});
 m.selectStar(pollux.id);
 assert.deepEqual(m.selection,{type:'star',id:host.id});
 assert.equal(m.selectedSystem,host.id);
 assert.deepEqual(flown,map.systemMapPosition(host));
 assert.equal(assets[0],'star:K');
}));

test('route stars retain their own full spectrum and radius-estimation metadata',()=>{
 assert.equal(typeof map.routeStar,'function');
 const giant=map.routeStar({id:'new-giant',name:'北河三恒星系',class:'K',spect:'K0IIIvar',radiusEstimated:true});
 assert.equal(giant.class,'K');assert.equal(giant.spect,'K0IIIvar');assert.equal(giant.radiusEstimated,true);
 assert.equal(map.routeStar({id:'new-red-giant',name:'奎宿九恒星系',spect:'M0 III'}).class,'M');
 assert.equal(map.routeStar({id:'sol',name:'太阳系'}).class,'G');
});

test('Chinese, archive, proper-name and HYG searches share the open-route entry',()=>withMappedHost(host=>{
 assert.equal(typeof map.mapSearchItems,'function');
 for(const query of ['北河三','HD 62509','Pollux','hyg-37718']){
  const matches=map.mapSearchItems(query),stars=matches.filter(x=>x.type==='star');
  assert.equal(stars.length,1,query+' should resolve one star');
  assert.equal(stars[0].id,host.id);assert.match(stars[0].detail,/航道已开通/);assert.doesNotMatch(stars[0].detail,/尚无航道/);
 }
}));

test('the browse render pass omits stars already drawn by the route-system pass',()=>withMappedHost(()=>{
 const projected=[],m=Object.create(map.UniverseMap.prototype);
 Object.assign(m,{ctx:{},span:100,selection:{type:'region',id:'near'},viewSize:()=>800,project(point){projected.push(point);return[0,0,0];},depthAlpha:()=>1,inView:()=>false});
 m.drawStars();assert.ok(projected.length>0);assert.ok(!projected.includes(pollux.mapPosition));
}));

test('unmapped stars remain browseable and body search retains its arrival policy',()=>{
 assert.equal(typeof map.mapSearchItems,'function');
 const sirius=map.mapSearchItems('天狼星').find(x=>x.type==='star');
 assert.ok(sirius);assert.match(sirius.detail,/尚无航道/);
 const earth=map.mapSearchItems('earth').find(x=>x.id==='earth');
 assert.ok(earth);assert.match(earth.detail,/着陆/);
});
