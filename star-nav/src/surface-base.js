import * as THREE from 'three';

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
const UP=new THREE.Vector3(0,1,0);
export const BASE_ORIGIN_OFFSET_KM=.001;

// Small-body silhouettes are illustrative ellipsoids. One analytic shape is
// shared by mesh vertices, software ray intersections and every base anchor.
// Its polar radius is exactly R: existing engine port/launch coordinates stay
// on the surface while the two tangent radii produce a non-spherical body.
export function bodyShapeAxes(body){return body.radius<300?[.9,1,.82]:[1,1,1];}
export function shapeQuadric(axes,right,radial,tangent){
 const out=[0,0,0,0,0,0];
 for(const [v,a] of [[right,axes[0]],[radial,axes[1]],[tangent,axes[2]]]){const k=1/(a*a);out[0]+=v.x*v.x*k;out[1]+=v.x*v.y*k;out[2]+=v.x*v.z*k;out[3]+=v.y*v.y*k;out[4]+=v.y*v.z*k;out[5]+=v.z*v.z*k;}
 return out;
}
export function intersectSurface(origin,direction,center,radius,shape){
 const p=origin.clone().sub(center),q=shape?shapeQuadric(shape.axes,shape.right,shape.radial,shape.tangent):[1,0,0,1,0,1];
 const apply=v=>new THREE.Vector3(q[0]*v.x+q[1]*v.y+q[2]*v.z,q[1]*v.x+q[3]*v.y+q[4]*v.z,q[2]*v.x+q[4]*v.y+q[5]*v.z);
 const a=direction.dot(apply(direction)),b=direction.dot(apply(p)),c=p.dot(apply(p))-radius*radius,d=b*b-a*c;if(d<0)return null;
 const t0=(-b-Math.sqrt(d))/a,t1=(-b+Math.sqrt(d))/a;return t0>0?t0:t1>0?t1:null;
}
export function shapeGeometry(geometry,axes,orientation){
 if(axes.every(a=>a===1))return geometry;
 const inverse=orientation.clone().invert(),scale=new THREE.Vector3(...axes),positions=geometry.attributes.position;
 for(let i=0;i<positions.count;i++){const v=new THREE.Vector3().fromBufferAttribute(positions,i).applyQuaternion(inverse).multiply(scale).applyQuaternion(orientation);positions.setXYZ(i,v.x,v.y,v.z);}
 positions.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();return geometry;
}

// One closed spherical mesh, with metre-scale rings around the launch site.
// The distant hemisphere and the launch terrain share vertices, UVs and material.
// This is not a finite local plane enlarged to hide its edge.
export function createContinuousSphereGeometry(radiusKm,portDirection,segments=160){
 const radii=[0];
 for(let r=Math.min(.006,radiusKm*.001);r<Math.PI*radiusKm;r*=1.38)radii.push(r);
 for(let i=1;i<=96;i++)radii.push(i/96*Math.PI*radiusKm);
 const angles=[...new Set(radii.map(r=>Math.min(Math.PI,r/radiusKm)))].sort((a,b)=>a-b);
 const pole=portDirection.clone().normalize(),right=new THREE.Vector3().crossVectors(pole,Math.abs(pole.z)<.9?new THREE.Vector3(0,0,1):new THREE.Vector3(1,0,0)).normalize(),forward=new THREE.Vector3().crossVectors(right,pole).normalize();
 const positions=[],normals=[],uv=[],indices=[];
 for(let j=0;j<angles.length;j++){
  const a=angles[j],c=Math.cos(a),s=Math.sin(a);
  for(let i=0;i<=segments;i++){
   const t=i/segments*Math.PI*2,point=pole.clone().multiplyScalar(c).addScaledVector(right,s*Math.cos(t)).addScaledVector(forward,s*Math.sin(t)).normalize();
   positions.push(point.x,point.y,point.z);normals.push(point.x,point.y,point.z);
   uv.push((Math.atan2(point.z,-point.x)/(Math.PI*2)+1)%1,1-Math.acos(clamp(point.y,-1,1))/Math.PI);
   if(j<angles.length-1&&i<segments){const k=j*(segments+1)+i;indices.push(k,k+segments+2,k+segments+1,k,k+1,k+segments+2);}
  }
 }
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);
 geometry.userData={closedSphere:true,portDirection:pole.toArray(),radiusKm};return geometry;
}

export function surfaceDetailWeight(distanceKm,detailRadiusKm){
 return Math.exp(-Math.pow(distanceKm/Math.max(.001,detailRadiusKm),2));
}

export function surfaceDescriptor(body,recipe,radial,tangent){
 const palette=recipe.palette||['#61636a','#b0a89b'];
 return {seed:recipe.seed,type:recipe.type,radius:body.radius,axes:bodyShapeAxes(body),detailRadius:Math.min(80,Math.max(.03,body.radius*.025)),radial:radial.clone(),tangent:tangent.clone(),right:new THREE.Vector3().crossVectors(radial,tangent).normalize(),palette,
  colorA:recipe.type==='earth'?'#607842':palette[0],colorB:recipe.type==='earth'?'#a3a070':palette.at(-1)};
}

// Surface bases use the same spherical coordinates as the vessel. Each building
// rests on a tangent frame at its own location rather than on a square floor.
export function createSurfaceBase(body,axes=bodyShapeAxes(body)){
 const group=new THREE.Group(),seed=hash('base:'+body.id),rocky=body.id!=='earth';
 const ivory=new THREE.MeshStandardMaterial({color:rocky?0xc9ced0:0xaeb2ac,roughness:.74,metalness:.24});
 const dark=new THREE.MeshStandardMaterial({color:0x33454f,roughness:.8,metalness:.35});
 const trim=new THREE.MeshStandardMaterial({color:rocky?0x80949d:0x838f82,roughness:.55,metalness:.45});
 const glass=new THREE.MeshBasicMaterial({color:0x7ecbd2});
 const beacon=new THREE.MeshBasicMaterial({color:0x92f2cd});
 const padRadius=Math.min(.16,Math.max(.04,body.radius*.22)),campScale=Math.min(1,Math.max(.16,body.radius/1.5));
 const padDepth=Math.max(.022,padRadius*padRadius/body.radius+.018);
 const pad=new THREE.Mesh(new THREE.CylinderGeometry(padRadius,padRadius*1.04,padDepth,64),dark);pad.position.y=.014-padDepth/2;pad.userData.landingDeck=true;group.add(pad);
 const ring=new THREE.Mesh(new THREE.TorusGeometry(padRadius*.83,.0018,5,80),beacon);ring.rotation.x=Math.PI/2;ring.position.y=.015;group.add(ring);
 for(const x of [-.027,.027]){const bar=new THREE.Mesh(new THREE.BoxGeometry(.006,.001,.068),beacon);bar.position.set(x,.015,0);group.add(bar)}
 const center=new THREE.Mesh(new THREE.BoxGeometry(.058,.001,.006),beacon);center.position.set(0,.015,0);group.add(center);
 const place=(object,x,z)=>{
  const direction=new THREE.Vector3(x,body.radius,z).normalize(),a=axes[0],b=axes[1],c=axes[2],radius=body.radius/Math.sqrt((direction.x/a)**2+(direction.y/b)**2+(direction.z/c)**2);
  const point=direction.multiplyScalar(radius),normal=new THREE.Vector3(point.x/(a*a),point.y/(b*b),point.z/(c*c)).normalize();
  object.position.copy(point).sub(new THREE.Vector3(0,body.radius+BASE_ORIGIN_OFFSET_KM,0));object.quaternion.setFromUnitVectors(UP,normal);group.add(object);
 };
 const layout=[{kind:'habitat',x:-.34,z:-.12,w:.15,h:.055,d:.11},{kind:'hangar',x:.34,z:-.22,w:.19,h:.065,d:.14},{kind:'habitat',x:-.24,z:-.39,w:.13,h:.08,d:.12},{kind:'tower',x:.28,z:-.49,w:.05,h:.18,d:.05},{kind:'solar',x:.52,z:-.12,w:.17,h:.026,d:.12}];
 const jitter=((seed%1000)/1000-.5)*.025;
 for(const q of layout){q.x=(q.x+Math.sign(q.x)*jitter)*campScale;q.z*=campScale;const building=new THREE.Group();building.userData.baseStructure=q.kind;
  if(q.kind==='tower'){
   const foot=new THREE.Mesh(new THREE.CylinderGeometry(.024,.038,.025,8),dark);foot.position.y=.0125;building.add(foot);
   const column=new THREE.Mesh(new THREE.CylinderGeometry(.013,.022,.14,8),trim);column.position.y=.09;building.add(column);
   const cap=new THREE.Mesh(new THREE.CylinderGeometry(.033,.033,.025,12),ivory);cap.position.y=.15;building.add(cap);
   const mast=new THREE.Mesh(new THREE.CylinderGeometry(.0018,.003,.095,6),trim);mast.position.y=.207;building.add(mast);
   const dish=new THREE.Mesh(new THREE.SphereGeometry(.028,16,8,0,Math.PI*2,0,Math.PI*.45),ivory);dish.rotation.x=.75;dish.position.set(0,.186,.012);building.add(dish);
   const lamp=new THREE.Mesh(new THREE.SphereGeometry(.003,6,4),beacon);lamp.position.y=.257;building.add(lamp);
  }else if(q.kind==='solar'){
   for(let i=0;i<2;i++){
    const p=new THREE.Mesh(new THREE.BoxGeometry(.17,.003,.05),new THREE.MeshStandardMaterial({color:0x1b3e67,roughness:.32,metalness:.5}));p.rotation.x=.22;p.position.set(0,.028,(i-.5)*.07);building.add(p);
    const stand=new THREE.Mesh(new THREE.CylinderGeometry(.003,.004,.028,6),trim);stand.position.set(0,.014,(i-.5)*.07);building.add(stand);
   }
  }else{
   const foundation=new THREE.Mesh(new THREE.BoxGeometry(q.w+.004,.008,q.d+.004),dark);foundation.position.y=-.003;building.add(foundation);
   const shell=new THREE.Mesh(new THREE.BoxGeometry(q.w,q.h,q.d),ivory);shell.position.y=q.h/2;building.add(shell);
   const roof=new THREE.Mesh(new THREE.BoxGeometry(q.w+.008,.009,q.d+.008),dark);roof.position.y=q.h+.0045;building.add(roof);
   for(let x=-q.w/2+.015;x<q.w/2;x+=.028){const win=new THREE.Mesh(new THREE.BoxGeometry(.018,.012,.001),glass);win.position.set(x,q.h*.62,q.d*.5+.0006);building.add(win);}
   if(q.kind==='hangar'){const door=new THREE.Mesh(new THREE.BoxGeometry(q.w*.62,q.h*.75,.002),dark);door.position.set(0,q.h*.375,q.d*.5+.001);building.add(door);}
   // Low parapets recall a fortified lunar outpost without covering the ship.
   for(const x of [-1,1])for(const z of [-1,1]){const corner=new THREE.Mesh(new THREE.BoxGeometry(.022,.018,.022),trim);corner.position.set(x*(q.w/2-.011),q.h+.014,z*(q.d/2-.011));building.add(corner);}
  }
  building.scale.setScalar(campScale);place(building,q.x,q.z);
 }
 group.userData={surfaceBase:true,bodyId:body.id,layout,padRadius,deckHeightKm:BASE_ORIGIN_OFFSET_KM+.014,axes};return group;
}

// Ring radii are in Saturn radii. A broad C/B/A structure and a real Cassini
// division remain distinguishable at every level of detail; fine stripes are
// a display approximation, not measured individual ringlets.
export function saturnRingProfile(r,footprint=0){
 if(r<1.23||r>2.36)return{alpha:0,color:[204,189,155]};
 let alpha=.30,color=[145,135,119];
 if(r>=1.52&&r<1.95){alpha=.86;color=[221,204,166]}
 else if(r>=1.95&&r<2.025){alpha=.025;color=[105,101,96]}
 else if(r>=2.025&&r<2.27){alpha=.64;color=[198,182,148]}
 else if(r>=2.27){alpha=r>2.318&&r<2.327?.4:.035;color=[195,182,155]}
 const fine=(.045*Math.sin(r*620)+.025*Math.sin(r*1350))*(1-smooth(footprint/.02)),broad=.055*Math.sin(r*95);
 return{alpha:clamp(alpha*(1+fine+broad*.55)),color:color.map(c=>c*(.95+broad+fine*.5))};
}

export function intersectRing(origin,direction,ring){
 const delta=ring.center.clone().sub(origin),den=direction.dot(ring.normal);if(Math.abs(den)<1e-12)return null;
 const distance=delta.dot(ring.normal)/den;if(distance<=0)return null;
 const point=origin.clone().addScaledVector(direction,distance),r=point.distanceTo(ring.center)/ring.radius;
 if(r<1.23||r>2.36)return null;
 return {distance,r,point};
}

export const RING_FRAGMENT=`
uniform vec3 uLight;varying vec3 vPosition;varying vec3 vNormal;
#include <common>
#include <logdepthbuf_pars_fragment>
void main(){
 #include <logdepthbuf_fragment>
 float r=length(vPosition.xy);float a=.3;vec3 c=vec3(.57,.53,.47);
 if(r<1.23||r>2.36)discard;
 if(r>=1.52&&r<1.95){a=.86;c=vec3(.867,.8,.651);}
 else if(r>=1.95&&r<2.025){a=.025;c=vec3(.412,.396,.376);}
 else if(r>=2.025&&r<2.27){a=.64;c=vec3(.776,.714,.58);}
 else if(r>=2.27){a=(r>2.318&&r<2.327)?.4:.035;c=vec3(.765,.714,.608);}
 float fine=(.045*sin(r*620.)+.025*sin(r*1350.))*(1.-smoothstep(0.,.02,fwidth(r))),broad=.055*sin(r*95.);
 c*=.95+broad+fine*.5;float illumination=.55+.45*abs(dot(normalize(vNormal),normalize(uLight)));
 gl_FragColor=vec4(c*illumination,clamp(a*(1.+fine+broad*.55),0.,1.));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export function createSaturnRings(){
 const material=new THREE.ShaderMaterial({vertexShader:`varying vec3 vPosition;varying vec3 vNormal;
#include <common>
#include <logdepthbuf_pars_vertex>
void main(){vPosition=position;vNormal=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
#include <logdepthbuf_vertex>
}`,fragmentShader:RING_FRAGMENT,uniforms:{uLight:{value:new THREE.Vector3(1,1,1)}},transparent:true,side:THREE.DoubleSide,depthWrite:false});
 const ring=new THREE.Mesh(new THREE.RingGeometry(1.23,2.36,256,1),material);ring.rotation.x=Math.PI/2;ring.rotation.z=.47;ring.userData.celestialRing=true;return ring;
}
