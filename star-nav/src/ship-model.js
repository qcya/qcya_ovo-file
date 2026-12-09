import * as THREE from 'three';

// Ship coordinates: +Z is the bow, +Y is the dorsal side. Each propulsion
// nacelle is a real child transform, so its bell and plume rotate together.
function loft(rings,material){
 const vertices=[],indices=[],segments=16;
 for(const [z,rx,ry,y0=0] of rings)for(let i=0;i<segments;i++){
  const a=i/segments*Math.PI*2;
  vertices.push(Math.sin(a)*rx,Math.cos(a)*ry+y0,z);
 }
 for(let j=0;j<rings.length-1;j++)for(let i=0;i<segments;i++){
  const a=j*segments+i,b=j*segments+(i+1)%segments,c=a+segments,d=b+segments;
  indices.push(a,b,c,b,d,c);
 }
 for(let i=1;i<segments-1;i++){indices.push(0,i+1,i);const k=(rings.length-1)*segments;indices.push(k,k+i,k+i+1);}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);geometry.computeVertexNormals();return new THREE.Mesh(geometry,material);
}
function box(x,y,z,material,px=0,py=0,pz=0){const m=new THREE.Mesh(new THREE.BoxGeometry(x,y,z),material);m.position.set(px,py,pz);return m;}
function cylinder(radius,back,length,material){const m=new THREE.Mesh(new THREE.CylinderGeometry(radius,back,length,16,1),material);m.rotation.x=Math.PI/2;return m;}
function beam(a,b,r,material){const d=b.clone().sub(a),m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d.length(),8),material);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());return m;}
export function createShip(){
 const group=new THREE.Group();
 const hull=new THREE.MeshStandardMaterial({color:0xbfcfd5,roughness:.45,metalness:.48});
 const lightHull=new THREE.MeshStandardMaterial({color:0xe8edf0,roughness:.4,metalness:.4});
 const dark=new THREE.MeshStandardMaterial({color:0x223646,roughness:.48,metalness:.7});
 const steel=new THREE.MeshStandardMaterial({color:0x637988,roughness:.38,metalness:.76});
 const glass=new THREE.MeshStandardMaterial({color:0x103a51,roughness:.12,metalness:.7,emissive:0x123f59,emissiveIntensity:.5});
 const trim=new THREE.MeshBasicMaterial({color:0x82d7ee});
 // A deep pressure hull, tapered bow and raised inhabited dorsal section.
 group.add(loft([[1.38,.035,.045,.02],[1.2,.21,.17,.015],[.75,.40,.28,.02],[.08,.48,.34,.01],[-.7,.43,.31,-.005],[-1.17,.3,.25,-.015],[-1.31,.2,.16,-.01]],hull));
 group.add(loft([[.85,.19,.10,.30],[.45,.30,.18,.36],[-.40,.30,.19,.36],[-.82,.20,.12,.31]],lightHull));
 group.add(loft([[1.16,.14,.08,.19],[.84,.27,.12,.27],[.52,.27,.10,.35]],glass));
 group.add(box(.10,.07,1.08,dark,0,.565,-.20));
 group.add(box(.24,.16,1.72,steel,0,-.30,-.12));
 // Distinct deck windows and load-bearing engine pylons rather than flat wings.
 const nacelles=[],landingGear=new THREE.Group();group.add(landingGear);
 for(const side of [-1,1]){
  for(let i=0;i<6;i++)group.add(box(.023,.055,.09,glass,side*.305,.40,.35-i*.165));
  for(let i=0;i<3;i++)group.add(box(.025,.065,.11,glass,side*.45,.045,.15-i*.24));
  const pylon=loft([[.38,.27,.07,0],[-.08,.43,.12,0],[-.5,.34,.09,0]],steel);pylon.position.set(side*.6,-.04,-.08);group.add(pylon);
  const fairing=box(.38,.12,.65,lightHull,side*.58,.06,-.18);fairing.rotation.y=side*.12;group.add(fairing);
  const pivot=new THREE.Group();pivot.position.set(side*.99,.04,-.19);group.add(pivot);
  const body=cylinder(.19,.22,1.25,steel);pivot.add(body);
  const shroud=loft([[.72,.08,.08],[.55,.19,.19],[.20,.20,.20],[-.48,.22,.22],[-.66,.18,.18]],lightHull);pivot.add(shroud);
  const joint=new THREE.Mesh(new THREE.CylinderGeometry(.15,.15,.16,16),dark);joint.rotation.z=Math.PI/2;joint.position.set(-side*.18,0,0);pivot.add(joint);
  const bell=new THREE.Mesh(new THREE.CylinderGeometry(.17,.24,.24,20,1,true),dark);bell.rotation.x=Math.PI/2;bell.position.z=-.72;pivot.add(bell);
  const lip=new THREE.Mesh(new THREE.TorusGeometry(.24,.025,8,20),steel);lip.position.z=-.845;pivot.add(lip);
  for(const z of [.37,.04,-.29]){const band=new THREE.Mesh(new THREE.TorusGeometry(.202,.018,6,16),dark);band.position.z=z;pivot.add(band);}
  const plume=new THREE.Group();plume.position.z=-.845;pivot.add(plume);
  const halo=new THREE.Mesh(new THREE.ConeGeometry(.20,.88,18,1,true),new THREE.MeshBasicMaterial({color:0x7fd9ff,transparent:true,opacity:.34,depthWrite:false,blending:THREE.AdditiveBlending}));halo.rotation.x=-Math.PI/2;halo.position.z=-.44;plume.add(halo);
  const core=new THREE.Mesh(new THREE.ConeGeometry(.12,.48,16,1,true),new THREE.MeshBasicMaterial({color:0xd6faff,transparent:true,opacity:.8,depthWrite:false,blending:THREE.AdditiveBlending}));core.rotation.x=-Math.PI/2;core.position.z=-.24;plume.add(core);
  const throat=new THREE.Mesh(new THREE.CircleGeometry(.17,20),new THREE.MeshBasicMaterial({color:0x9ce7ff,side:THREE.DoubleSide}));throat.position.z=-.003;plume.add(throat);
  const beacon=new THREE.Mesh(new THREE.SphereGeometry(.028,8,6),new THREE.MeshBasicMaterial({color:side<0?0xff7967:0x73f4c4}));beacon.position.set(side*1.22,.08,-.25);group.add(beacon);
  nacelles.push({pivot,plume});
  // Articulated-looking landing struts physically reach the pad when parked.
  for(const z of [.61,-.74]){
   const upper=new THREE.Vector3(side*.32,-.23,z),foot=new THREE.Vector3(side*.59,-.95,z-.06);
   landingGear.add(beam(upper,foot,.038,steel));landingGear.add(beam(upper.clone().add(new THREE.Vector3(0,0,-.18)),foot,.022,dark));
   landingGear.add(box(.20,.035,.28,dark,foot.x,-.965,foot.z));
  }
 }
 const brake=new THREE.Group();group.add(brake);
 for(const x of [-.3,.3]){const p=new THREE.Mesh(new THREE.ConeGeometry(.07,.36,12,1,true),new THREE.MeshBasicMaterial({color:0x99e3ff,transparent:true,opacity:.5,depthWrite:false,blending:THREE.AdditiveBlending}));p.rotation.x=Math.PI/2;p.position.set(x,-.13,1.15);brake.add(p);}
 // Aft reactor cover, heat-sink fins and a proper raised bridge silhouette.
 group.add(loft([[-.64,.26,.15,.13],[-1.19,.22,.13,.08],[-1.34,.16,.10,.04]],dark));
 for(const x of [-.17,.17])for(let i=0;i<5;i++)group.add(box(.025,.085,.26,steel,x,.28,-.71-i*.08));
 for(const side of [-1,1])group.add(box(.025,.018,.8,trim,side*.34,.225,-.12));
 group.userData={nacelles,brake,landingGear,modelForward:'+Z',modelLengthUnits:2.76};
 return group;
}
export function actuateShip(ship,{tilt=0,thrust=false,brake=false,altitudeKm=100,parked=false,wallTime=0}){
 for(const n of ship.userData.nacelles){
  n.pivot.rotation.x=-tilt;n.plume.visible=thrust&&!parked;
  const clearance=Math.min(1,.30+Math.max(0,altitudeKm)/.08);
  n.plume.scale.z=(tilt>.5?clearance:1)*(1+.025*Math.sin(wallTime*19));
 }
 const gear=Math.max(0,Math.min(1,(altitudeKm-.04)/.31)),blend=gear*gear*(3-2*gear);ship.userData.landingGear.scale.y=parked?1:1-blend*.75;
 ship.userData.brake.visible=brake&&!parked;
 ship.userData.nozzleTilt=tilt;
}
