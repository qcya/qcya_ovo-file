// Offline visual/geometry review of the actual runtime ship meshes. No browser
// and no replacement illustration: uses the same software triangle rasterizer.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {createShip,actuateShip} from './ship-model.js';
import {SoftwareRenderer} from './software-renderer.js';
const output=process.argv[2]||fileURLToPath(new URL('../ship-v10-review/',import.meta.url));fs.mkdirSync(output,{recursive:true});
const context=()=>({createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),putImageData(image){this.image=image;},drawImage(){}});
globalThis.document={createElement:()=>({width:0,height:0,getContext(){return this.context??=context();}})};
const ship=createShip(),renderer=new SoftwareRenderer({canvas:{getContext:context}});renderer.width=600;renderer.height=430;renderer.pixelRatio=1.5;
const light=new THREE.Vector3(-.3,.82,.5).normalize(),park={parked:true,liftDeploy:0,liftThrust:0,mainThrust:0,liftVector:0,gearDeploy:1},hover={liftDeploy:1,liftThrust:1,mainThrust:0,liftVector:0,gearDeploy:.8},cruise={liftDeploy:0,liftThrust:0,mainThrust:.6,liftVector:0,gearDeploy:0};
const views=[
 ['parked_front','PARKED / flush forward glazing',[3.4,1.8,4.2],park],
 ['cruise_rear','CRUISE / independent aft engines',[3.4,1.8,-4.2],cruise],
 ['parked_side','SIDE / complete pressure hull',[4.8,.55,.15],park],
 ['cruise_top','TOP / short blended control surfaces',[0,5.1,0],cruise],
 ['hover_belly','HOVER / four open lift bays',[2.8,-3.8,3.7],hover],
 ['cruise_belly','CRUISE / flush bay doors',[2.8,-3.8,3.7],cruise]
];
const manifests=[];
for(const [id,title,position,state]of views){
 actuateShip(ship,state);ship.updateMatrixWorld(true);
 const camera=new THREE.PerspectiveCamera(40,600/430,.01,100);camera.position.set(...position);if(id==='cruise_top')camera.up.set(0,0,-1);camera.lookAt(0,-.03,0);camera.updateMatrixWorld();
 const vp=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),triangles=[];
 ship.traverseVisible(m=>{if(m.isMesh)renderer.collectTriangles(m,vp,camera.position,light,triangles,null,()=>false,camera.matrixWorldInverse);});triangles.sort((a,b)=>b.depth-a.depth);renderer.drawMeshTriangles(triangles);
 fs.writeFileSync(`${output}/${id}.rgba`,renderer.meshImage.data);manifests.push({id,title,width:renderer.meshImage.width,height:renderer.meshImage.height,triangles:triangles.length});
}
const angle=v=>new THREE.Vector3(0,-1,0).applyQuaternion(v.quaternion);
actuateShip(ship,hover);ship.updateMatrixWorld(true);
assert.equal(ship.userData.liftBays.length,4);for(const b of ship.userData.liftBays){assert(b.pivot.visible);assert(b.plume.visible);assert(angle(b.pivot).distanceTo(new THREE.Vector3(0,-1,0))<1e-12);assert(new THREE.Vector3(0,1,0).transformDirection(b.plume.children[0].matrixWorld).distanceTo(new THREE.Vector3(0,-1,0))<1e-12);assert(b.doors.every(d=>!d.mesh.visible));}
actuateShip(ship,{...hover,liftVector:.38});ship.updateMatrixWorld(true);for(const b of ship.userData.liftBays){const d=angle(b.pivot);assert(d.y<-.8&&d.z<-.5);assert(Math.abs(d.dot(new THREE.Vector3(0,-1,0))-Math.cos(.38*Math.PI/2))<1e-12);}
actuateShip(ship,{...hover,liftDeploy:.2});ship.updateMatrixWorld(true);for(const b of ship.userData.liftBays){assert(!b.pivot.visible);assert(!b.plume.visible);assert(b.doors.every(d=>d.mesh.visible));}
actuateShip(ship,cruise);ship.updateMatrixWorld(true);for(const b of ship.userData.liftBays){assert(!b.pivot.visible);assert(!b.plume.visible);assert(b.doors.every(d=>d.mesh.visible));}assert(!ship.userData.landingGear.visible);for(const e of ship.userData.mainEngines){assert(angle(e.pivot).distanceTo(new THREE.Vector3(0,0,-1))<1e-12);assert(new THREE.Vector3(0,1,0).transformDirection(e.plume.children[0].matrixWorld).distanceTo(new THREE.Vector3(0,0,-1))<1e-12);}
actuateShip(ship,park);ship.updateMatrixWorld(true);let minimum=Infinity;ship.userData.landingGear.traverseVisible(m=>{if(m.isMesh){m.geometry.computeBoundingBox();minimum=Math.min(minimum,m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).min.y);}});assert(Math.abs(minimum+ship.userData.groundClearanceUnits)<1e-9);
const hull=ship.children.find(x=>x.userData.structuralHull),pos=hull.geometry.attributes.position,index=hull.geometry.index;let volume=0;for(let i=0;i<index.count;i+=3){const a=new THREE.Vector3().fromBufferAttribute(pos,index.getX(i)),b=new THREE.Vector3().fromBufferAttribute(pos,index.getX(i+1)),c=new THREE.Vector3().fromBufferAttribute(pos,index.getX(i+2));volume+=a.dot(b.cross(c))/6;}assert(volume>1);
const edges=new Map();for(let i=0;i<index.count;i+=3)for(let j=0;j<3;j++){const a=index.getX(i+j),b=index.getX(i+(j+1)%3),key=a<b?`${a}/${b}`:`${b}/${a}`;edges.set(key,(edges.get(key)||0)+1);}assert([...edges.values()].every(n=>n===2),'pressure hull must be a closed two-face-per-edge surface');
const counts={};for(const [name,state]of Object.entries({parked:park,hover,cruise})){actuateShip(ship,state);let n=0;ship.traverseVisible(m=>{if(m.isMesh)n+=(m.geometry.index?.count||m.geometry.attributes.position.count)/3;});counts[name]=n;assert(n<5000);}
fs.writeFileSync(`${output}/manifest.json`,JSON.stringify(manifests,null,2));const report={checks:'passed',metrics:ship.userData.geometryMetrics,triangles:counts,hullVolume:volume,forward:'+Z',up:'+Y',hoverExhaust:[0,-1,0],mainExhaust:[0,0,-1],maxLiftAngleDeg:35};fs.writeFileSync(`${output}/validation.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
