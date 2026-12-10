import assert from 'node:assert/strict';
import {shipActuation} from '../flight-actuation.js';
import {CAT,body,build,state} from '../engine.js';

const idle=shipActuation({parked:true,near:true,ascentFraction:0});
assert.equal(idle.gearDeploy,1);
assert.equal(idle.liftDeploy,0,'parked lift bays are covered');
assert.equal(idle.mainThrust+idle.liftThrust,0);
const preparing=shipActuation({parked:true,near:true,prepareLift:1});
assert.equal(preparing.liftDeploy,1,'bays open during the departure announcement');
assert.equal(preparing.liftThrust,0,'do not thrust before launch');
const hover=shipActuation({near:true,ascentFraction:.012});
assert.equal(hover.liftThrust,1);assert.equal(hover.mainThrust,0);assert.equal(hover.liftVector,0);
const cruise=shipActuation({near:true,ascentFraction:.5});
assert.equal(cruise.liftDeploy,0);assert.equal(cruise.gearDeploy,0);assert.equal(cruise.mainThrust,1);
let maximumStateStep=0;
for(let i=0;i<=10000;i++){
 const f=i/10000,a=shipActuation({near:true,ascentFraction:f}),b=shipActuation({near:true,ascentFraction:f+.0001});
 for(const key of ['liftDeploy','liftThrust','gearDeploy','mainThrust','liftVector']){
  assert.ok(a[key]>=0&&a[key]<=1);maximumStateStep=Math.max(maximumStateStep,Math.abs(a[key]-b[key]));
 }
 assert.ok(a.liftVector<=35/90,'lift nozzles cannot turn through a full cruise rotation');
 assert.ok(a.liftThrust===0||a.liftDeploy>.001,'no lift plume through a closed bay');
 assert.ok(a.liftThrust+a.mainThrust>.5,'main drive takes over before lift is lost');
}
assert.ok(maximumStateStep<.004,'deployment curves must remain continuous');
let bodies=0;
for(const target of CAT.bodies){
 if(target.id==='earth')continue;
 const m=build(body('earth'),target);bodies++;
 for(const t of [0,1,4,8,12,18,m.preview-12,m.preview-4,m.preview-.01]){
  const n=state(m,t),s=n.s,f=s.kind==='near'?(s.arr?s.nearStart-n.dt:s.nearStart+n.dt)/s.track.cuts[1]:1;
  const a=shipActuation({near:s.kind==='near',ascentFraction:f,arriving:!!s.arr,altitudeKm:n.heightKm??100});
  assert.ok(Object.values(a).every(v=>typeof v!=='number'||Number.isFinite(v)));
 }
}
console.log(JSON.stringify({passed:true,catalogDestinations:bodies,continuousSamples:10001,maximumStateStep,liftVectorLimitDegrees:35,parkedLiftBays:'closed',cruiseLiftBays:'closed',cruiseThrust:'independent aft drive'},null,2));
