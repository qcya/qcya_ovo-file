/** Shared, presentation-only names and IAU solar-system categories.
 * Identifiers and navigation data are never rewritten by this module.
 */
export const SOLAR_PLANET_IDS = Object.freeze(['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune']);
export const SOLAR_DWARF_IDS = Object.freeze(['ceres','pluto','haumea','makemake','eris']);
const PLANETS=new Set(SOLAR_PLANET_IDS),DWARFS=new Set(SOLAR_DWARF_IDS);
export const BODY_CATEGORIES=Object.freeze([
 {id:'planet',label:'八大行星'},
 {id:'dwarf',label:'矮行星'},
 {id:'moon',label:'天然卫星'},
 {id:'asteroid',label:'小行星'},
 {id:'exoplanet',label:'系外行星'},
 {id:'fictional',label:'架空天体'}
]);
export const BODY_CATEGORY_LABELS=Object.freeze(Object.fromEntries(BODY_CATEGORIES.map(c=>[c.id,c.label])));
const SYSTEM_NAMES={sol:'太阳系',proxima:'比邻星系',ross128:'罗斯 128 恒星系',trappist:'TRAPPIST-1 恒星系',gj436:'GJ 436 恒星系','55cnc':'巨蟹座 55 恒星系',lhs1140:'LHS 1140 恒星系',hd189:'HD 189733 恒星系',dx:'DX3906'};
const clean=s=>String(s||'').replace(/（[^）]*）|\s*\([^)]*\)/g,'').trim();
export function displaySystemName(s){return SYSTEM_NAMES[typeof s==='string'?s:s?.id]||clean(typeof s==='string'?s:s?.name);}
export function displayBodyName(b){const n=typeof b==='string'?b:b?.name;return clean(n).replace(/^55 Cancri\s*/,'巨蟹座 55 ').replace(/^Ross\s*/,'罗斯 ');}
/** Search labels retain catalogue names and permanent numbers even when the
 * visible label uses an authoritative Chinese name. */
export function bodySearchText(b){return [displayBodyName(b),b?.name,b?.archiveName,b?.id,b?.number,b?.sourceCode,...(Array.isArray(b?.aliases)?b.aliases:[])].filter(Boolean).join(' ').normalize('NFKD').toLowerCase();}
export function displayStarName(s){return s?.id==='sol'?'太阳':displaySystemName(s).replace(/恒星系|星系|系$/g,'').trim();}
export function bodyCategory(b){if(b?.real===false)return'fictional';if(b?.parent)return'moon';if(b?.system!=='sol')return'exoplanet';if(PLANETS.has(b.id))return'planet';if(DWARFS.has(b.id))return'dwarf';return'asteroid';}
export function bodyType(b){const cat=bodyCategory(b);if(cat==='planet'){if(['jupiter','saturn'].includes(b.id))return'气态巨行星';if(['uranus','neptune'].includes(b.id))return'冰巨行星';return'岩石行星';}return BODY_CATEGORY_LABELS[cat]||'天体';}
export const NAME_SOURCES=[['香港太空馆 · 亮星中英对照表','https://hk.space.museum/sc/web/spm/resources/teachers-corner/constellations-and-myths/glossary-of-bright-stars.html'],['NASA · 太阳系行星','https://science.nasa.gov/solar-system/planets/'],['NASA · 矮行星','https://science.nasa.gov/dwarf-planets/'],['国家天文科学数据中心 · 小行星中英名','https://nadc.china-vo.org/res/r80032/?lang=zh_CN'],['JPL · 天然卫星平均轨道根数','https://ssd.jpl.nasa.gov/sats/elem/'],['JPL · 天然卫星物理参数','https://ssd.jpl.nasa.gov/sats/phys_par/']];
