import assert from 'node:assert/strict';
import * as THREE from 'three';
import {build as bundle} from 'esbuild';
import {SoftwareRenderer} from '../software-renderer.js';
import {body} from '../engine.js';
import {makeRecipe} from '../planet-store.js';
const surface=await import('../surface-base.js').catch(()=>({}));
assert.equal(typeof surface.createContinuousSphereGeometry,'function','continuous curved ground is required instead of a finite rectangular patch');
const {createContinuousSphereGeometry,createSurfaceBase,surfaceDetailWeight,saturnRingProfile,intersectRing,intersectSurface,shapeQuadric,BASE_ORIGIN_OFFSET_KM}=surface;
const pole=new THREE.Vector3(0,1,0);
for(const radius of [.245,1737.4,6371]){
 const geometry=createContinuousSphereGeometry(radius,pole),position=geometry.attributes.position;
 let worstRadius=0,lowest=1,nearVertices=0;
 for(let i=0;i<position.count;i++){
  const point=new THREE.Vector3().fromBufferAttribute(position,i);
  worstRadius=Math.max(worstRadius,Math.abs(point.length()-1));lowest=Math.min(lowest,point.y);
  if(point.distanceTo(pole)*radius<.5)nearVertices++;
 }
 assert.ok(worstRadius<1e-6,'all surface samples lie on the same complete sphere');
 assert.ok(lowest<-.99999,'the ground continues through the opposite hemisphere');
 assert.ok(nearVertices>500,'landing region has dense geometry rather than kilometre-wide facets');
 const edgeCounts=new Map(),index=geometry.index;
 const canonical=i=>{const v=new THREE.Vector3().fromBufferAttribute(position,i);return v.toArray().map(n=>Math.round(n*1e7)).join(',');};
 for(let i=0;i<index.count;i+=3){const q=[index.getX(i),index.getX(i+1),index.getX(i+2)].map(canonical);for(let j=0;j<3;j++){const a=q[j],b=q[(j+1)%3];if(a===b)continue;const k=[a,b].sort().join('|');edgeCounts.set(k,(edgeCounts.get(k)||0)+1);}}
 assert.equal([...edgeCounts.values()].filter(n=>n===1).length,0,'sphere has no exposed border');
 for(let i=0;i<index.count;i+=93){
  const a=new THREE.Vector3().fromBufferAttribute(position,index.getX(i)),b=new THREE.Vector3().fromBufferAttribute(position,index.getX(i+1)),c=new THREE.Vector3().fromBufferAttribute(position,index.getX(i+2));
  assert.ok(b.sub(a).cross(c.sub(a)).dot(a)>=-1e-12,'surface faces point outwards and survive back-face culling');
 }
}
for(const distance of [.16,.4,2,10,42,80]){
 const a=surfaceDetailWeight(distance-1e-5,20),b=surfaceDetailWeight(distance+1e-5,20);
 assert.ok(Math.abs(a-b)<1e-5,'near and global colour mix has no boundary seam');
}
assert.ok(surfaceDetailWeight(0,20)>.99);
assert.ok(surfaceDetailWeight(200,20)<.001);
for(const body of [{id:'earth',radius:6371,style:'earth',system:'sol',real:true},{id:'moon',radius:1737.4,style:'rock',system:'sol',real:true}]){
 const a=createSurfaceBase(body),b=createSurfaceBase(body);
 assert.deepEqual(a.userData.layout,b.userData.layout,'bases are fixed per world');
 assert.ok(a.userData.layout.some(q=>q.kind==='tower'),'bases include a radio tower');
 assert.ok(a.userData.layout.some(q=>q.kind==='habitat'),'bases include habitat buildings');
 for(const q of a.userData.layout)assert.ok(Math.abs(q.x)>.12||q.z<-.2,'the forward launch corridor remains clear');
}
assert.equal(saturnRingProfile(1.1).alpha,0);
assert.ok(saturnRingProfile(1.7).alpha>.5);
assert.ok(saturnRingProfile(1.99).alpha<.06,'Cassini division remains a true gap');
const ring={center:new THREE.Vector3(),normal:new THREE.Vector3(0,1,0),radius:1};
assert.equal(intersectRing(new THREE.Vector3(0,3,0),new THREE.Vector3(0,-1,0),ring),null,'no ring in the inner hole');
assert.ok(intersectRing(new THREE.Vector3(1.7,3,0),new THREE.Vector3(0,-1,0),ring).distance===3);
assert.equal(intersectRing(new THREE.Vector3(1.7,3,0),new THREE.Vector3(1,0,0),ring),null);

// Exercise the actual CPU rasterizer. Near rings cover the globe; far rings
// are hidden by it. The Cassini division survives projection and sampling.
const raster=Object.create(SoftwareRenderer.prototype);
raster.buffer={width:0,height:0};raster.context={drawImage(){}};raster.bufferContext={createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(){}};
const camera=new THREE.PerspectiveCamera(50,1.6,.001,100);camera.updateMatrixWorld();
const field={width:2,height:2,data:new Float32Array(4).fill(.5)},center=new THREE.Vector3(0,0,-5);
const sphere={center,radius:1,radiusKm:60268,rotationInv:new THREE.Quaternion(),pixels:null,fields:{terrain:field,weather:field},cloudCover:0,ground:null,a:[90,80,60],b:[210,190,150],type:2,earth:0,light:new THREE.Vector3(0,0,1)};
raster.drawPlanets([sphere],camera,new THREE.Matrix4(),800,500,[0,0,0]);
const actualRing={center,radius:1,normal:new THREE.Vector3(0,Math.sqrt(3)/2,.5),light:new THREE.Vector3(0,0,1)};
raster.drawRings([actualRing],[sphere],camera,800,500);
const alphaAt=point=>{const q=point.clone().project(camera),x=Math.floor((q.x*.5+.5)*raster.buffer.width),y=Math.floor((.5-q.y*.5)*raster.buffer.height);return raster.planetImage.data[(y*raster.buffer.width+x)*4+3]};
assert.equal(alphaAt(new THREE.Vector3(0,.65,-5-Math.sqrt(3)*.65)),0,'far ring is hidden by the nearer planet surface');
assert.ok(alphaAt(new THREE.Vector3(0,-.65,-5+Math.sqrt(3)*.65))>35,'near ring stays visible in front of the planet');
assert.ok(alphaAt(new THREE.Vector3(1.7,0,-5))>120,'B ring is visible');
assert.ok(alphaAt(new THREE.Vector3(1.99,0,-5))<25,'Cassini division remains open in Canvas');

const ellipsoid={...sphere,shape:{axes:[.9,1,.82],right:new THREE.Vector3(1,0,0),radial:new THREE.Vector3(0,1,0),tangent:new THREE.Vector3(0,0,1)}};
raster.drawPlanets([ellipsoid],camera,new THREE.Matrix4(),800,500,[0,0,0]);
let ellipseArea=0;for(let i=3;i<raster.planetImage.data.length;i+=4)ellipseArea+=raster.planetImage.data[i]/255;
const focal=raster.buffer.height/(2*Math.tan(25*Math.PI/180)),expectedEllipseArea=Math.PI*.9/(25-.82*.82)*focal*focal;
assert.ok(Math.abs(ellipseArea/expectedEllipseArea-1)<.01,'the actual Canvas silhouette follows the same ellipsoid, not its bounding sphere');

// Ensure the production renderer gates actual geometry by evidence, including
// a gas giant and an exoplanet whose radius alone could look terrestrial.
const compiled=await bundle({entryPoints:[new URL('../renderer.js',import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'node',loader:{'.jpg':'dataurl'}});
const {PlanetRenderer}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const renderer=Object.create(PlanetRenderer.prototype);Object.assign(renderer,{recipes:new Map(),planets:new Map(),scene:new THREE.Scene(),earthMap:new THREE.Texture(),jupiterMap:new THREE.Texture(),saturnMap:new THREE.Texture(),stellarSurfaces:new Map()});
for(const id of ['earth','moon','jupiter','saturn','proxb']){
 const p=renderer.ensurePlanet(body(id)),solid=['earth','moon'].includes(id);
 assert.equal(p.port.children.length>0,solid,id+' base follows the landing policy');
 assert.equal(p.material.uniforms.uSurfaceEnabled.value,solid?1:0,id+' local ground follows the landing policy');
 assert.equal(p.terrain,undefined,'there is no independent finite terrain mesh');
 if(solid)assert.equal(p.globe.geometry.userData.closedSphere,true);
}
const star=renderer.stellarSurface({id:'sol',radius:696340});assert.equal(star.material.uniforms.uType.value,5);assert.equal(star.material.uniforms.uSurfaceEnabled.value,0);
let worstBaseGapMetres=0;
for(const id of ['bennu','asteroid_99942','moon']){
 const p=renderer.ensurePlanet(body(id)),R=p.body.radius;
 p.globe.scale.setScalar(R);p.port.position.copy(p.radial).multiplyScalar(R+BASE_ORIGIN_OFFSET_KM);p.group.updateMatrixWorld(true);
 const sample=point=>{const direction=point.clone().normalize(),origin=direction.clone().multiplyScalar(R*2),ray=direction.clone().negate(),hit=new THREE.Raycaster(origin,ray).intersectObject(p.globe)[0],analytic=intersectSurface(origin,ray,new THREE.Vector3(),R,p.surface);assert.ok(hit);assert.ok(analytic>0);return{mesh:hit.point.length(),canvas:R*2-analytic};};
 const port=p.radial.clone().multiplyScalar(R),surfaceAtPort=sample(port);
 assert.ok(Math.abs(surfaceAtPort.mesh-R)<.0005,id+' engine launch point remains on the mesh surface');
 assert.ok(Math.abs(surfaceAtPort.canvas-R)<1e-8,id+' Canvas launch point agrees with engine radius');
 assert.equal(p.port.userData.deckHeightKm,.015,'pad deck agrees with the renderer ship-foot clearance');
 for(const building of p.port.children.filter(x=>x.userData.baseStructure)){
  const point=building.getWorldPosition(new THREE.Vector3()),ground=sample(point),gap=Math.abs(point.length()-ground.mesh);worstBaseGapMetres=Math.max(worstBaseGapMetres,gap*1000);
  assert.ok(gap<.0005,id+' building anchor must meet the actual WebGL surface');
  assert.ok(Math.abs(point.length()-ground.canvas)<1e-8,id+' building anchor must meet the same Canvas surface');
  const Q=shapeQuadric(p.surface.axes,p.surface.right,p.surface.radial,p.surface.tangent),normal=new THREE.Vector3(Q[0]*point.x+Q[1]*point.y+Q[2]*point.z,Q[1]*point.x+Q[3]*point.y+Q[4]*point.z,Q[2]*point.x+Q[4]*point.y+Q[5]*point.z).normalize();
  assert.ok(new THREE.Vector3(0,1,0).applyQuaternion(building.getWorldQuaternion(new THREE.Quaternion())).dot(normal)>.99999,'building bases follow the real local surface normal');
 }
 const pad=p.port.children.find(x=>x.userData.landingDeck),bottom=pad.position.y-pad.geometry.parameters.height/2,radius=pad.geometry.parameters.radiusBottom;
 for(const [x,z] of [[radius,0],[-radius,0],[0,radius],[0,-radius]]){const foot=new THREE.Vector3(x,bottom,z).applyMatrix4(p.port.matrixWorld),ground=sample(foot);assert.ok(foot.length()<ground.canvas,id+' pad foundation extends into the curved surface at every edge');}
}
const saturn=renderer.planets.get('saturn'),north=new THREE.Vector3(0,1,0).applyQuaternion(saturn.globe.quaternion),ringAxis=new THREE.Vector3(0,0,1).applyQuaternion(saturn.rings.quaternion);
assert.ok(north.dot(ringAxis)>.999999,'Saturn ring plane is exactly the globe equator');
assert.equal(saturn.material.uniforms.uMap.value,renderer.saturnMap,'Saturn uses its NASA model texture');
renderer.setRecipe('saturn',{...makeRecipe(body('saturn')),texture:{width:1,height:1,data:new Uint8Array([255,0,0,255])}});
assert.equal(saturn.material.uniforms.uMap.value,renderer.saturnMap,'old cached procedural cloud maps cannot restore the woodgrain appearance');
assert.equal(saturn.material.uniforms.uType.value,6,'Saturn mapped color bypasses the extra high-contrast noise layer');
assert.match(makeRecipe(body('saturn')).cacheKey,/@vtad-1$/,'only Saturn metadata gets the new appearance cache key');
assert.equal(makeRecipe(body('earth')).cacheKey,'earth@surface-2@catalog-v11','other cached worlds remain valid');
console.log(JSON.stringify({passed:true,continuousSpheres:3,noExposedEdges:true,outwardFaces:true,fixedBases:2,ringGap:true,canvasRingOcclusion:true,landingGeometryCases:5,stellarSphere:true,ellipsoidAreaError:Math.abs(ellipseArea/expectedEllipseArea-1),anchoredWorlds:3,worstBaseGapMetres,saturnEquatorAligned:true,saturnModelTexture:true,staleSaturnTextureIgnored:true}));
