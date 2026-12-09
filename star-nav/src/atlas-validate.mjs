/** Reproducible offline checks for catalogue separation, precision and atlas art. */
import assert from 'node:assert/strict';
import {readFileSync, statSync, writeFileSync} from 'node:fs';
import {ATLAS_DATA} from './atlas-catalog.js';
import {ATLAS_ASSETS} from './atlas-assets.js';
import {UniverseMap, MAP_GALAXIES, galacticPosition, systemMapPosition} from './universe-map.js';
import {CAT, LY, pos, sys, body} from './engine.js';

const report={version:ATLAS_ASSETS.version,passed:false,catalog:{},projection:{},precision:[],wholeObject:[],assets:{},limits:[]};
const unique=arr=>new Set(arr.map(v=>v.id)).size===arr.length;
assert(unique(ATLAS_DATA.stars));assert(unique(MAP_GALAXIES));
assert(ATLAS_DATA.stars.length>2000&&MAP_GALAXIES.length>20);
assert(ATLAS_DATA.stars.every(s=>s.xyz.length===3&&s.xyz.every(Number.isFinite)&&s.radius>0));
assert(MAP_GALAXIES.every(g=>g.position.every(Number.isFinite)&&g.radius>0));
assert(!ATLAS_DATA.galaxies.some(g=>['Segue 3','Bol520','Willman1'].includes(g.catalogName)));
// The navigation catalogue remains the separate, much smaller source of routes.
assert(CAT.systems.length<ATLAS_DATA.stars.length);
assert(CAT.bodies.every(b=>ATLAS_ASSETS.assets['body:'+b.id]));
report.catalog={hygStarEntries:ATLAS_DATA.stars.length,routeSystems:CAT.systems.length,routeBodies:CAT.bodies.length,externalGalaxies:MAP_GALAXIES.length-1,galaxiesIncludingMilkyWay:MAP_GALAXIES.length};

// The ICRS unit vector for Galactic l=90 must project toward -Y in our
// north-pole, Sun-on-right convention. This guards against single-axis mirroring.
const l90=[.4941094278755837,-.4448296299600112,.7469822444972189];
const projected=galacticPosition(l90);
assert(Math.abs(projected[0]-26000)<1e-8&&Math.abs(projected[1]+1)<1e-10&&Math.abs(projected[2])<1e-10);
report.projection.galacticLongitude90Vector=projected;
for(const [w,h] of [[390,844],[520,900],[384,680]]){
 const top=198,bottom=h-275,span=6400000,center=[350000,-450000];
 const visible=MAP_GALAXIES.filter(g=>{const x=w/2+(g.position[0]-center[0])*w/span,y=(top+bottom)/2-(g.position[1]-center[1])*w/span,r=Math.max(9,g.radius*w/span);return x+r>=0&&x-r<=w&&y+r>=top&&y-r<=bottom});
 assert(visible.length>=15);
 (report.projection.neighborWindows??=[]).push({width:w,height:h,visible:visible.length});
}

for(const id of ['earth','moon','jupiter','saturn','ceres','bennu']){
 const b=body(id);assert(b);
 const map=Object.create(UniverseMap.prototype);map.w=520;map.h=900;map.header={offsetHeight:168};map.bottom={offsetHeight:240};
 map.center=systemMapPosition(sys(b.system)).slice(0,2);map.offset=pos(b).slice(0,2).map(v=>v/LY);map.span=map.objectSpan(b.radius,'body:'+b.id);
 const p={high:map.center,low:map.offset},center=map.project(p),expectedCenter=map.screenCenter();
 assert(Math.abs(center[0]-expectedCenter[0])<1e-9&&Math.abs(center[1]-expectedCenter[1])<1e-9);
 const q={high:map.center,low:[map.offset[0]+.001/LY,map.offset[1]]};
 const delta=map.project(q)[0]-center[0],expected=.001/LY*map.w/map.span,error=Math.abs(delta/expected-1);
 assert(error<.0001,'1-metre local position precision degraded: '+id);
 report.precision.push({id,oneMetrePixels:delta,relativeError:error});
 const frameDiameter=b.radius/LY*map.w/map.span/(ATLAS_ASSETS.assets['body:'+id].diskFraction)*2,usable=Math.min(map.w,map.opening().bottom-map.opening().top);
 assert(frameDiameter<=usable*.97,'Whole sphere / rings clipped: '+id);
 report.wholeObject.push({id,fullAssetDiameterPixels:frameDiameter,availablePixels:usable,ratio:frameDiameter/usable});
}

let totalBytes=0;
for(const [id,a]of Object.entries(ATLAS_ASSETS.assets)){
 const path=new URL('./assets/atlas/'+a.file,import.meta.url),buf=readFileSync(path);totalBytes+=statSync(path).size;
 assert(buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP');
 if(buf.toString('ascii',12,16)==='VP8X'){
  const w=buf.readUIntLE(24,3)+1,h=buf.readUIntLE(27,3)+1;
  assert(w===h);if(id.startsWith('body:')||id.startsWith('star:'))assert(w===512);
 }
 if(a.diskFraction)assert(a.diskFraction>0&&a.diskFraction<=1);
}
assert(totalBytes<8e6);report.assets={images:Object.keys(ATLAS_ASSETS.assets).length,totalBytes,staticPreRendered:true,versionedCacheURL:true};
report.limits=['Catalog snapshot positions, not a live ephemeris.','Catalog galactic-plane projection omits height on the 2D map.','Distant markers have a readable minimum size; only close whole-object disks use physical radius.','Galaxy density, star surfaces and unmapped planetary terrain are illustrative.','HYG display radii use luminosity/spectral estimates; composite systems are approximate.','Browser interaction and visible appearance require the separate live UI review.'];
report.passed=true;
writeFileSync(new URL('./atlas-validation.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,catalog:report.catalog,neighborWindows:report.projection.neighborWindows,assets:report.assets},null,2));
