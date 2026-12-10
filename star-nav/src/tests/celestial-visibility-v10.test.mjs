import assert from 'node:assert/strict';
import * as THREE from 'three';
import {isPointOccluded,isPointInFrontOfCamera} from '../celestial-occlusion.js';
import {SoftwareRenderer,sphereEdgeCoverage} from '../software-renderer.js';
import {shipActuation} from '../flight-actuation.js';
import {body,build,state} from '../engine.js';

const point=(x,y,z)=>({x,y,z}),camera=point(0,0,0);
const earth={id:'earth',center:point(0,0,-5),radius:1};
assert.equal(isPointOccluded(camera,point(0,0,-20),[earth]),true,'a label behind the planet is hidden');
assert.equal(isPointOccluded(camera,point(0,0,-3),[earth]),false,'a foreground destination remains visible');
assert.equal(isPointOccluded(camera,point(10,0,-20),[earth]),false,'an off-limb destination remains visible');
assert.equal(isPointOccluded(camera,earth.center,[earth],'earth'),false,'a body cannot occlude its own symbol');
assert.equal(isPointOccluded(camera,point(0,0,-20),[earth],'moon'),true,'own-body exclusion does not remove foreground occluders');
assert.equal(isPointOccluded(camera,point(0,0,20),[earth]),false,'a sphere behind the observer cannot hide a destination');
assert.equal(isPointOccluded(camera,point(0,0,-4),[earth]),false,'a point on the near surface remains visible');
assert.equal(isPointOccluded(camera,point(0,0,-4.01),[earth]),true);

// With this required astronomical depth range, points on both sides of the
// observer round to projected z=1. Reject the back hemisphere in view space.
const deepCamera=new THREE.PerspectiveCamera(47,1363/936,1e-6,1e14);deepCamera.updateMatrixWorld();
for(const distance of [4.625928675156664e12,3.2986234027488746e13]){
 const behind=new THREE.Vector3(0,0,distance),ahead=new THREE.Vector3(0,0,-distance);
 assert.equal(behind.clone().project(deepCamera).z,1,'reproduce the far-depth rounding defect');
 assert.equal(isPointInFrontOfCamera(behind,deepCamera.matrixWorldInverse,deepCamera.near),false);
 assert.equal(isPointInFrontOfCamera(ahead,deepCamera.matrixWorldInverse,deepCamera.near),true);
}

const step=.002,tangent=1/Math.sqrt(24);
const cover=x=>sphereEdgeCoverage(0,0,-5,24,x,0,step,-step);
assert.ok(Math.abs(cover(tangent)-.5)<1e-9,'the analytic limb has half pixel coverage');
assert.ok(cover(tangent-step*.25)>.74&&cover(tangent-step*.25)<.76);
assert.ok(cover(tangent+step*.25)>.24&&cover(tangent+step*.25)<.26);
assert.equal(cover(0),1);assert.equal(cover(tangent+step*2),0);

// Exercise the actual 256 px software planet buffer. Fractional edge coverage
// must be written to its alpha channel, with no higher full-frame resolution.
const raster=Object.create(SoftwareRenderer.prototype);
raster.buffer={width:0,height:0};raster.context={drawImage(){}};
raster.bufferContext={createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(){}};
const view=new THREE.PerspectiveCamera(50,1280/800,.00001,100);view.updateMatrixWorld();
const field={width:2,height:2,data:new Float32Array(4).fill(.5)};
const sphere={id:'earth',center:new THREE.Vector3(0,0,-5),radius:1,radiusKm:6371,rotationInv:new THREE.Quaternion(),pixels:null,fields:{terrain:field,weather:field},cloudCover:0,ground:null,a:[40,110,150],b:[90,130,50],type:0,earth:1,light:new THREE.Vector3(.3,.5,1).normalize()};
const draw=()=>raster.drawPlanets([sphere],view,new THREE.Matrix4(),1280,800,[3,11,22]);
draw();
const alpha=[];let area=0;
for(let i=3;i<raster.planetImage.data.length;i+=4){const a=raster.planetImage.data[i];area+=a/255;if(a>0&&a<255)alpha.push(a);}
const radius=raster.buffer.height/(2*Math.tan(25*Math.PI/180))*tangent,expectedArea=Math.PI*radius*radius;
assert.equal(raster.buffer.width,256);assert.equal(raster.buffer.height,160);
assert.ok(alpha.length>100,'the limb must contain fractional coverage samples');
assert.ok(new Set(alpha).size>15,'coverage must be continuous, not a binary hit mask');
assert.ok(Math.abs(area/expectedArea-1)<.01,'coverage should preserve projected sphere area');
const times=[];for(let i=0;i<25;i++){const start=performance.now();draw();times.push(performance.now()-start);}times.sort((a,b)=>a-b);

const mission=build(body('earth'),body('proxb'));
let coasts=0,poweredDeparture=0,arrivalBrake=0;
for(const stage of mission.stages.filter(s=>s.kind==='near')){
 const coasting=stage.arr?stage.phaseIndex===2:stage.phaseIndex===1;
 const n=state(mission,stage.v0+stage.preview*.5);assert.equal(n.s,stage);
 const f=(stage.arr?stage.nearStart-n.dt:stage.nearStart+n.dt)/stage.track.cuts[1];
 const a=shipActuation({near:true,ascentFraction:f,arriving:!!stage.arr,coasting});
 if(coasting){coasts++;assert.equal(a.mainThrust,0);assert.equal(a.liftThrust,0);assert.equal(a.thrust,false);assert.equal(a.brake,false);}
 if(!stage.arr&&stage.phaseIndex===2){poweredDeparture++;assert.equal(a.mainThrust,1);}
 if(stage.arr&&stage.phaseIndex===1){arrivalBrake++;assert.equal(a.brake,true);}
}
assert.equal(coasts,2);assert.equal(poweredDeparture,1);assert.equal(arrivalBrake,1);
console.log(JSON.stringify({passed:true,occlusionCases:8,backHemisphereRoundingCases:2,coastingPhases:coasts,departureBurnPreserved:true,arrivalBrakingPreserved:true,planetBuffer:[raster.buffer.width,raster.buffer.height],fractionalLimbPixels:alpha.length,coverageLevels:new Set(alpha).size,projectedAreaError:Math.abs(area/expectedArea-1),hotPlanetMedianMs:times[12]},null,2));
