import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CAT } from '../catalog-data.js';
import { EXTRA_BODIES, CATALOG_EXTENSION_INFO } from '../catalog-extra.js';
import { canLand, arrivalPolicy, applyLandingMetadata } from '../landing-policy.js';
import { bodySearchText, displayBodyName, bodyCategory } from '../catalog-display.js';
import { searchArchive, addArchiveResults } from '../catalog-search.js';

const root = new URL('../../../', import.meta.url);
const snapshot = name => JSON.parse(readFileSync(new URL(`data/catalog-v11/${name}`, root), 'utf8'));
const byId = new Map(CAT.bodies.map(b => [b.id, b]));

test('gas giants, exoplanets and fictional worlds never acquire landing from their artwork', () => {
  const orbital = CAT.bodies.filter(b => b.system !== 'sol' || ['jupiter','saturn','uranus','neptune'].includes(b.id));
  assert.ok(orbital.length >= 24);
  for (const b of orbital) {
    assert.equal(canLand(b), false, b.id);
    assert.equal(arrivalPolicy(b).mode, 'orbit', b.id);
    assert.equal(canLand({...b, style:'rock', surfaceState:'confirmed-solid', arrivalMode:'surface'}), false, b.id);
  }
});

test('reviewed solar surfaces include planets, moons and small named asteroids without a size cutoff', () => {
  for (const id of ['mercury','venus','earth','mars','ceres','pluto','bennu','ryugu','moon','europa','titan','moon_505','moon_607','moon_904','asteroid_3']) {
    assert.ok(byId.has(id), id);
    assert.equal(canLand(byId.get(id)), true, id);
    assert.equal(arrivalPolicy(byId.get(id)).mode, 'surface', id);
    assert.ok(arrivalPolicy(byId.get(id)).evidence.length > 0, id);
  }
  const estimated = EXTRA_BODIES.find(b => b.id.startsWith('asteroid_') && b.estimates.includes('radius'));
  assert.ok(estimated, 'restored catalogue includes an explicitly estimated small-body size');
  assert.equal(canLand(estimated), true, 'asteroid identity establishes solid category; size estimate does not');
  assert.equal(canLand({...estimated, style:'gas', radius:999999}), true, 'art/radius is not the policy input');
});

test('unknown entries and online imports stay conservative even if their flags claim a solid surface', () => {
  const unknown = {id:'unreviewed-object', system:'sol', real:true, style:'rock', radius:1, mass:1e-12, surfaceEvidence:{classification:'solid-object'}, arrivalMode:'surface'};
  assert.equal(canLand(unknown), false);
  assert.equal(canLand({...unknown,id:'earth',imported:true}), false);
  assert.equal(canLand({...byId.get('earth'),system:'unreviewed-system'}), false);
  assert.equal(canLand(null), false);
  assert.equal(applyLandingMetadata(unknown).arrivalMode, 'orbit');
});

test('all destinations have unique identities, valid parents and positive finite rendering parameters', () => {
  assert.equal(byId.size, CAT.bodies.length);
  const systems = new Set(CAT.systems.map(s => s.id));
  for (const b of CAT.bodies) {
    assert.ok(systems.has(b.system), b.id + ' has a known host');
    for (const field of ['radius','mass','au']) assert.ok(Number.isFinite(b[field]) && b[field] > 0, b.id + ' ' + field);
    if (b.parent) {
      assert.ok(byId.has(b.parent), b.id + ' parent exists');
      assert.ok(Number.isFinite(b.orbit) && b.orbit > 0, b.id + ' orbit');
    }
    assert.equal(b.arrivalMode, canLand(b) ? 'surface' : 'orbit', b.id);
  }
});

test('named moons are de-duplicated by JPL satellite code and incomplete physical reviews stay orbital', () => {
  const rows = snapshot('jpl-moons.json');
  const codes = new Set(rows.map(m => m.code));
  const actual = CAT.bodies.filter(b => b.parent && b.system === 'sol');
  assert.equal(actual.length, codes.size);
  assert.equal(new Set(actual.map(b => b.sourceCode)).size, codes.size);
  const puck = byId.get('moon_715');
  assert.equal(puck.orbitalElements.epochTDB, '2025-01-01.0');
  assert.ok(puck.estimates.includes('radius'));
  assert.equal(puck.radius, 81);
  assert.equal(canLand(puck), true, 'NASA Voyager composition evidence supplements the incomplete JPL physical table');
  assert.equal(canLand(byId.get('moon_717')), false, 'unreviewed outer moon remains orbital');
  assert.match(byId.get('moon_717').radiusMethod, /rendering proxy/);
  assert.ok(byId.get('moon_904').estimates.includes('mass'), 'Kerberos GM upper limit is not treated as measured mass');
  assert.equal(actual.filter(canLand).length, CATALOG_EXTENSION_INFO.moonsWithReviewedPhysicalRecords);
});

test('every supported NADC/JPL asteroid match is retained with Chinese, English and numeric search aliases', () => {
  const rows = snapshot('jpl-asteroids.json').records;
  const supported = rows.filter(r => Number(r.a) > 0 && Number(r.e) < 1);
  const numbered = CAT.bodies.filter(b => b.system === 'sol' && b.number);
  assert.equal(numbered.length, supported.length);
  for (const r of supported) {
    const b = numbered.find(b => b.number === r.pdes);
    assert.ok(b, r.pdes);
    assert.ok(b.nameSources.every(u => u.startsWith('https://nadc.china-vo.org/astrodict/termdetails?id=')), b.id);
    assert.ok(bodySearchText(b).includes(r.pdes));
    assert.ok(bodySearchText(b).includes(r.name.normalize('NFKD').toLowerCase()), b.id + ' English search');
    assert.equal(canLand(b), true, b.id);
  }
  const juno = numbered.find(b => b.number === '3');
  assert.equal(displayBodyName(juno), '婚神星');
  assert.equal(bodyCategory(juno), 'asteroid');
  assert.ok(!CAT.bodies.some(b => b.archiveName === "'Oumuamua"), 'unbound orbit is not converted into a fake bound orbit');
  assert.ok(CATALOG_EXTENSION_INFO.excluded.some(b => b.designation === '2017 U1'));
});

test('NASA online parameters do not create a confirmed surface when imported or persisted', async () => {
  const savedFetch = globalThis.fetch;
  const oldBodies = CAT.bodies.length, oldSystems = CAT.systems.length;
  try {
    globalThis.fetch = async () => ({ok:true,json:async()=>[{pl_name:'ReviewTest b',hostname:'ReviewTest',ra:20,dec:10,sy_dist:12,pl_orbsmax:.1,pl_rade:1,pl_bmasse:1,st_rad:1,st_mass:1}]});
    const result = await searchArchive('ReviewTest');
    assert.equal(result.bodies.length, 1);
    const candidate = result.bodies[0];
    assert.equal(candidate.arrivalMode, 'orbit');
    assert.equal(canLand(candidate), false);
    let saved;
    candidate.arrivalMode = 'surface'; candidate.surfaceState = 'confirmed-solid';
    const added = await addArchiveResults(result, {storageAvailable:true,addCatalog:async record => {saved=record;return true;}});
    assert.equal(added.added, 1);
    assert.equal(saved.body.arrivalMode, 'orbit');
    assert.equal(saved.body.surfaceState, 'unconfirmed');
  } finally {
    globalThis.fetch = savedFetch;
    CAT.bodies.splice(oldBodies); CAT.systems.splice(oldSystems);
  }
});

test('Chinese hosts are exact NASA/HYG crossmatches and retain every confirmed snapshot planet', () => {
  const provenance = snapshot('nasa-chinese-hosts-mapping-provenance.json');
  const rows = snapshot('nasa-chinese-hosts-planets.json');
  for (const host of provenance.hosts) {
    const system = CAT.systems.find(s => s.archiveName === host.archiveName);
    assert.ok(system, host.name);
    assert.equal(system.atlasStarId, `hyg-${host.hygId}`);
    assert.ok(system.name.includes(host.name));
    assert.ok(system.aliases.includes(host.archiveName));
    assert.ok(system.ly > 0 && system.ly <= 300);
    assert.ok(Math.abs(Math.hypot(...system.xyz) - system.ly) < 1e-8);
    assert.ok('OBAFGKM'.includes(system.class));
    const planets = CAT.bodies.filter(b => b.system === system.id);
    assert.equal(planets.length, host.archivePlanetCount, host.name);
    for (const b of planets) {
      const original = rows.find(r => r.pl_name === b.archiveName);
      assert.ok(original, b.name);
      assert.equal(b.au, original.pl_orbsmax);
      assert.equal(b.mass, original.pl_bmasse);
      assert.ok(b.estimates.includes('radius'), b.name + ' archive radius is calculated');
      assert.match(b.radiusMethod, /calculated/);
      assert.equal(b.massIsMinimum, original.pl_bmassprov === 'Msini');
      assert.equal(canLand(b), false);
      assert.equal(b.arrivalMode, 'orbit');
    }
  }
  assert.equal(provenance.hosts.length, CATALOG_EXTENSION_INFO.addedSystems);
  assert.equal(rows.length, CATALOG_EXTENSION_INFO.addedExoplanets);
  for (const negative of provenance.negativeCandidates.candidates) {
    assert.ok(!CAT.systems.some(s => s.name.startsWith(negative.chinese_name)), 'do not invent planets around ' + negative.proper);
  }
});

test('checked-in catalogue is exactly reproducible offline from its source snapshots', () => {
  const result = execFileSync('python', ['scripts/rebuild-catalog-v11.py','--check'], {cwd:fileURLToPath(root),encoding:'utf8'});
  assert.match(result, /matches checked-in source snapshots/);
});
