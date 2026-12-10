import assert from 'node:assert/strict';
import {build, body, state, pos, L, D, dot, M, U} from '../engine.js';

// Regression: a generated cloud/rock appearance used to authorize touchdown.
// Real gas giants and unconfirmed extrasolar surfaces must terminate in orbit.
for (const id of ['jupiter', 'saturn', 'neptune', 'proxb', 'trape', '55e']) {
  const incoming = build(body('earth'), body(id));
  const end = state(incoming, incoming.preview);
  assert.ok(end.heightKm > body(id).radius * .01, `${id}: destination must remain above its reference radius`);
  assert.ok(!incoming.stages.some(s => s.arr && s.phaseIndex === 3), `${id}: must not include descent`);
  assert.equal(end.remain, 0);
  const outgoing = build(body(id), body('earth'));
  assert.ok(state(outgoing, 0).heightKm > body(id).radius * .01, `${id}: departure must begin in orbit`);
  assert.ok(!outgoing.stages.some(s => !s.arr && s.phaseIndex === 0), `${id}: cannot launch from an invented surface`);
}
for (const id of ['moon', 'mars', 'europa', 'bennu']) {
  const m = build(body('earth'), body(id));
  assert.ok(state(m, m.preview).heightKm < 1e-6, `${id}: known solid surface must remain landable`);
}

// A long interplanetary control arm used to force the final approach through
// Neptune when visiting its inner moon Despina. Both directions must be usable.
for (const [from,to] of [['earth','moon_805'],['moon_805','earth']]) {
  const trip=build(body(from),body(to)),neptune=body('neptune'),center=pos(neptune);
  const transfer=trip.stages.find(s=>s.kind==='system');
  assert.ok(transfer,`${from} → ${to}: planned transfer`);
  for(let i=1;i<transfer.path.points.length;i++){
    const a=transfer.path.points[i-1],delta=D(transfer.path.points[i],a);
    const f=Math.max(0,Math.min(1,dot(D(center,a),delta)/dot(delta,delta)));
    const closest=a.map((v,j)=>v+delta[j]*f);
    assert.ok(L(D(closest,center))>neptune.radius,`${from} → ${to}: approach intersects Neptune`);
  }
}

// Faster launch must retain the requested vertical clearance and low translation.
const m = build(body('earth'), body('moon'));
const start = m.departureTrack.portRelative, up = U(start);
const lateral = n => {const delta = D(n.relativePosition, start); return L(D(delta, M(up, dot(delta, up))));};
assert.ok(Math.abs(state(m, .9).heightKm - .018) < .001, 'lift should reach 18 m by 0.9 seconds');
assert.ok(Math.abs(state(m, 2.2).heightKm - .018) < .001, 'low translation holds clearance');
assert.ok(lateral(state(m, 2.2)) > .17, 'low translation should be complete by 2.2 seconds');
assert.ok(state(m, 3.5).heightKm > .03, 'ship should already climb after low translation');
console.log('PASS orbital-only destinations, solid touchdown and responsive departure');
