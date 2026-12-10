import { CAT } from './engine.js';
import { applyLandingMetadata } from './landing-policy.js';

// NASA documents LOWER()/UPPER(), LIKE, TOP and JSON synchronous TAP queries:
// https://exoplanetarchive.ipac.caltech.edu/docs/TAP/usingTAP.html
const ENDPOINT = 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync';
const PC_TO_LY = 3.26156;
const MAX_LY = 300;
const EARTH_RADIUS_KM = 6371;
const SOLAR_RADIUS_KM = 696340;
const COLUMNS = 'pl_name,hostname,ra,dec,sy_dist,pl_orbsmax,pl_rade,pl_bmasse,st_rad,st_mass';

function numeric(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function positive(value, fallback, field, estimates) {
  const n = numeric(value);
  if (n !== null && n > 0) return n;
  estimates.push(field);
  return fallback;
}

function nameKey(value) {
  return String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function knownBody(name) {
  const key = nameKey(name);
  // Names used by the built-in Chinese catalogue and the Archive differ for
  // these well-known systems. Keep their stable IDs, ports and saved surfaces.
  const aliases = {
    proximacenb: 'proxb', proximacentaurib: 'proxb', proximab: 'proxb',
    proximacend: 'proxd', proximacentaurid: 'proxd', proximad: 'proxd',
    '55cnce': '55e', '55cncb': '55b', '55cncc': '55c', '55cncf': '55f', '55cncd': '55d',
  };
  return CAT.bodies.find(b => nameKey(b.name) === key || nameKey(b.archiveName) === key || b.id === aliases[key]);
}

function readableName(value) {
  return typeof value === 'string' && value.trim().length <= 160 ? value.trim() : '';
}

/** Fetch up to 12 real catalogue entries within 300 light years.
 * No request runs until the UI calls this function. Surface appearance is
 * explicitly unknown: mass/radius values are not surface maps.
 */
export async function searchArchive(query, { signal } = {}) {
  const text = typeof query === 'string' ? query.trim().replace(/\s+/g, ' ') : '';
  if (text.length < 2 || text.length > 64 || !/^[A-Za-z0-9 .+_-]+$/.test(text)) {
    throw new Error('请输入 2–64 个字符的英文天体名称，可使用字母、数字、空格、连字符、小数点、加号或下划线。');
  }
  // The whitelist excludes quotes. Escaping is retained defensively if the
  // whitelist is expanded in a future version.
  const literal = text.toLowerCase().replace(/'/g, "''");
  const sql = `select top 12 ${COLUMNS} from pscomppars where lower(pl_name) like '%${literal}%' and sy_dist > 0 and sy_dist <= ${MAX_LY / PC_TO_LY} and ra >= 0 and ra < 360 and dec >= -90 and dec <= 90 order by pl_name`;
  const url = new URL(ENDPOINT);
  url.searchParams.set('query', sql);
  url.searchParams.set('format', 'json');
  const sourceUrl = url.href;
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  if (signal?.aborted) throw new Error('已取消星表查询。');
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 12000);
  let rows;
  try {
    const response = await fetch(sourceUrl, {
      method: 'GET', mode: 'cors', credentials: 'omit',
      headers: { Accept: 'application/json' }, signal: controller.signal,
    });
    if (!response.ok) throw new Error(`NASA 星表服务暂时不可用（HTTP ${response.status}），请稍后再试。`);
    try { rows = await response.json(); }
    catch { throw new Error('NASA 星表返回的数据格式无法读取，请稍后再试。'); }
    if (!Array.isArray(rows)) throw new Error('NASA 星表没有返回有效的天体列表。');
  } catch (error) {
    if (timedOut) throw new Error('NASA 星表查询超过 12 秒，请检查网络后重试。');
    if (signal?.aborted || controller.signal.aborted) throw new Error('已取消星表查询。');
    if (error instanceof TypeError) throw new Error('无法连接 NASA 星表，可能是网络或浏览器跨域限制。请稍后重试；当前内置星表仍可使用。');
    throw error instanceof Error ? error : new Error('NASA 星表查询失败，请稍后重试。');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }

  const systems = [], bodies = [], seen = new Set();
  const retrievedAt = new Date().toISOString();
  for (const row of rows.slice(0, 12)) {
    if (!row || typeof row !== 'object') continue;
    const name = readableName(row.pl_name), host = readableName(row.hostname);
    const ra = numeric(row.ra), dec = numeric(row.dec), pc = numeric(row.sy_dist);
    if (!name || !host || ra === null || dec === null || pc === null ||
      ra < 0 || ra >= 360 || dec < -90 || dec > 90 || pc <= 0 || pc * PC_TO_LY > MAX_LY || seen.has(nameKey(name))) continue;
    seen.add(nameKey(name));
    const existing = knownBody(name);
    const systemId = existing?.system || `nasa:${host.toLowerCase()}`;
    let system = systems.find(s => s.id === systemId);
    if (!system) {
      const estimates = [];
      const starRadius = positive(row.st_rad, 0.5, 'radius', estimates);
      const starMass = positive(row.st_mass, 0.5, 'mass', estimates);
      const distance = pc * PC_TO_LY, alpha = ra * Math.PI / 180, delta = dec * Math.PI / 180;
      system = {
        id: systemId, name: `${host} 恒星系`, archiveName: host,
        xyz: [distance * Math.cos(delta) * Math.cos(alpha), distance * Math.cos(delta) * Math.sin(alpha), distance * Math.sin(delta)],
        ra, dec, ly: distance, radius: starRadius * SOLAR_RADIUS_KM, mass: starMass,
        estimates, imported: true, sourceUrl, retrievedAt, coordinateFrame: 'ICRS',
      };
      systems.push(system);
    }
    const estimates = [];
    const radiusEarth = positive(row.pl_rade, 1.2, 'radius', estimates);
    const massEarth = positive(row.pl_bmasse, radiusEarth ** 2.6, 'mass', estimates);
    const orbitAU = positive(row.pl_orbsmax, 0.1, 'orbit', estimates);
    // Extreme values unsupported by this demonstration are rejected, not
    // silently clamped and presented as observed measurements.
    if (radiusEarth > 100 || massEarth > 100000 || orbitAU > 100000 || !Number.isFinite(massEarth)) continue;
    bodies.push(applyLandingMetadata({
      id: existing?.id || `nasa:${name.toLowerCase()}`, name, archiveName: name,
      system: systemId, au: orbitAU, radius: radiusEarth * EARTH_RADIUS_KM,
      mass: massEarth, parent: null, orbit: 0,
      // Large radius suggests a gas-rich world; it does not directly observe
      // that composition. All other imported surfaces remain unclassified.
      style: radiusEarth > 6 && !estimates.includes('radius') ? 'gas' : 'unknown',
      estimatedType: radiusEarth > 6 && !estimates.includes('radius') ? '按半径推断为气体富集天体，非直接表面观测' : null,
      real: true, imported: true, estimates, surfaceStatus: '表面未测绘；地形为程序化推演',
      sourceUrl, retrievedAt,
    }));
  }
  const usedSystems = systems.filter(s => bodies.some(b => b.system === s.id));
  if (rows.length && !bodies.length) throw new Error('找到的条目缺少有效坐标或不在本演示的 300 光年范围内，暂不能规划航线。');
  return { bodies, systems: usedSystems, sourceUrl };
}

/** Install selected search results and persist {id, system, body} records.
 * Returns actual catalogue objects, not replacement copies of built-ins.
 * The caller restores saved records once at startup with store.restoreCatalog().
 */
export async function addArchiveResults(result, store) {
  if (!result || !Array.isArray(result.bodies) || !Array.isArray(result.systems)) {
    throw new Error('星表结果无效，无法加入目的地。');
  }
  const available = [], systemMapping = new Map();
  // Resolve shared host aliases first, so the sort order of an existing and a
  // newly discovered planet cannot create two entries for the same host star.
  for (const candidate of result.bodies) {
    const existing = CAT.bodies.find(b => b.id === candidate.id) || knownBody(candidate.archiveName || candidate.name);
    if (existing) systemMapping.set(candidate.system, existing.system);
  }
  let added = 0, skipped = 0, saved = Boolean(store?.addCatalog) && store?.storageAvailable !== false;
  for (const candidate of result.bodies) {
    const existing = CAT.bodies.find(b => b.id === candidate.id) || knownBody(candidate.archiveName || candidate.name);
    if (existing) { available.push(existing); skipped++; systemMapping.set(candidate.system, existing.system); continue; }
    const incomingSystem = result.systems.find(s => s.id === candidate.system);
    if (!incomingSystem || !Array.isArray(incomingSystem.xyz) || incomingSystem.xyz.length !== 3 ||
      !incomingSystem.xyz.every(Number.isFinite) || !Number.isFinite(candidate.radius) || candidate.radius <= 0 ||
      !Number.isFinite(candidate.mass) || candidate.mass <= 0 || !Number.isFinite(candidate.au) || candidate.au <= 0) {
      throw new Error('星表结果缺少有效的坐标或物理参数，无法加入目的地。');
    }
    let system = CAT.systems.find(s => s.id === (systemMapping.get(candidate.system) || candidate.system)) ||
      CAT.systems.find(s => nameKey(s.archiveName) === nameKey(incomingSystem.archiveName) && s.archiveName);
    if (!system) { system = incomingSystem; CAT.systems.push(system); }
    systemMapping.set(candidate.system, system.id);
    const celestialBody = applyLandingMetadata({ ...candidate, system: system.id });
    CAT.bodies.push(celestialBody);available.push(celestialBody);added++;
    const persisted = store?.addCatalog
      ? await store.addCatalog({ id: celestialBody.id, system, body: celestialBody })
      : false;
    if (!persisted) saved = false;
  }
  return { bodies: available, added, skipped, saved };
}
