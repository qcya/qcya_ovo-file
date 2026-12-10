/** Arrival permissions are based on reviewed catalogue identity, never artwork.
 * An icy-looking exoplanet is not evidence of an observed solid surface.
 * Existing browser imports therefore remain orbital visits by default.
 */
import { EXTRA_BODIES, EXTRA_SOLID_IDS } from './catalog-extra.js';

export const LANDING_POLICY_VERSION = '1.1-reviewed-solids';
const PLANET_SOURCE = 'https://science.nasa.gov/solar-system/planets/';
const MOON_SOURCE = 'https://ssd.jpl.nasa.gov/sats/phys_par/';
const SMALL_BODY_SOURCE = 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html';
const CORE_SOLID_IDS = new Set([
  'mercury', 'venus', 'earth', 'mars', 'ceres', 'pluto', 'haumea',
  'makemake', 'eris', 'vesta', 'pallas', 'hygiea', 'bennu', 'ryugu', 'eros',
  'moon', 'phobos', 'deimos', 'io', 'europa', 'ganymede', 'callisto',
  'mimas', 'enceladus', 'tethys', 'dione', 'rhea', 'titan', 'iapetus',
  'miranda', 'ariel', 'umbriel', 'titania', 'oberon', 'triton', 'charon',
]);
const GIANT_IDS = new Set(['jupiter', 'saturn', 'uranus', 'neptune']);
const EXTRA_BY_ID = new Map(EXTRA_BODIES.map(b => [b.id, b]));

export function surfaceAssessment(body) {
  if (!body || typeof body !== 'object') {
    return { state: 'unconfirmed', confirmed: false, evidence: [], reason: '缺少可核对的天体资料' };
  }
  if (body.real === false) {
    return { state: 'fictional', confirmed: false, evidence: [], reason: '架空天体没有实测固态表面依据，仅提供轨道观赏' };
  }
  if (body.system === 'sol' && GIANT_IDS.has(body.id)) {
    return { state: 'no-solid-surface', confirmed: false, evidence: [PLANET_SOURCE], reason: '气态或冰巨行星没有可供基地停泊的固体表面，仅提供轨道观赏' };
  }
  if (body.system !== 'sol') {
    return { state: 'unconfirmed', confirmed: false, evidence: body.sourceUrl ? [body.sourceUrl] : [], reason: '本目录尚未核对该系外行星的可着陆固态表面，仅提供轨道观赏' };
  }
  if (body.imported === true) {
    return { state: 'unconfirmed', confirmed: false, evidence: body.sourceUrl ? [body.sourceUrl] : [], reason: '在线导入条目尚未完成固态表面资料核对，仅提供轨道观赏' };
  }
  if (body.real === true && (CORE_SOLID_IDS.has(body.id) || EXTRA_SOLID_IDS.has(body.id))) {
    const extra = EXTRA_BY_ID.get(body.id);
    const evidence = extra?.surfaceEvidence?.sources || [body.parent ? MOON_SOURCE : CORE_SOLID_IDS.has(body.id) && ['mercury','venus','earth','mars'].includes(body.id) ? PLANET_SOURCE : SMALL_BODY_SOURCE];
    return { state: 'confirmed-solid', confirmed: true, evidence: [...evidence], reason: '已核对为太阳系固态天体，可停靠架空地表基地；地形、基地与安全着陆条件属于模拟' };
  }
  return { state: 'unconfirmed', confirmed: false, evidence: body.sourceUrl ? [body.sourceUrl] : [], reason: '该条目尚未完成固态表面资料核对，仅提供轨道观赏' };
}

export function canLand(body) {
  return surfaceAssessment(body).confirmed;
}

export function arrivalPolicy(body) {
  const assessment = surfaceAssessment(body);
  return {
    mode: assessment.confirmed ? 'surface' : 'orbit',
    canLand: assessment.confirmed,
    label: assessment.confirmed ? '固态着陆' : '轨道观赏',
    reason: assessment.reason,
    evidence: assessment.evidence,
    surfaceState: assessment.state,
  };
}

/** Descriptive metadata only. canLand() still checks reviewed identity. */
export function applyLandingMetadata(body) {
  const policy = arrivalPolicy(body);
  body.arrivalMode = policy.mode;
  body.surfaceState = policy.surfaceState;
  body.surfaceStatus = policy.reason;
  return body;
}
