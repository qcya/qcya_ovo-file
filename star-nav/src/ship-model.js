import * as THREE from 'three';

// Original future lifting-body transport. Proportions are informed by NASA's
// HL-20 / Dream Chaser studies, not a reconstruction of either actual vehicle.
// +Z is the nose, +Y is dorsal. A vector nozzle's local -Z is its exhaust axis.
const TAU=Math.PI*2;
const vec=(x,y,z)=>new THREE.Vector3(x,y,z);
function material(color,roughness=.65,metalness=.12){return new THREE.MeshStandardMaterial({color,roughness,metalness});}
function box(x,y,z,mat,px=0,py=0,pz=0){const m=new THREE.Mesh(new THREE.BoxGeometry(x,y,z),mat);m.position.set(px,py,pz);return m;}
function beam(a,b,r,mat){const d=b.clone().sub(a),m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d.length(),8),mat);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(vec(0,1,0),d.normalize());return m;}

function hullLoft(rings,materials,{segments=40,belly=true}={}){
 const vertices=[],indices=[],groups=[];
 for(const [z,rx,top,bottom,cy=0] of rings)for(let i=0;i<segments;i++){
  const angle=i/segments*TAU,c=Math.cos(angle),s=Math.sin(angle);
  // A full pressure volume with broad shoulders and a slightly flattened keel.
  vertices.push(Math.sign(s)*Math.pow(Math.abs(s),.90)*rx,cy+(c>=0?top*Math.pow(c,.85):bottom*c),z);
 }
 const add=(a,b,c,mi)=>{groups.push({start:indices.length,count:3,materialIndex:mi});indices.push(a,b,c);};
 for(let j=0;j<rings.length-1;j++)for(let i=0;i<segments;i++){
  const a=j*segments+i,b=j*segments+(i+1)%segments,c=a+segments,d=b+segments;
  const mi=belly&&Math.cos((i+.5)/segments*TAU)<-.20?1:0;
  add(a,b,c,mi);add(b,d,c,mi);
 }
 // The cross sections are listed nose to tail; fan winding follows that order.
 for(let i=1;i<segments-1;i++){add(0,i+1,i,0);const k=(rings.length-1)*segments;add(k,k+i,k+i+1,belly?1:0);}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
 for(const g of groups)geo.addGroup(g.start,g.count,g.materialIndex);
 return new THREE.Mesh(geo,materials);
}
function wing(side,mat){
 const outline=[[.36,.56],[.56,.37],[.91,-.43],[1.12,-.94],[1.10,-1.15],[.72,-1.29],[.36,-.92]].map(([x,z])=>[side*x,z]);
 if(side<0)outline.reverse();
 const shape=new THREE.Shape();outline.forEach(([x,z],i)=>i?shape.lineTo(x,z):shape.moveTo(x,z));shape.closePath();
 const g=new THREE.ExtrudeGeometry(shape,{depth:.075,bevelEnabled:true,bevelSize:.025,bevelThickness:.018,bevelSegments:2,steps:1,curveSegments:1});g.rotateX(Math.PI/2);g.translate(0,.01,0);return new THREE.Mesh(g,mat);
}
function fin(side,mat){
 // Short, swept and outward-canted stabilisers are part of the rear airframe.
 const outline=[[.03,-.54],[.53,-1.09],[.56,-1.43],[.02,-1.30]],v=[],ix=[];
 for(const face of [-1,1])for(const [y,z]of outline)v.push(side*(.58+y*.27)+face*.025,y,z);
 const faces=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
 // Correct outward winding by using the prism centre, including mirrored fins.
 const center=vec(0,0,0);for(let i=0;i<v.length;i+=3)center.add(vec(v[i],v[i+1],v[i+2]));center.divideScalar(v.length/3);
 for(let [a,b,c]of faces){const A=vec(...v.slice(a*3,a*3+3)),B=vec(...v.slice(b*3,b*3+3)),C=vec(...v.slice(c*3,c*3+3));if(B.clone().sub(A).cross(C.clone().sub(A)).dot(A.clone().add(B).add(C).divideScalar(3).sub(center))<0)[b,c]=[c,b];ix.push(a,b,c);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setIndex(ix);g.computeVertexNormals();return new THREE.Mesh(g,mat);
}
function nozzle(pivot,steel,dark){
 // Only the compact bell pivots. Its fixed shoulder fairing remains integrated
 // with the lower hull instead of rotating a large fuel-tank-shaped nacelle.
 const g=new THREE.CylinderGeometry(.065,.115,.16,20,1,true);g.rotateX(Math.PI/2);g.translate(0,0,-.095);
 pivot.add(new THREE.Mesh(g,steel));
 const innerG=new THREE.CylinderGeometry(.058,.100,.145,20,1,true);innerG.rotateX(Math.PI/2);innerG.translate(0,0,-.099);
 const inner=new THREE.Mesh(innerG,dark);inner.material=dark.clone();inner.material.side=THREE.BackSide;pivot.add(inner);
 const lip=new THREE.Mesh(new THREE.TorusGeometry(.112,.012,8,24),steel);lip.position.z=-.175;pivot.add(lip);
 const throat=new THREE.Mesh(new THREE.CircleGeometry(.062,20),dark);throat.rotation.y=Math.PI;throat.position.z=-.025;pivot.add(throat);
 const plume=new THREE.Group();plume.position.z=-.176;pivot.add(plume);
 const makePlume=(radius,length,color,opacity)=>{const m=new THREE.Mesh(new THREE.ConeGeometry(radius,length,16,1,true),new THREE.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide}));m.rotation.x=-Math.PI/2;m.position.z=-length/2;return m;};
 plume.add(makePlume(.107,.68,0x63c8f3,.22),makePlume(.055,.46,0xe0faff,.72));
 const glow=new THREE.Mesh(new THREE.CircleGeometry(.084,20),new THREE.MeshBasicMaterial({color:0xb8efff,side:THREE.DoubleSide}));glow.position.z=-.002;plume.add(glow);plume.visible=false;
 return plume;
}
export function createShip(){
 const ship=new THREE.Group();ship.name='Xinghai lifting-body transport';
 const pearl=material(0xe5e9e7,.66,.08),white=material(0xf0f1eb,.56,.1),thermal=material(0x202e37,.86,.08),steel=material(0x7b8d96,.48,.55),dark=material(0x15232d,.8,.1),accent=material(0xd49247,.65,.15);
 const glass=new THREE.MeshStandardMaterial({color:0x183747,roughness:.14,metalness:.6,emissive:0x092532,emissiveIntensity:.20});
 const body=hullLoft([
  [1.56,.025,.032,.025,-.018],[1.45,.10,.09,.065,-.015],[1.26,.22,.16,.11,-.005],
  [1.02,.33,.22,.16,.012],[.72,.43,.31,.21,.025],[.36,.50,.36,.24,.025],
  [-.04,.55,.37,.26,.02],[-.43,.57,.34,.265,.015],[-.79,.55,.28,.24,.012],
  [-1.10,.46,.22,.20,.005],[-1.32,.34,.16,.15,0],[-1.39,.26,.13,.12,0]
 ],[pearl,thermal]);ship.add(body);
 for(const side of [-1,1])ship.add(wing(side,[pearl,steel]),fin(side,pearl));
 // Continuous dark visor rises out of the nose, with two structural mullions.
 const canopy=hullLoft([[1.12,.145,.047,.025,.215],[.94,.235,.095,.025,.277],[.68,.278,.107,.025,.326],[.43,.25,.07,.025,.363]],[glass,glass],{segments:28,belly:false});ship.add(canopy);
 const canopySpine=hullLoft([[1.13,.012,.05,.01,.216],[.94,.014,.100,.01,.278],[.68,.014,.113,.01,.327],[.42,.014,.076,.01,.364]],[pearl,pearl],{segments:8,belly:false});ship.add(canopySpine);
 // Roof access panels and side cabin windows follow the volume of the hull.
 ship.add(box(.28,.013,.60,white,0,.386,-.14));
 for(const side of [-1,1]){
  for(let i=0;i<4;i++){const w=box(.014,.065,.095,glass,side*(.533-i*.006),.105,.10-i*.23);w.rotation.z=side*.13;ship.add(w);}
  const shoulder=hullLoft([[.56,.085,.06,.06],[.32,.12,.085,.085],[-.82,.12,.07,.07],[-1.13,.055,.035,.035]],[pearl,thermal],{segments:16});shoulder.position.set(side*.53,-.085,0);ship.add(shoulder);
  const stripe=box(.014,.035,.70,accent,side*.575,.065,-.46);ship.add(stripe);
  // Canted stabiliser paint is a small functional accent, not a neon outline.
  const tip=box(.055,.035,.29,thermal,side*.72,.536,-1.265);tip.rotation.z=-side*.26;ship.add(tip);
  const light=new THREE.Mesh(new THREE.SphereGeometry(.016,8,6),new THREE.MeshBasicMaterial({color:side<0?0xf06049:0x5fddb8}));light.position.set(side*1.145,-.015,-1.02);ship.add(light);
 }
 // Four shallow vector-thrust wells around the centre of mass. Fore jets sit
 // further outboard, keeping their rearward plumes clear of the aft units.
 const nacelles=[];
 for(const side of [-1,1])for(const [z,x]of [[.30,.72],[-.95,.62]]){
  const well=new THREE.Mesh(new THREE.SphereGeometry(.145,16,10),thermal);well.scale.set(1,.58,1.06);well.position.set(side*x,-.155,z);ship.add(well);
  const hinge=new THREE.Mesh(new THREE.CylinderGeometry(.10,.10,.052,14),steel);hinge.rotation.z=Math.PI/2;hinge.position.set(side*x,-.19,z);ship.add(hinge);
  const pivot=new THREE.Group();pivot.position.set(side*x,-.19,z);ship.add(pivot);const plume=nozzle(pivot,steel,dark);nacelles.push({pivot,plume});
 }
 // Two rear heat-exchanger recesses and a central service/docking cover.
 ship.add(box(.31,.17,.018,thermal,0,0,-1.399));
 for(const side of [-1,1])for(let i=0;i<4;i++)ship.add(box(.13,.013,.032,dark,side*.22,.232-i*.006,-.83-i*.070));
 const landingGear=new THREE.Group();ship.add(landingGear);
 for(const [x,z]of [[0,1.00],[-.54,-.73],[.54,-.73]]){
  const leg=new THREE.Group();leg.position.set(x,-.17,z);landingGear.add(leg);
  leg.add(beam(vec(0,0,0),vec(x===0?0:Math.sign(x)*.05,-.34,-.025),.022,steel));
  leg.add(beam(vec(0,-.04,-.12),vec(x===0?0:Math.sign(x)*.05,-.31,-.025),.012,dark));
  const foot=box(x===0?.13:.19,.035,.22,thermal,x===0?0:Math.sign(x)*.05,-.357,-.025);leg.add(foot);
 }
 const brake=new THREE.Group();ship.add(brake);
 for(const side of [-1,1]){
  const jet=new THREE.Mesh(new THREE.ConeGeometry(.032,.22,12,1,true),new THREE.MeshBasicMaterial({color:0xb0e7ff,transparent:true,opacity:.46,depthWrite:false,side:THREE.DoubleSide}));jet.rotation.x=Math.PI/2;jet.position.set(side*.26,-.12,1.29);brake.add(jet);
 }
 brake.visible=false;
 ship.userData={nacelles,brake,landingGear,modelForward:'+Z',modelLengthUnits:3.0,groundClearanceUnits:.5445,geometryMetrics:{lengthUnits:2.99,parkedMinY:-.5445,gearRetractedMinY:-.314,landedClearanceUnits:.5445},design:'original lifting-body transport',reference:'NASA HL-20 / Dream Chaser lifting-body proportions'};
 return ship;
}
export function actuateShip(ship,{tilt=0,thrust=false,brake=false,altitudeKm=100,parked=false,wallTime=0}){
 for(const n of ship.userData.nacelles){
  n.pivot.rotation.x=-tilt;n.plume.visible=thrust&&!parked;
  // A short compact hover plume lengthens with clearance; deterministic mild
  // shimmer does not change nozzle position, heading or the flight trajectory.
  const clearance=Math.min(1,.25+Math.max(0,altitudeKm)/.025);
  n.plume.scale.z=(tilt>.5?clearance:1)*(1+.018*Math.sin(wallTime*19));
 }
 const gear=Math.max(0,Math.min(1,(altitudeKm-.018)/.090)),blend=gear*gear*(3-2*gear);
 ship.userData.landingGear.scale.y=parked?1:1-blend*.90;
 ship.userData.landingGear.visible=parked||blend<.998;
 ship.userData.brake.visible=brake&&!parked;ship.userData.nozzleTilt=tilt;
}
