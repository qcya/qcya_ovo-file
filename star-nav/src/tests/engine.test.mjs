import assert from 'node:assert/strict';
import {
  build, body, state, sampleNear, sampleArc, pos, LY, L, D, U, dot, M, V,
} from '../engine.js';
import {canLand} from '../landing-policy.js';

// These tests address the reported reversal and hard-turn defects. They compare
// the displayed nose direction to the derivative of the very same position
// function, including arrivals played backward through the same fixed port.
const pairs = [
  ['earth', 'proxb'], ['proxb', 'earth'],
  ['earth', 'moon'], ['moon', 'earth'],
  ['proxb', 'blue'], ['blue', 'proxb'],
  ['jupiter', 'europa'], ['europa', 'jupiter'],
  ['earth', 'moon_805'], ['moon_805', 'earth'],
];

function boundary(s, end) {
  if (s.kind === 'near') {
    const q = sampleNear(s.rows, end ? s.nearEnd : s.nearStart, s.arr);
    return { p: V(s.track.center, q.relative), dir: q.dir, v: q.v, system: s.system };
  }
  const q = sampleArc(s.path, end ? s.path.len : 0);
  return { ...q, v: s.motion.state(end ? s.duration : 0).v, system: s.system };
}

let sampleCount = 0, minCosine = 1, minJoinCosine = 1, maxJoinGapKm = 0, maxDisplaySpeedJump = 0;
const routeReports = [];
const earthToMoon = build(body('earth'), body('moon'));
const earthToProxima = build(body('earth'), body('proxb'));
const moonToEarth = build(body('moon'), body('earth'));
assert.deepEqual(earthToMoon.departureTrack.portRelative, earthToProxima.departureTrack.portRelative,
  'choosing another destination must preserve the departure port');
assert.deepEqual(earthToMoon.departureTrack.portRelative, moonToEarth.arrivalTrack.portRelative,
  'arriving and departing at the same body must use the same port');
for (const [from, to] of pairs) {
  const m = build(body(from), body(to), true);
  assert.ok(Math.abs(m.preview - 164) < 1e-8, 'flight duration must be 164 seconds');
  assert.ok(canLand(m.a) ? state(m, 0).heightKm === 0 : state(m, 0).heightKm > m.a.radius*.01, 'departure follows reviewed surface policy');
  assert.ok(canLand(m.b) ? state(m, m.preview).heightKm < 1e-6 : state(m, m.preview).heightKm > m.b.radius*.01, 'arrival follows reviewed surface policy');
  let lastRemain = Infinity, routeMin = 1, minHeight = Infinity;
  for (let i = 0; i <= 1600; i++) {
    const t = m.preview * i / 1600, n = state(m, t);
    for (const value of [...n.p, ...n.dir, n.v, n.k, n.remain]) assert.ok(Number.isFinite(value));
    assert.ok(n.remain <= lastRemain + 0.01, 'remaining distance must be monotonic');
    lastRemain = n.remain;
    if (n.relativePosition) {
      const rawHeight = L(n.relativePosition) - n.s.body.radius;
      minHeight = Math.min(minHeight, rawHeight);
      assert.ok(rawHeight >= -1e-6, `trajectory below surface: ${from} → ${to}: ${rawHeight}`);
    }
    if (n.s.kind === 'jump' || n.u < 1e-5 || n.u > 1 - 1e-5 || n.v < 1e-7) continue;
    const eps = Math.min(0.0001, n.s.preview * 1e-5);
    const a = state(m, t - eps), b = state(m, t + eps);
    if (a.j !== n.j || b.j !== n.j) continue;
    // Use the local route frame at very slow interstellar starts as well as at
    // planet surfaces. Subtracting two 400-light-year absolute positions would
    // otherwise measure floating-point rounding instead of actual motion.
    const delta = n.relativePosition
      ? D(b.relativePosition, a.relativePosition)
      : n.segmentRelativePosition ? D(b.segmentRelativePosition,a.segmentRelativePosition)
      : D(b.p, a.p);
    if (L(delta) < 1e-12) continue;
    const cosine = dot(U(delta), n.dir);
    assert.ok(cosine > 0.99999, `nose disagrees with flight direction: ${from} → ${to}, ${n.s.title}, ${cosine}`);
    minCosine = Math.min(minCosine, cosine);routeMin = Math.min(routeMin, cosine);sampleCount++;
  }
  for (let i = 1; i < m.stages.length; i++) {
    const prev = m.stages[i - 1], next = m.stages[i];
    if (prev.kind === 'jump' || next.kind === 'jump') continue;
    const a = boundary(prev, true), b = boundary(next, false);
    // Use kilometre positions for same-system joins; only convert at the system
    // boundary, where the galactic frame is in light years.
    const ap = a.system ? V(a.system.xyz, M(a.p, 1 / LY)) : a.p;
    const bp = b.system ? V(b.system.xyz, M(b.p, 1 / LY)) : b.p;
    const gap = a.system === b.system ? L(D(a.p, b.p)) : L(D(ap, bp)) * LY;
    assert.ok(gap < 0.5, `position discontinuity at ${prev.title} / ${next.title}: ${gap} km`);
    const cosine = dot(a.dir, b.dir);
    assert.ok(cosine > 0.99999, `hard turn at ${prev.title} / ${next.title}: ${cosine}`);
    assert.ok(Math.abs(a.v - b.v) / Math.max(1, a.v, b.v) < 1e-8, 'speed must be continuous at the boundary');
    maxJoinGapKm = Math.max(maxJoinGapKm, gap);minJoinCosine = Math.min(minJoinCosine, cosine);
    // A physically continuous path can still visibly jump if adjacent stages
    // compress time at different rates. Compare actual preview displacement.
    const eps = 1e-5, localPosition = n => n.relativePosition || n.segmentRelativePosition || n.p;
    const speed = (ta,tb) => L(D(localPosition(state(m,tb)),localPosition(state(m,ta))))/(tb-ta);
    const before = speed(prev.v1-3*eps,prev.v1-eps), after = speed(next.v0+eps,next.v0+3*eps);
    const displayJump = Math.abs(before-after)/Math.max(1,before,after);
    assert.ok(displayJump < .02, `preview-speed jump at ${prev.title} / ${next.title}: ${displayJump}`);
    maxDisplaySpeedJump = Math.max(maxDisplaySpeedJump,displayJump);
  }
  assert.equal(state(m, m.preview).remain, 0);
  assert.equal(state(m, m.preview).atEnd, true);
  if (m.same) assert.ok(m.stages.every(s => s.kind !== 'warp' && s.kind !== 'jump'));
  routeReports.push({ from, to, stages: m.stages.length, minDirectionCosine: routeMin, minHeightKm: minHeight });
}

console.log(JSON.stringify({
  passed: true, routes: pairs.length, directionSamples: sampleCount,
  minDirectionCosine: minCosine, minJoinDirectionCosine: minJoinCosine,
  maxJoinGapKm, maxDisplaySpeedJump, reports: routeReports,
}, null, 2));
