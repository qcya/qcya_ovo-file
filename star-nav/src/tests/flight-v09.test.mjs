import assert from 'node:assert/strict';
import { CAT, build, body, state, D, L, U, dot, M } from '../engine.js';

const mission=build(body('earth'),body('proxb'));
const liftEnd=mission.stages[0].preview*.12,runEnd=mission.stages[0].preview*.32;
const origin=mission.departureTrack.portRelative,radial=U(origin);
const lateral=n=>L(D(D(n.relativePosition,origin),M(radial,dot(D(n.relativePosition,origin),radial))));
const midLift=state(mission,liftEnd*.5),midRun=state(mission,(liftEnd+runEnd)*.5),endRun=state(mission,runEnd);
assert.ok(midLift.heightKm>0&&midLift.heightKm<.018,'liftoff should rise through the 18 m clearance');
assert.ok(lateral(midLift)<1e-7,'initial lift must be vertical at the fixed port');
assert.ok(Math.abs(midRun.heightKm-.018)<1e-7,'low departure translation should hold deck clearance');
assert.ok(Math.abs(endRun.heightKm-.018)<1e-7);
assert.ok(lateral(endRun)>.17&&lateral(endRun)<.19,'Earth low translation should cover approximately 180 m');
assert.ok(state(mission,mission.stages[0].preview*.5).heightKm>.5,'climb must leave low translation smoothly');

let routes=0,maxBelowSurfaceKm=0;
for(const b of CAT.bodies){
 if(b.id==='earth')continue;
 for(const [from,to]of [[body('earth'),b],[b,body('earth')]]){
  const m=build(from,to);routes++;
  assert.ok(Number.isFinite(m.duration)&&m.duration>0,`${from.id} → ${to.id}: duration`);
  for(const track of[m.departureTrack,m.arrivalTrack])for(const row of track.rows){
   assert.ok([...row.relative,...row.dRelativeDt,row.t,row.v].every(Number.isFinite));
   const h=L(row.relative)-track.body.radius;
   maxBelowSurfaceKm=Math.max(maxBelowSurfaceKm,-h);
   assert.ok(h>=-1e-7,`${track.body.id}: beneath surface ${h}`);
  }
 }
}
console.log(JSON.stringify({passed:true,plannedRoutes:routes,hoverHeightMetres:midRun.heightKm*1000,lowTranslationMetres:lateral(endRun)*1000,maxBelowSurfaceKm},null,2));
