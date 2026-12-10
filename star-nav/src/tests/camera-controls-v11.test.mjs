import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build as bundle} from 'esbuild';
import * as THREE from 'three';
import {attachFlightControls} from '../flight-controls.js';
import {UniverseMap} from '../universe-map.js';

// The real renderer imports its Earth bitmap. Bundle that asset for this
// headless test; no renderer methods are replaced by a mock implementation.
const compiled=await bundle({entryPoints:[fileURLToPath(new URL('../renderer.js',import.meta.url))],bundle:true,write:false,format:'esm',platform:'node',loader:{'.jpg':'dataurl'},logLevel:'silent'});
const {PlanetRenderer}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));

class CanvasEvents{
 constructor(){this.listeners=new Map();this.clientWidth=1200;this.clientHeight=800;this.width=1200;this.height=800;}
 addEventListener(name,callback){if(!this.listeners.has(name))this.listeners.set(name,[]);this.listeners.get(name).push(callback);}
 setPointerCapture(){}
 getBoundingClientRect(){return{left:0,top:0,width:1200,height:800};}
 emit(name,values={}){const e={pointerId:1,pointerType:'mouse',button:0,clientX:400,clientY:300,preventDefault(){},...values};for(const fn of this.listeners.get(name)||[])fn(e);}
}
const event=values=>({pointerId:1,pointerType:'mouse',button:0,clientX:400,clientY:300,preventDefault(){},...values});
const pose=distance=>({cameraOffset:new THREE.Vector3(0,0,distance),target:new THREE.Vector3(),up:new THREE.Vector3(0,1,0),dist:distance});
function flightRig(distance=100){
 const canvas=new CanvasEvents(),renderer=Object.create(PlanetRenderer.prototype);renderer.canvas=canvas;renderer.width=1200;renderer.height=800;renderer.camera=new THREE.PerspectiveCamera(47,1.5,.001,1e12);renderer.resetView();renderer.applyUserView(pose(distance));
 const reset=attachFlightControls(canvas,renderer);return{canvas,renderer,reset,read:()=>renderer.applyUserView(pose(distance))};
}
function mapRig(span=1000){
 const m=Object.create(UniverseMap.prototype);Object.assign(m,{canvas:new CanvasEvents(),pointers:new Map(),center:[26000,0,0],offset:[0,0,0],span,yaw:0,elevation:.7,rotateMode:false,selection:{type:'region',id:'near'},selectedSystem:'sol',layers:new Set(['planet']),searchResults:{hidden:true},visible:false,hits:[],images:new Map()});
 // Isolate actual gesture/projection logic from DOM card drawing and RAF.
 m.viewSize=()=>800;m.screenCenter=()=>[600,400];m.invalidate=()=>{};m.updateCard=()=>{};m.asset=()=>null;return m;
}
function dragMap(m,button,dx,dy,extra={}){m.pointerDown(event({button,...extra}));m.pointerMove(event({button,clientX:400+dx,clientY:300+dy,...extra}));m.pointerUp(event({button,clientX:400+dx,clientY:300+dy,...extra}));}
function dragFlight(r,button,dx,dy){r.canvas.emit('pointerdown',{button});r.canvas.emit('pointermove',{button,clientX:400+dx,clientY:300+dy});r.canvas.emit('pointerup',{button,clientX:400+dx,clientY:300+dy});}

test('flight: an upward right-button drag lowers the actual third-person camera',()=>{
 const r=flightRig();dragFlight(r,2,0,-40);const after=r.read();assert.ok(after.cameraOffset.y<0,'upward mouse movement must orbit below the previous camera height');assert.deepEqual(after.target.toArray(),[0,0,0]);
});
test('flight: left-button drags do not rotate or pan',()=>{
 const r=flightRig();dragFlight(r,0,70,-40);const after=r.read();assert.deepEqual(after.cameraOffset.toArray(),[0,0,100]);assert.deepEqual(after.target.toArray(),[0,0,0]);
});
test('flight: middle drag moves the observation center without changing viewing direction',()=>{
 const r=flightRig();dragFlight(r,1,20,10);const after=r.read();assert.ok(after.target.x<0,'grab panning moves the viewed scene right with the pointer');assert.ok(after.target.y>0);assert.ok(after.cameraOffset.clone().sub(after.target).distanceTo(new THREE.Vector3(0,0,100))<1e-9);
});
test('flight: equal pixel pans cover more world distance when zoomed farther out',()=>{
 const near=flightRig(100),far=flightRig(1000);dragFlight(near,1,20,0);dragFlight(far,1,20,0);const a=near.read().target.length(),b=far.read().target.length();assert.ok(a>0);assert.ok(Math.abs(b/a-10)<1e-9);
});
test('flight: zoom after panning preserves the chosen observation center',()=>{
 const r=flightRig();dragFlight(r,1,20,10);const before=r.read().target.clone();assert.ok(before.length()>0);r.canvas.emit('wheel',{deltaY:80});const after=r.read();assert.ok(after.target.distanceTo(before)<1e-9);assert.ok(after.cameraOffset.distanceTo(after.target)>100);r.reset();assert.deepEqual(r.read().target.toArray(),[0,0,0]);
});
test('map: upward right-button drag lowers the camera while leaving its focus fixed',()=>{
 const m=mapRig(),before=m.basis().front[2];dragMap(m,2,0,-40);assert.ok(m.basis().front[2]<before);assert.deepEqual(m.center,[26000,0,0]);assert.deepEqual(m.offset,[0,0,0]);
});
test('map: rightward dragging turns the view right using the flight camera convention',()=>{
 const m=mapRig();dragMap(m,2,40,0);assert.ok(m.basis().front[0]<0,'the orbiting camera moves left so its look direction turns right');assert.equal(m.elevation,.7);
});
test('map: dragging at a pole stops at that pole instead of reversing direction',()=>{
 const top=mapRig();top.elevation=Math.PI/2;dragMap(top,2,0,20);assert.ok(Math.abs(top.basis().front[2]-1)<1e-12);
 const bottom=mapRig();bottom.elevation=-Math.PI/2;dragMap(bottom,2,0,-20);assert.ok(Math.abs(bottom.basis().front[2]+1)<1e-12);
});
test('map: left dragging never pans, even with the touch rotation toggle enabled',()=>{
 const m=mapRig();m.rotateMode=true;dragMap(m,0,40,30);assert.deepEqual(m.center,[26000,0,0]);assert.deepEqual(m.offset,[0,0,0]);assert.equal(m.yaw,0);assert.equal(m.elevation,.7);
});
test('map: a left click still selects a real celestial body',()=>{
 const m=mapRig();m.hits=[{type:'body',id:'earth',x:400,y:300,r:15,priority:0}];dragMap(m,0,0,0);assert.deepEqual(m.selection,{type:'body',id:'earth'});assert.equal(m.selectedSystem,'sol');
});
test('map: middle drag pans at the current map scale without selecting an object',()=>{
 const close=mapRig(100),far=mapRig(1000);dragMap(close,1,80,0);dragMap(far,1,80,0);assert.ok(Math.abs(close.offset[0]+10)<1e-12);assert.ok(Math.abs(far.offset[0]+100)<1e-12);assert.equal(close.yaw,0);assert.deepEqual(close.selection,{type:'region',id:'near'});
});
test('map: zooming after middle panning keeps the translated center',()=>{
 const m=mapRig();dragMap(m,1,80,40);assert.ok(m.offset.some(x=>x!==0));const center=m.centerPoint();m.zoomAt(.5);assert.deepEqual(m.anim.to,center);assert.equal(m.anim.next,500);
});
test('map: a canceled drag cannot keep moving the camera',()=>{
 const m=mapRig();m.pointerDown(event({button:1}));assert.equal(typeof m.pointerCancel,'function');m.pointerCancel(event({button:1}));m.pointerMove(event({button:1,clientX:600}));assert.deepEqual(m.offset,[0,0,0]);
});
test('map: touch dragging and pinch gestures remain available',()=>{
 const m=mapRig();dragMap(m,0,80,0,{pointerType:'touch'});assert.ok(m.offset[0]<0);m.offset=[0,0,0];m.pointerDown(event({pointerType:'touch',pointerId:1,clientX:400,clientY:400}));m.pointerDown(event({pointerType:'touch',pointerId:2,clientX:800,clientY:400}));m.pointerMove(event({pointerType:'touch',pointerId:2,clientX:1000,clientY:400}));assert.ok(m.span<1000);assert.ok(m.span>0);
});
