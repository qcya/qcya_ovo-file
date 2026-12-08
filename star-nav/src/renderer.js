import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { CAT, pos, sys, gas, LY, AU, near } from './engine.js';
import earthImage from './assets/earth.jpg';
import { SoftwareRenderer } from './software-renderer.js';

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const loglerp=(a,b,t)=>Math.exp(Math.log(Math.max(a,1e-12))*(1-t)+Math.log(Math.max(b,1e-12))*t);
const vv=a=>new THREE.Vector3(...a);
const UP=new THREE.Vector3(0,1,0), FORWARD=new THREE.Vector3(0,0,1);
const hash=s=>{let h=2166136261;for(const c of s){h=Math.imul(h^c.charCodeAt(0),16777619)}return h>>>0};
const mixColor=(a,b,t)=>new THREE.Color(a).lerp(new THREE.Color(b),clamp(t));

// All simulation distances are kilometres. The scene is rebuilt around the current
// ship origin, then uniformly rescaled. GPU vertices never carry stellar distances.
const PLANET_VERTEX=`
varying vec3 vLocal; varying vec3 vWorldNormal; varying vec3 vWorld;
varying vec2 vUv;
#include <common>
#include <logdepthbuf_pars_vertex>
void main(){
 vLocal=position; vUv=uv; vWorldNormal=normalize(mat3(modelMatrix)*normal);
 vec4 world=modelMatrix*vec4(position,1.); vWorld=world.xyz;
 gl_Position=projectionMatrix*viewMatrix*world;
 #include <logdepthbuf_vertex>
}`;
const NOISE=`
float hash3(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float n=0.,a=.55;for(int i=0;i<5;i++){n+=a*noise3(p);p=p*2.06+vec3(3.1,8.3,1.7);a*=.49;}return n;}
`;
const PLANET_FRAGMENT=`
uniform sampler2D uMap; uniform float uHasMap; uniform float uEarth;
uniform float uSeed; uniform float uType; uniform float uSea;
uniform vec3 uLight; uniform vec3 uColorA; uniform vec3 uColorB;
varying vec3 vLocal; varying vec3 vWorldNormal; varying vec3 vWorld; varying vec2 vUv;
#include <common>
#include <logdepthbuf_pars_fragment>
${NOISE}
void main(){
 #include <logdepthbuf_fragment>
 vec3 p=normalize(vLocal); float terrain=fbm(p*7.+uSeed);
 float detail=fbm(p*350.+uSeed*.01); vec3 col=mix(uColorA,uColorB,smoothstep(.22,.73,terrain));
 if(uType==1.) {col=mix(vec3(.025,.13,.22),col,smoothstep(uSea-.015,uSea+.015,terrain));}
 if(uType==2.) {float band=sin(p.y*70.+fbm(p*9.+uSeed)*8.);col=mix(uColorA,uColorB,band*.36+.5);}
 if(uType==3.) {float cracks=abs(noise3(p*70.+uSeed)-.51);col=mix(uColorA,uColorB,smoothstep(.012,.08,cracks));}
 if(uHasMap>.5) col=texture2D(uMap,vUv).rgb;
 col*=.91+detail*.18;
 vec3 n=normalize(vWorldNormal), light=normalize(uLight), viewDir=normalize(cameraPosition-vWorld);
 float diffuse=max(dot(n,light),0.); float illumination=.29+.88*pow(diffuse,.8);
 vec3 color=col*illumination;
 if(uEarth>.5 || uType==1.){
  float ocean=1.-smoothstep(.10,.18,col.r);
  float spec=pow(max(dot(reflect(-light,n),viewDir),0.),75.);
  color+=vec3(.48,.61,.69)*spec*ocean*.55;
  color+=vec3(.004,.025,.045)*ocean*illumination;
 }
 if(uType==4.){float veins=pow(1.-abs(terrain-.48)*2.,18.);color+=vec3(1.,.15,.015)*veins*.7;}
 gl_FragColor=vec4(color,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const CLOUD_FRAGMENT=`
uniform float uSeed; uniform float uCover; uniform vec3 uLight;
varying vec3 vLocal; varying vec3 vWorldNormal; varying vec3 vWorld; varying vec2 vUv;
#include <common>
#include <logdepthbuf_pars_fragment>
${NOISE}
void main(){
 #include <logdepthbuf_fragment>
 vec3 p=normalize(vLocal);float n=fbm(p*12.+vec3(uSeed,0.,0.));
 float n2=fbm(p*40.+n*2.);float alpha=smoothstep(.58-uCover*.14,.72-uCover*.10,n+n2*.08)*.7;
 float illumination=.25+.75*max(dot(normalize(vWorldNormal),normalize(uLight)),0.);
 gl_FragColor=vec4(vec3(.92,.96,1.)*illumination,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const ATMOS_FRAGMENT=`
uniform vec3 uAtmosColor;uniform float uOpacity;uniform vec3 uLight;
varying vec3 vLocal;varying vec3 vWorldNormal;varying vec3 vWorld;varying vec2 vUv;
#include <common>
#include <logdepthbuf_pars_fragment>
void main(){
 #include <logdepthbuf_fragment>
 vec3 n=normalize(vWorldNormal),v=normalize(cameraPosition-vWorld);
 float rim=pow(1.-abs(dot(n,v)),3.5);float sun=.35+.65*max(dot(n,normalize(uLight)),0.);
 gl_FragColor=vec4(uAtmosColor,rim*uOpacity*sun);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

function fallbackRecipe(b){
 const type=gas(b)?'gas':b.id==='earth'?'earth':b.style==='ice'?'ice':b.style==='lava'?'lava':b.radius<300?'asteroid':b.style==='titan'?'titan':b.style==='venus'?'venus':'rock';
 const palette=type==='gas'?['#94715a','#e2c599']:type==='ice'?['#788c98','#d6e8ed']:type==='earth'?['#355f35','#81945e']:b.style==='mars'?['#793f30','#c48c64']:type==='lava'?['#28222b','#775044']:['#50565a','#a1a19a'];
 return {seed:hash(b.id),type,palette,cloudCover:type==='earth'?.55:type==='gas'?.3:0,seaLevel:.48,version:'surface-1'};
}

function texFromRecipe(recipe){
 if(!recipe.texture?.data)return null;
 const {width,height,data}=recipe.texture;
 const t=new THREE.DataTexture(data instanceof Uint8Array?data:new Uint8Array(data),width,height,THREE.RGBAFormat);
 t.colorSpace=THREE.SRGBColorSpace;t.flipY=true;t.wrapS=THREE.RepeatWrapping;
 t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;
 return t;
}

function basicGlow(){
 const cv=document.createElement('canvas');cv.width=cv.height=96;
 const g=cv.getContext('2d'),r=g.createRadialGradient(48,48,1,48,48,48);
 r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.06,'rgba(255,245,210,1)');r.addColorStop(.18,'rgba(255,219,155,.6)');r.addColorStop(.45,'rgba(255,209,130,.12)');r.addColorStop(1,'rgba(255,209,130,0)');g.fillStyle=r;g.fillRect(0,0,96,96);
 const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;return t;
}

function makeHull(points,depth,material){
 const shape=new THREE.Shape();shape.moveTo(points[0][0],points[0][1]);for(const [x,z] of points.slice(1))shape.lineTo(x,z);shape.closePath();
 const geo=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:.04,bevelThickness:.035,bevelSegments:1,steps:1});
 geo.rotateX(Math.PI/2);geo.translate(0,depth*.5,0);
 return new THREE.Mesh(geo,material);
}

function createShip(){
 const group=new THREE.Group();
 const hull=new THREE.MeshStandardMaterial({color:0xe1e9ec,roughness:.42,metalness:.5});
 const dark=new THREE.MeshStandardMaterial({color:0x354655,roughness:.5,metalness:.7});
 const glass=new THREE.MeshStandardMaterial({color:0x14374c,roughness:.17,metalness:.65,emissive:0x0c3b52,emissiveIntensity:.6});
 group.add(makeHull([[-.25,1.3],[-.46,.72],[-.5,-.8],[-.32,-1.05],[.32,-1.05],[.5,-.8],[.46,.72],[.25,1.3]],.28,hull));
 for(const sign of [-1,1]){
  group.add(makeHull([[sign*.38,.52],[sign*.84,.12],[sign*1.25,-.45],[sign*1.12,-.8],[sign*.38,-.62]],.11,hull));
  const pod=new THREE.Mesh(new THREE.CylinderGeometry(.14,.18,1.42,12),dark);pod.rotation.x=Math.PI/2;pod.position.set(sign*.74,-.02,-.24);group.add(pod);
  const nose=new THREE.Mesh(new THREE.SphereGeometry(.145,12,8),hull);nose.scale.set(1,1,1.8);nose.position.set(sign*.74,-.02,.45);group.add(nose);
  const nozzle=new THREE.Mesh(new THREE.CylinderGeometry(.16,.14,.15,16,1,true),dark);nozzle.rotation.x=Math.PI/2;nozzle.position.set(sign*.74,-.02,-1.03);group.add(nozzle);
  const light=new THREE.Mesh(new THREE.BoxGeometry(.04,.04,.09),new THREE.MeshBasicMaterial({color:sign<0?0xff8a6b:0x80ffc8}));light.position.set(sign*1.12,.08,-.55);group.add(light);
  for(let i=0;i<5;i++){const win=new THREE.Mesh(new THREE.BoxGeometry(.022,.065,.09),glass);win.position.set(sign*.49,.09,.28-i*.18);group.add(win);}
 }
 const cockpit=makeHull([[-.28,1.12],[-.35,.66],[.35,.66],[.28,1.12]],.11,glass);cockpit.position.y=.18;group.add(cockpit);
 const spine=new THREE.Mesh(new THREE.BoxGeometry(.19,.12,1.1),dark);spine.position.set(0,.2,-.25);group.add(spine);
 for(let i=0;i<4;i++){const panel=new THREE.Mesh(new THREE.BoxGeometry(.56,.012,.014),dark);panel.position.set(0,.165,.48-i*.28);group.add(panel);}
 const exhaust=new THREE.Group(),brake=new THREE.Group(),ventral=new THREE.Group();
 const plumeMat=new THREE.MeshBasicMaterial({color:0x87ddff,transparent:true,opacity:.44,depthWrite:false,blending:THREE.AdditiveBlending});
 for(const sign of [-1,1]){
  const plume=new THREE.Mesh(new THREE.ConeGeometry(.13,.85,16,1,true),plumeMat);plume.rotation.x=-Math.PI/2;plume.position.set(sign*.74,-.02,-1.5);exhaust.add(plume);
  const core=new THREE.Mesh(new THREE.SphereGeometry(.115,12,8),new THREE.MeshBasicMaterial({color:0xc1f1ff}));core.position.set(sign*.74,-.02,-1.06);core.scale.z=.5;exhaust.add(core);
  const front=new THREE.Mesh(new THREE.ConeGeometry(.065,.35,12,1,true),plumeMat);front.rotation.x=Math.PI/2;front.position.set(sign*.74,-.02,.8);brake.add(front);
  for(const z of [-.55,.45]){const down=new THREE.Mesh(new THREE.ConeGeometry(.065,.3,10,1,true),plumeMat);down.rotation.z=Math.PI;down.position.set(sign*.3,-.35,z);ventral.add(down);}
 }
 group.add(exhaust,brake,ventral);group.userData={exhaust,brake,ventral};return group;
}

function createPort(isGas){
 const group=new THREE.Group(),metal=new THREE.MeshStandardMaterial({color:0x8c9da7,roughness:.7,metalness:.35}),dark=new THREE.MeshStandardMaterial({color:0x465962,roughness:.8});
 const pad=new THREE.Mesh(new THREE.CylinderGeometry(.16,.17,.012,48),dark);pad.position.y=.008;group.add(pad);
 const ring=new THREE.Mesh(new THREE.TorusGeometry(.132,.0018,6,64),new THREE.MeshBasicMaterial({color:0xc7e6d4}));ring.rotation.x=Math.PI/2;ring.position.y=.015;group.add(ring);
 for(const x of [-.027,.027]){const marking=new THREE.Mesh(new THREE.BoxGeometry(.006,.001,.068),new THREE.MeshBasicMaterial({color:0xd3e5df}));marking.position.set(x,.015,0);group.add(marking)}
 const cross=new THREE.Mesh(new THREE.BoxGeometry(.058,.001,.006),new THREE.MeshBasicMaterial({color:0xd3e5df}));cross.position.set(0,.015,0);group.add(cross);
 for(let i=0;i<12;i++){const a=i*Math.PI/6;const light=new THREE.Mesh(new THREE.SphereGeometry(.002,6,5),new THREE.MeshBasicMaterial({color:0x8fffd0}));light.position.set(Math.sin(a)*.151,.018,Math.cos(a)*.151);group.add(light)}
 for(const x of [-.24,.24]){const b=new THREE.Mesh(new THREE.BoxGeometry(.09,.035,.21),metal);b.position.set(x,.019,-.06);group.add(b);const roof=new THREE.Mesh(new THREE.BoxGeometry(.092,.006,.213),dark);roof.position.set(x,.039,-.06);group.add(roof)}
 const tower=new THREE.Mesh(new THREE.CylinderGeometry(.008,.014,.09,8),metal);tower.position.set(.2,.047,.14);group.add(tower);
 if(isGas){for(const x of [-.18,.18])for(const z of [-.14,.14]){const pontoon=new THREE.Mesh(new THREE.SphereGeometry(.035,16,10),metal);pontoon.scale.set(1,.65,2.7);pontoon.position.set(x,-.03,z);group.add(pontoon)}}
 return group;
}

function terrainNoise(x,z,seed){
 const f=(x,z,k)=>Math.sin(x*k+seed*.000013)*Math.cos(z*k*.87+seed*.000019);
 return .52*f(x,z,.8)+.25*f(x+1,z-2,2.1)+.13*f(x-5,z+2,5.4)+.06*f(x,z,15.3)+.04*f(x,z,43.7);
}

function terrainDetail(seed,cloud=false){
 const size=512,cv=document.createElement('canvas');cv.width=cv.height=size;const g=cv.getContext('2d'),image=g.createImageData(size,size);
 let random=seed>>>0;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  random=(Math.imul(random,1664525)+1013904223)>>>0;
  const mottling=cloud?Math.sin(y*.037+Math.sin(x*.012)*2)+.42*Math.sin(x*.043+Math.sin(y*.029)*1.5):Math.sin(x*.067+Math.sin(y*.04)*2)*Math.cos(y*.053);
  const v=cloud?220+mottling*22:207+mottling*16+(random/4294967296-.5)*36,i=(y*size+x)*4;
  image.data[i]=v;image.data[i+1]=v;image.data[i+2]=v;image.data[i+3]=255;
 }
 g.putImageData(image,0,0);const texture=new THREE.CanvasTexture(cv);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.colorSpace=THREE.SRGBColorSpace;return texture;
}

function createTerrain(b,recipe,portRadial,portTangent){
 const gasSurface=gas(b)||recipe.type==='gas',extent=Math.min(42,Math.max(.06,b.radius*.009));
 const grid=144,verts=[],colors=[],uvs=[],indices=[];
 const radial=portRadial.clone(),tangent=portTangent.clone(),right=new THREE.Vector3().crossVectors(radial,tangent).normalize();
 const palette=recipe.palette||fallbackRecipe(b).palette;
 const base=recipe.type==='earth'?new THREE.Color('#617d45'):new THREE.Color(palette[0]);
 const high=recipe.type==='earth'?new THREE.Color('#a4a072'):new THREE.Color(palette.at(-1));
 const isOcean=recipe.type==='ocean';
 for(let j=0;j<=grid;j++)for(let i=0;i<=grid;i++){
  // Cubic spacing devotes most triangles to the nearby landing plain.
  const ax=(i/grid*2-1),az=(j/grid*2-1),x=Math.sign(ax)*Math.abs(ax)**2.1*extent,z=Math.sign(az)*Math.abs(az)**2.1*extent;
  const distance=Math.hypot(x,z),flat=smooth((distance-.42)/1.6),noise=terrainNoise(x,z,recipe.seed);
  let h=gasSurface?noise*.07:isOcean?noise*.003:Math.max(0,noise*.14+.09)*flat;
  h*=Math.min(1,b.radius/500);h*=1-smooth((distance/extent-.72)/.2);
  const dir=radial.clone().multiplyScalar(b.radius).addScaledVector(right,x).addScaledVector(tangent,z).normalize();
  const v=dir.multiplyScalar(b.radius+h).sub(portRadial.clone().multiplyScalar(b.radius));verts.push(v.x,v.y,v.z);
  let c=base.clone().lerp(high,clamp(noise*.7+.38));
  // Small grass/soil variation belongs in the continuous detail texture, not in
  // per-vertex colors; high-frequency vertex colors alias into visible triangles.
  if(gasSurface)c=new THREE.Color(palette[0]).lerp(new THREE.Color(palette.at(-1)),noise*.5+.5);
  if(isOcean)c=new THREE.Color('#204d65').multiplyScalar(.94+.12*noise);
  if(distance<.4)c.lerp(base,.35);
  colors.push(c.r,c.g,c.b);uvs.push(x*.7,z*.7);
  if(i<grid&&j<grid){const k=j*(grid+1)+i;indices.push(k,k+grid+1,k+1,k+1,k+grid+1,k+grid+2)}
 }
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();
 const mat=gasSurface?new THREE.MeshBasicMaterial({map:terrainDetail(recipe.seed,true),vertexColors:true,transparent:true,side:THREE.DoubleSide,depthWrite:true}):new THREE.MeshStandardMaterial({map:terrainDetail(recipe.seed),vertexColors:true,roughness:isOcean?.28:.96,metalness:isOcean?.25:0,transparent:true,side:THREE.DoubleSide,depthWrite:true});
 const mesh=new THREE.Mesh(geo,mat);mesh.userData={extent,portRelative:portRadial.clone().multiplyScalar(b.radius),softwareGrid:grid,surface:{seed:recipe.seed,type:recipe.type,radius:b.radius,extent,radial:radial.clone(),tangent:tangent.clone(),right:right.clone(),palette}};return mesh;
}

function cameraBasis(direction,up){
 const forward=direction.clone().normalize();let u=up.clone().normalize();
 if(Math.abs(forward.dot(u))>.98)u=new THREE.Vector3(0,0,1);if(Math.abs(forward.dot(u))>.98)u=new THREE.Vector3(1,0,0);
 const x=new THREE.Vector3().crossVectors(u,forward).normalize(),y=new THREE.Vector3().crossVectors(forward,x).normalize();
 return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,forward));
}

export class PlanetRenderer {
 constructor(canvas,options={}){
  this.canvas=canvas;this.options=options;this.width=540;this.height=960;this.recipes=new Map();this.planets=new Map();this.markers=new Map();this._diagnostics={};this.mission=null;
  let gl=null;try{gl=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'})}catch{}
  this.backend=gl?'webgl':'canvas';
  this.renderer=gl?new THREE.WebGLRenderer({canvas,context:gl,antialias:true,alpha:false,logarithmicDepthBuffer:true,powerPreference:'high-performance'}):new SoftwareRenderer({canvas});
  this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));this.renderer.setClearColor(0x030b16);this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.15;
  this.scene=new THREE.Scene();this.camera=new THREE.PerspectiveCamera(47,540/960,1e-6,100000);this.camera.up.copy(UP);
  this.hemi=new THREE.HemisphereLight(0xc9e8ff,0x536361,2.0);this.scene.add(this.hemi);this.sun=new THREE.DirectionalLight(0xfff4dd,2.5);this.scene.add(this.sun);this.scene.add(new THREE.AmbientLight(0x91adcb,.35));
  this.glow=basicGlow();this.earthMap=new THREE.TextureLoader().load(earthImage);this.earthMap.colorSpace=THREE.SRGBColorSpace;this.earthMap.anisotropy=Math.min(8,this.renderer.capabilities.getMaxAnisotropy());
  this.ship=createShip();this.scene.add(this.ship);
  this.routeMat=new LineMaterial({color:0x47e5b4,linewidth:3.2,transparent:true,opacity:.92,depthTest:true});this.routeMat.resolution.set(this.width,this.height);
  this.route=new Line2(new LineGeometry(),this.routeMat);this.route.frustumCulled=false;this.scene.add(this.route);
  this.trailMat=new LineMaterial({color:0x6b93a5,linewidth:1.7,transparent:true,opacity:.5,depthTest:true});this.trailMat.resolution.set(this.width,this.height);
  this.trail=new Line2(new LineGeometry(),this.trailMat);this.trail.frustumCulled=false;this.scene.add(this.trail);
  this.stars=this.createStars();this.scene.add(this.stars);
  this.gate=new THREE.Group();for(let i=0;i<3;i++){const ring=new THREE.Mesh(new THREE.TorusGeometry(1+i*.12,.018,8,100),new THREE.MeshBasicMaterial({color:i===1?0xb8a1ff:0x7468d0,transparent:true,opacity:.8-i*.16}));this.gate.add(ring)}this.scene.add(this.gate);this.gate.visible=false;
  this.resize(canvas.clientWidth||540,canvas.clientHeight||960);
 }

 createStars(){
  let seed=15051;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const p=[],c=[];for(let i=0;i<1500;i++){const y=rand()*2-1,a=rand()*Math.PI*2,r=Math.sqrt(1-y*y);p.push(r*Math.cos(a)*350,y*350,r*Math.sin(a)*350);const v=.35+rand()*.65;c.push(v*.87,v*.94,v)}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));return new THREE.Points(geo,new THREE.PointsMaterial({size:1.25,sizeAttenuation:false,vertexColors:true,transparent:true,opacity:.85,depthWrite:false,fog:false}));
 }

 resize(width,height){
  this.width=Math.max(1,width);this.height=Math.max(1,height);this.renderer.setSize(this.width,this.height,false);this.camera.aspect=this.width/this.height;this.camera.updateProjectionMatrix();this.routeMat.resolution.set(this.width,this.height);this.trailMat.resolution.set(this.width,this.height);
 }

 setMission(m){
  this.mission=m;this.stageKey='';for(const p of this.planets.values())p.group.visible=false;
  this.ensurePlanet(m.a,m.departureTrack);this.ensurePlanet(m.b,m.arrivalTrack);
 }

 setRecipe(bodyId,recipe){
  const old=this.recipes.get(bodyId);this.recipes.set(bodyId,recipe);
  const p=this.planets.get(bodyId);if(!p)return;
  const tex=texFromRecipe(recipe);if(tex&&p.body.id!=='earth'){if(p.material.uniforms.uMap.value!==this.earthMap)p.material.uniforms.uMap.value?.dispose?.();p.material.uniforms.uMap.value=tex;p.material.uniforms.uHasMap.value=1;}
  p.recipe=recipe;this.updateMaterial(p);
  // Recipe versions are frozen for a flight. Refinement may add the cached map,
  // but never relocates the terrain or its port halfway through that flight.
  if(old?.seed!==recipe.seed){p.terrain.geometry.dispose();p.terrain.material.dispose();p.group.remove(p.terrain);p.terrain=createTerrain(p.body,recipe,p.radial,p.tangent);p.group.add(p.terrain);}
 }

 updateMaterial(p){
  const r=p.recipe,u=p.material.uniforms,colors=r.palette||fallbackRecipe(p.body).palette;
  u.uColorA.value.set(colors[0]);u.uColorB.value.set(colors.at(-1));u.uSeed.value=(r.seed%10000)/137;
  u.uType.value=['earth','ocean'].includes(r.type)?1:r.type==='gas'?2:r.type==='ice'?3:r.type==='lava'?4:0;u.uSea.value=r.seaLevel??.48;
  p.cloud.material.uniforms.uCover.value=r.cloudCover??0;p.cloud.visible=(r.cloudCover??0)>.01&&!gas(p.body);
  p.atmos.visible=['earth','gas','ocean','venus','titan'].includes(r.type);p.atmos.material.uniforms.uAtmosColor.value.set(r.type==='titan'||r.type==='venus'?0xd5ad6d:0x71b8eb);
 }

 ensurePlanet(b,track){
  if(this.planets.has(b.id))return this.planets.get(b.id);
  track=track||near(b,[1,0,0]);
  const radial=vv(track.portRelative||track.rows[0].relative||track.rows[0].p.map((v,i)=>v-pos(b)[i])).normalize();
  const orbitSample=track.rows[Math.floor(track.rows.length*.45)];
  const normal=new THREE.Vector3().crossVectors(vv(orbitSample.relative),vv(orbitSample.dRelativeDt||orbitSample.vel)).normalize();
  if(normal.lengthSq()<.1)normal.crossVectors(radial,new THREE.Vector3(.2,.7,1)).normalize();
  const tangent=new THREE.Vector3().crossVectors(normal,radial).normalize();
  const recipe=this.recipes.get(b.id)||fallbackRecipe(b),group=new THREE.Group();
  const tex=b.id==='earth'?this.earthMap:texFromRecipe(recipe);
  const material=new THREE.ShaderMaterial({vertexShader:PLANET_VERTEX,fragmentShader:PLANET_FRAGMENT,uniforms:{uMap:{value:tex||this.earthMap},uHasMap:{value:tex?1:0},uEarth:{value:b.id==='earth'?1:0},uSeed:{value:0},uType:{value:0},uSea:{value:.48},uLight:{value:new THREE.Vector3(1,1,1)},uColorA:{value:new THREE.Color()},uColorB:{value:new THREE.Color()}}});
  const geo=new THREE.SphereGeometry(1,128,80);
  // Bennu and similar small bodies get a non-spherical silhouette, not tiny Earths.
  if(recipe.type==='asteroid'){
   const a=geo.attributes.position,portDirection=new THREE.Vector3(Math.cos(43*Math.PI/180)*Math.cos(100*Math.PI/180),Math.sin(43*Math.PI/180),-Math.cos(43*Math.PI/180)*Math.sin(100*Math.PI/180));
   for(let i=0;i<a.count;i++){const v=new THREE.Vector3().fromBufferAttribute(a,i),normal=v.clone().normalize(),blend=1-smooth((normal.dot(portDirection)-.96)/.035),d=.91+.045*Math.sin(v.x*7+recipe.seed)*Math.sin(v.z*6+v.y*4);v.multiplyScalar(1+(d-1)*blend);v.x*=1-.06*blend;v.z*=1-.17*blend;a.setXYZ(i,v.x,v.y,v.z)}geo.computeVertexNormals();
  }
  const globe=new THREE.Mesh(geo,material);group.add(globe);
  // Rotate the map so the fixed port sits over an inland grassland longitude on
  // Earth. Globe, clouds and local terrain retain this one geographic transform.
  const latitude=43*Math.PI/180,longitude=100*Math.PI/180;
  const inland=new THREE.Vector3(Math.cos(latitude)*Math.cos(longitude),Math.sin(latitude),-Math.cos(latitude)*Math.sin(longitude));
  globe.quaternion.setFromUnitVectors(inland,radial);
  const cloud=new THREE.Mesh(new THREE.SphereGeometry(1.0015,96,64),new THREE.ShaderMaterial({vertexShader:PLANET_VERTEX,fragmentShader:CLOUD_FRAGMENT,uniforms:{uSeed:{value:(recipe.seed%5000)/90},uCover:{value:recipe.cloudCover??0},uLight:{value:new THREE.Vector3()}},transparent:true,depthWrite:false}));cloud.quaternion.copy(globe.quaternion);group.add(cloud);
  const atmos=new THREE.Mesh(new THREE.SphereGeometry(1.012,96,64),new THREE.ShaderMaterial({vertexShader:PLANET_VERTEX,fragmentShader:ATMOS_FRAGMENT,uniforms:{uAtmosColor:{value:new THREE.Color(0x71b8eb)},uOpacity:{value:.7},uLight:{value:new THREE.Vector3()}},transparent:true,side:THREE.BackSide,blending:THREE.AdditiveBlending,depthWrite:false}));group.add(atmos);
  const terrain=createTerrain(b,recipe,radial,tangent);group.add(terrain);
  const port=createPort(gas(b));port.quaternion.copy(cameraBasis(tangent,radial));group.add(port);
  const p={body:b,group,globe,material,cloud,atmos,terrain,port,recipe,radial,tangent,normal,track};
  if(b.id==='saturn'){
   const rings=new THREE.Mesh(new THREE.RingGeometry(1.28,2.35,160,1),new THREE.MeshStandardMaterial({color:0xc9b998,transparent:true,opacity:.55,side:THREE.DoubleSide,roughness:1}));rings.rotation.x=Math.PI/2;rings.rotation.z=.23;group.add(rings);
  }
  this.planets.set(b.id,p);this.scene.add(group);this.updateMaterial(p);return p;
 }

 nearPose(b,track,relative,dir,arrival=false){
  const r=vv(relative),radial=r.clone().normalize(),height=Math.max(0,r.length()-b.radius),planet=this.ensurePlanet(b,track);
  const velocity=vv(dir).normalize();let tangent=velocity.clone().addScaledVector(radial,-velocity.dot(radial));
  if(tangent.lengthSq()<1e-8){tangent.crossVectors(planet.normal,radial);if(track.arr)tangent.negate();}
  tangent.normalize();
  // Camera follows the actual velocity from behind. Its orbital-plane sign is
  // derived from velocity, not the ambiguous cross(port, final escape point).
  const normal=new THREE.Vector3().crossVectors(radial,tangent).normalize();
  const globeFraming=smooth(height/(b.radius*.85));
  const d=(.52+height*1.8+b.radius*.16*smooth(height/(b.radius*.35)))*(1+.1*globeFraming);
  const lift=smooth(height/Math.max(.01,b.radius*.02));
  const cameraOffset=radial.clone().multiplyScalar(.22+.56*lift).addScaledVector(tangent,-.96+.38*lift).addScaledVector(normal,.15+.19*lift).normalize().multiplyScalar(d);
  // Once the disk fits the field of view, compose the ship and the planet
  // together inside the map opening, rather than letting Earth fall behind ETA.
  const target=radial.clone().multiplyScalar(-(b.radius+height)*.5*globeFraming);
  target.addScaledVector(radial,Math.min(.06,d*.10)*(1-smooth(height/10)));
  return {cameraOffset,target,up:radial,dist:d,radial,tangent,height,body:b};
 }

 endpointPose(b,track,arrival){
  const r=track.rows.at(-1);return this.nearPose(b,track,r.relative||r.p.map((v,i)=>v-pos(b)[i]),r.vel,arrival);
 }

 spacePose(dir,dist){
  const d=vv(dir).normalize();let up=new THREE.Vector3(0,0,1);if(Math.abs(d.dot(up))>.9)up.set(0,1,0);
  const side=new THREE.Vector3().crossVectors(d,up).normalize();
  return {cameraOffset:d.clone().multiplyScalar(-.55).addScaledVector(up,.7).addScaledVector(side,.3).normalize().multiplyScalar(dist),target:new THREE.Vector3(),up,dist};
 }

 interpolatePose(a,b,t,dist){
  const qa=cameraBasis(a.cameraOffset,a.up),qb=cameraBasis(b.cameraOffset,b.up);qa.slerp(qb,smooth(t));
  return {cameraOffset:FORWARD.clone().applyQuaternion(qa).multiplyScalar(dist),target:a.target.clone().lerp(b.target,smooth(t)),up:UP.clone().applyQuaternion(qa),dist};
 }

 getPose(n,overview){
  const m=n.m,s=n.s;
  if(s.kind==='near'&&!overview)return this.nearPose(s.body,s.arr?m.arrivalTrack:m.departureTrack,n.relativePosition||n.p.map((v,i)=>v-pos(s.body)[i]),n.dir,s.arr);
  if(s.kind==='system'&&!overview){
   const start=s.body0?this.endpointPose(s.body0,m.departureTrack,false):this.spacePose(n.dir,s.zoom0*470);
   const end=s.body1?this.endpointPose(s.body1,m.arrivalTrack,true):this.spacePose(n.dir,s.zoom1*470);
   const wide=Math.max(start.dist,end.dist,s.length*.40);
   const dist=n.u<.5?loglerp(start.dist,wide,smooth(n.u*2)):loglerp(wide,end.dist,smooth((n.u-.5)*2));
   return this.interpolatePose(start,end,n.u,dist);
  }
  if(s.kind==='warp'&&!overview){
   const previous=m.stages[n.j-1],next=m.stages[n.j+1];
   const start=previous?.kind==='system'?previous.zoom1*470:.00002*LY*470;
   const end=next?.kind==='system'?next.zoom0*470:.00002*LY*470;
   const wide=Math.max(start,end,s.length*.5);
   const d=n.u<.35?loglerp(start,wide,smooth(n.u/.35)):n.u>.65?loglerp(wide,end,smooth((n.u-.65)/.35)):wide;
   return this.spacePose(n.dir,d);
  }
  if(s.kind==='jump'&&!overview)return this.spacePose(n.dir,.00002*LY*470);
  const route=m.same?m.stages.flatMap(s=>s.path?.points||[]):m.route.map(r=>r.p);
  let min=new THREE.Vector3(Infinity,Infinity,Infinity),max=new THREE.Vector3(-Infinity,-Infinity,-Infinity);for(const p of route){const v=vv(p);min.min(v);max.max(v)}
  const unit=m.same?1:LY,center=min.clone().add(max).multiplyScalar(.5),span=Math.max(max.distanceTo(min),m.same?m.a.radius*5:1)*unit;
  const shipPos=vv(m.same?n.p:n.world),offset=center.sub(shipPos).multiplyScalar(unit);
  const d=span*1.25;const pose=this.spacePose(n.dir,d);pose.cameraOffset.add(offset);pose.target=offset;return pose;
 }

 marker(id,color=0xffd9a1){
  if(this.markers.has(id))return this.markers.get(id);
  const s=new THREE.Sprite(new THREE.SpriteMaterial({map:this.glow,color,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));this.markers.set(id,s);this.scene.add(s);return s;
 }

 projected(v){const p=v.clone().project(this.camera);return{x:(p.x*.5+.5)*this.width,y:(-.5*p.y+.5)*this.height,visible:p.z>-1&&p.z<1&&Math.abs(p.x)<1.2&&Math.abs(p.y)<1.2};}

 setLine(line,points){
  line.visible=points.length>1;if(points.length<2)return;
  line.userData.points=points;
  if(this.backend==='canvas')return;
  const segments=points.length-1;
  if(!line.userData.capacity||line.userData.capacity<segments){
   const capacity=2**Math.ceil(Math.log2(Math.max(16,segments)));
   line.geometry.dispose();line.geometry=new LineGeometry();line.geometry.setPositions(new Float32Array((capacity+1)*3));line.userData.capacity=capacity;
  }
  const buffer=line.geometry.attributes.instanceStart.data,array=buffer.array;
  for(let i=0;i<segments;i++){const a=points[i],b=points[i+1],k=i*6;array[k]=a.x;array[k+1]=a.y;array[k+2]=a.z;array[k+3]=b.x;array[k+4]=b.y;array[k+5]=b.z;}
  buffer.needsUpdate=true;line.geometry.instanceCount=segments;
 }

 render(n,options={}){
  if(!n||!this.mission)return null;
  const overview=!!options.overview,s=n.s,m=n.m,pose=this.getPose(n,overview),scale=Math.max(.001,pose.dist/8),labels=[];
  this.scale=scale;this.pose=pose;this.current=n;
  this.camera.position.copy(pose.cameraOffset).multiplyScalar(1/scale);this.camera.up.copy(pose.up).normalize();this.camera.lookAt(pose.target.clone().multiplyScalar(1/scale));this.camera.near=1e-6;this.camera.far=2000;this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();
  this.stars.position.copy(this.camera.position);this.stars.visible=true;
  for(const p of this.planets.values())p.group.visible=false;for(const marker of this.markers.values())marker.visible=false;this.gate.visible=false;
  const local=n.local&&!overview || (overview&&m.same);
  const stageBody=s.kind==='near'?s.body:null;
  let sky=new THREE.Color(0x030b16),surfaceLight=new THREE.Vector3(.3,.7,1).normalize(),atmosphere=0;
  if(stageBody&&!overview){
   const active=this.ensurePlanet(stageBody,s.arr?m.arrivalTrack:m.departureTrack);
   surfaceLight=active.radial.clone().multiplyScalar(.8).addScaledVector(active.tangent,-.32).addScaledVector(active.normal,.6).normalize();
   const h=n.heightKm??pose.height;const hasAtmos=['earth','ocean','gas','titan','venus'].includes(active.recipe.type);
   atmosphere=hasAtmos?1-smooth(h/Math.max(25,stageBody.radius*.025)):0;
   const gasSky=stageBody.style==='neptune'?'#8799ba':stageBody.style==='icegas'?'#a1c0c4':stageBody.style==='saturn'?'#cabf9f':'#c7b7a4';
   sky=active.recipe.type==='gas'?mixColor('#030b16',gasSky,atmosphere):active.recipe.type==='titan'||active.recipe.type==='venus'?mixColor('#030b16','#9e8466',atmosphere):mixColor('#030b16','#8bb9d1',atmosphere);
   this.stars.material.opacity=(1-atmosphere)*.85;
  }else this.stars.material.opacity=.85;
  this.scene.background=sky;this.sun.position.copy(surfaceLight).multiplyScalar(50);this.hemi.intensity=1.5+atmosphere*.6;
  this.scene.fog=atmosphere>.08?new THREE.Fog(sky,Math.max(1,4/scale),Math.max(12,38/scale)):null;
  if(local){
   const system=s.system||m.A;const bodies=CAT.bodies.filter(b=>b.system===system.id);
   for(const b of bodies){
    const center=b===stageBody&&n.relativePosition?vv(n.relativePosition).negate():vv(pos(b)).sub(vv(n.p));
    const screenRadius=b.radius/Math.max(center.length(),pose.dist*.1)*this.height;
    const important=b.id===m.a.id||b.id===m.b.id;
    if(screenRadius>.9||b===stageBody){
     const p=this.ensurePlanet(b,b.id===m.a.id?m.departureTrack:b.id===m.b.id?m.arrivalTrack:null);p.group.visible=true;p.group.position.copy(center).multiplyScalar(1/scale);
     p.globe.scale.setScalar(b.radius/scale);p.cloud.scale.setScalar(b.radius/scale);p.atmos.scale.setScalar(b.radius/scale);
     p.material.uniforms.uLight.value.copy(surfaceLight);p.cloud.material.uniforms.uLight.value.copy(surfaceLight);p.atmos.material.uniforms.uLight.value.copy(surfaceLight);
     const h=b===stageBody?(n.heightKm??pose.height):Infinity;
     const groundFade=1-smooth((h-6)/Math.max(14,b.radius*.006));
     p.terrain.visible=groundFade>.001&&!overview;p.terrain.material.opacity=groundFade;p.terrain.position.copy(p.terrain.userData.portRelative).multiplyScalar(1/scale);p.terrain.scale.setScalar(1/scale);
     p.port.visible=groundFade>.001&&!overview;p.port.position.copy(p.radial).multiplyScalar((b.radius+.001)/scale);p.port.scale.setScalar(1/scale);
     const rings=p.group.children.find(x=>x.geometry?.type==='RingGeometry');if(rings)rings.scale.setScalar(b.radius/scale);
     p.cloud.visible=(p.recipe.cloudCover??0)>.01&&!gas(b)&&(b!==stageBody||h>7);
     p.atmos.visible=['earth','gas','ocean','venus','titan'].includes(p.recipe.type)&&(b!==stageBody||h>10);
     if(important&&b!==stageBody&&screenRadius<70){const q=this.projected(p.group.position);if(q.visible)labels.push({...q,id:b.id,text:b.name,color:'#d1e4ef',priority:3})}
    }else if(important||overview){
     const marker=this.marker(b.id,0x95bdec);marker.visible=true;marker.position.copy(center).multiplyScalar(1/scale);marker.scale.setScalar(Math.max(.08,marker.position.distanceTo(this.camera.position)*.012));
     const q=this.projected(marker.position);if(q.visible)labels.push({...q,id:b.id,text:b.name,color:'#bfd8ed',priority:important?3:0});
    }
   }
   if(!stageBody||overview){
    const star=this.marker('host-'+system.id,0xffd092);star.visible=true;star.position.copy(vv(n.p).negate()).multiplyScalar(1/scale);star.scale.setScalar(Math.max(system.radius/scale*3,star.position.distanceTo(this.camera.position)*.025));
    const q=this.projected(star.position);if(q.visible)labels.push({...q,id:system.id,text:system.name.replace('恒星系',''),color:'#ffd5a0',priority:1});
   }
  }else{
   for(const system of CAT.systems){
    const marker=this.marker('world-'+system.id,0xffd6a1);marker.visible=true;marker.position.copy(vv(system.xyz).sub(vv(n.world))).multiplyScalar(LY/scale);marker.scale.setScalar(Math.max(.06,marker.position.distanceTo(this.camera.position)*.018));
    const q=this.projected(marker.position);const important=system.id===m.A.id||system.id===m.B.id;
    if(q.visible&&(important||overview))labels.push({...q,id:system.id,text:system.name,color:'#ffe3bd',priority:important?4:1});
   }
  }
  let path=[],cut=0;
  if(overview){
   if(m.same){path=m.stages.flatMap(st=>(st.path?.points||[]).map(p=>vv(p).sub(vv(n.p)).multiplyScalar(1/scale)));}
   else path=m.route.map(r=>vv(r.p).sub(vv(n.world)).multiplyScalar(LY/scale));
  }else if(s.kind==='near'){
   const track=s.arr?m.arrivalTrack:m.departureTrack,rows=s.arr?[...track.rows].reverse():track.rows;
   const rel=vv(n.relativePosition||n.p.map((v,i)=>v-pos(s.body)[i]));let closest=Infinity;
   path=rows.filter((r,i)=>i%3===0||i===rows.length-1).map((r,i)=>{const p=vv(r.relative||r.p.map((v,j)=>v-pos(s.body)[j])).sub(rel);const d=p.lengthSq();if(d<closest){closest=d;cut=i}return p.multiplyScalar(1/scale)});
  }else if(s.path){
   const unit=s.kind==='warp'?LY:1;path=s.path.points.map(p=>vv(p).sub(vv(n.p)).multiplyScalar(unit/scale));
   const next=s.path.s.findIndex(x=>x>n.progress/unit);cut=next<0?path.length-1:Math.max(0,next-1);
  }
  if(!overview&&path.length){this.setLine(this.trail,path.slice(0,cut+1).concat([new THREE.Vector3()]));this.setLine(this.route,[new THREE.Vector3(),...path.slice(cut+1)]);}else{this.setLine(this.route,path);this.trail.visible=false;}
  this.routeMat.opacity=stageBody?(.6+.3*(1-atmosphere)):.86;
  if(s.kind==='jump'&&!overview){
   this.gate.visible=true;this.gate.position.copy(vv(n.dir)).multiplyScalar(2);this.gate.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),vv(n.dir).normalize());this.gate.scale.setScalar(.9+.1*Math.sin(n.u*Math.PI));this.route.visible=false;this.trail.visible=false;
  }
  const radial=stageBody?vv(n.relativePosition).normalize():pose.up.clone();let forward=vv(n.dir).normalize();
  const parked=!!options.preflight||!!options.arrived||n.v<1e-7;
  let vtol=false;
  if(stageBody){
   const p=this.ensurePlanet(stageBody,s.arr?m.arrivalTrack:m.departureTrack);
   const height=n.heightKm??pose.height;
   const transition=parked?0:smooth((height-.04)/2.96);
   if(transition<1){const parkedForward=p.tangent.clone();if(s.arr)parkedForward.negate();forward=parkedForward.lerp(forward,transition).normalize();vtol=!parked;}
  }
  this.ship.quaternion.copy(cameraBasis(forward,radial));
  const actualHalfLength=.065;
  const minIconSize=pose.dist*.027;
  const physicalSize=Math.max(actualHalfLength,minIconSize*smooth((stageBody?(n.heightKm??0):100)/10));
  this.ship.scale.setScalar(physicalSize/scale);this.ship.position.set(0,0,0);
  if(stageBody)this.ship.position.addScaledVector(radial,actualHalfLength*.35/scale);
  this.ship.userData.exhaust.visible=!parked&&!vtol&&!s.arr&&s.kind!=='jump';
  this.ship.userData.brake.visible=!parked&&!vtol&&!!s.arr;
  this.ship.userData.ventral.visible=vtol;this.ship.visible=!overview;
  this.renderer.render(this.scene,this.camera);
  const shipScreen=this.projected(this.ship.position);const nose=FORWARD.clone().applyQuaternion(this.ship.quaternion);const headingDot=nose.dot(vv(n.dir).normalize());
  const noseScreen=this.projected(this.ship.position.clone().addScaledVector(nose,physicalSize/scale));
  const velocityScreen=this.projected(this.ship.position.clone().addScaledVector(vv(n.dir).normalize(),physicalSize/scale));
  const a=new THREE.Vector2(noseScreen.x-shipScreen.x,noseScreen.y-shipScreen.y),b=new THREE.Vector2(velocityScreen.x-shipScreen.x,velocityScreen.y-shipScreen.y);
  const screenHeadingDot=a.lengthSq()>1e-9&&b.lengthSq()>1e-9?a.normalize().dot(b.normalize()):null;
  this._diagnostics={renderer:this.backend,headingDot,screenHeadingDot,vtol,parked,phase:n.phase,heightKm:n.heightKm,cameraDistanceKm:pose.dist,renderScaleKm:scale,surfaceType:stageBody?(this.recipes.get(stageBody.id)||fallbackRecipe(stageBody)).type:null,drawCalls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles};
  return {labels,shipScreen,noseScreen,headingDot,screenHeadingDot,heightKm:n.heightKm,...this._diagnostics};
 }

 diagnostics(){return {...this._diagnostics};}
 dispose(){for(const p of this.planets.values())p.group.traverse(x=>{x.geometry?.dispose();x.material?.dispose()});this.renderer.dispose();}
}
