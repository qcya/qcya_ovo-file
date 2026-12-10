import * as THREE from 'three';

// Original passenger lifting-body shuttle, informed by the complete fuselage
// proportions of NASA's HL-20 / Dream Chaser research, not either real vehicle.
// Reference: https://www.nasa.gov/image-article/hl-20/
// +Z = bow / forward; +Y = dorsal. Lift exhaust is -Y with at most 35° aft
// vectoring. The independent cruise engines always exhaust along -Z.
const TAU=Math.PI*2,MAX_LIFT_VECTOR=35*Math.PI/180;
const clamp=x=>Math.max(0,Math.min(1,Number.isFinite(x)?x:0));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const SECTIONS=[
 [1.56,.035,.035,.030,.015],[1.51,.14,.075,.060,.020],
 [1.34,.30,.150,.115,.030],[1.10,.46,.235,.180,.040],
 [.82,.58,.315,.230,.045],[.48,.66,.365,.270,.040],
 [.04,.70,.385,.290,.030],[-.42,.70,.365,.280,.020],
 [-.78,.65,.305,.245,.010],[-1.08,.55,.235,.210,0],
 [-1.27,.46,.195,.180,0],[-1.36,.43,.180,.170,0]
];
function material(color,roughness=.62,metalness=.1){return new THREE.MeshStandardMaterial({color,roughness,metalness});}
function box(w,h,d,mat,x=0,y=0,z=0){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);return m;}
function beam(a,b,r,mat){const delta=b.clone().sub(a),mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,delta.length(),8),mat);mesh.position.copy(a).add(b).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(V(0,1,0),delta.normalize());return mesh;}
function section(z){
 if(z>=SECTIONS[0][0])return SECTIONS[0];
 for(let i=1;i<SECTIONS.length;i++)if(z>=SECTIONS[i][0]){const a=SECTIONS[i-1],b=SECTIONS[i],t=(a[0]-z)/(a[0]-b[0]);return a.map((v,j)=>j===0?z:v+(b[j]-v)*t);}
 return SECTIONS.at(-1);
}
function hullPoint(z,theta,offset=0){
 const [,rx,top,bottom,cy]=section(z),s=Math.sin(theta),c=Math.cos(theta);
 const x=Math.sign(s)*Math.pow(Math.abs(s),.88)*rx,y=cy+(c>=0?top*Math.pow(c,.82):bottom*c);
 return V(x+Math.sin(theta)*offset,y+Math.cos(theta)*offset,z);
}
function bottomY(x,z){const [,rx,,bottom,cy]=section(z),s=Math.pow(Math.min(.999,Math.abs(x)/rx),1/.88);return cy-bottom*Math.sqrt(1-s*s);}
function hullMesh(upper,lower){
 const segments=40,vertices=[],buckets=[[],[]];
 for(const [z]of SECTIONS)for(let i=0;i<segments;i++)vertices.push(...hullPoint(z,i/segments*TAU).toArray());
 for(let j=0;j<SECTIONS.length-1;j++)for(let i=0;i<segments;i++){
  const a=j*segments+i,b=j*segments+(i+1)%segments,c=a+segments,d=b+segments,mi=Math.cos((i+.5)/segments*TAU)<-.18?1:0;
  buckets[mi].push(a,b,c,b,d,c);
 }
 for(let i=1;i<segments-1;i++){buckets[0].push(0,i+1,i);const k=(SECTIONS.length-1)*segments;buckets[1].push(k,k+i,k+i+1);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex([...buckets[0],...buckets[1]]);g.addGroup(0,buckets[0].length,0);g.addGroup(buckets[0].length,buckets[1].length,1);g.computeVertexNormals();
 const mesh=new THREE.Mesh(g,[upper,lower]);mesh.name='continuous pressure hull';mesh.userData.structuralHull=true;return mesh;
}
function surfacePatch({theta0,theta1,zFront,zRear,offset=.005,columns=7,rows=3},mat){
 const vertices=[],indices=[];
 for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){const u=i/columns,v=j/rows,theta=theta0+(theta1-theta0)*u,a=typeof zFront==='function'?zFront(u):zFront,b=typeof zRear==='function'?zRear(u):zRear;vertices.push(...hullPoint(a+(b-a)*v,theta,offset).toArray());}
 const add=(a,b,c)=>{const A=V(...vertices.slice(a*3,a*3+3)),B=V(...vertices.slice(b*3,b*3+3)),C=V(...vertices.slice(c*3,c*3+3)),mid=A.clone().add(B).add(C).divideScalar(3),radial=V(mid.x,mid.y-section(mid.z)[4],0);if(B.clone().sub(A).cross(C.clone().sub(A)).dot(radial)<0)[b,c]=[c,b];indices.push(a,b,c);};
 for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){const a=j*(columns+1)+i,b=a+1,c=a+columns+1,d=c+1;add(a,b,c);add(b,d,c);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();return new THREE.Mesh(g,mat);
}
function prism(points,thickness,mat){
 const vertices=[],indices=[],n=points.length;
 for(const face of [-1,1])for(const [x,y,z]of points)vertices.push(x,y+face*thickness*.5,z);
 const center=V(0,0,0);for(const p of points)center.add(V(...p));center.divideScalar(n);
 const add=(a,b,c)=>{const A=V(...vertices.slice(a*3,a*3+3)),B=V(...vertices.slice(b*3,b*3+3)),C=V(...vertices.slice(c*3,c*3+3));if(B.clone().sub(A).cross(C.clone().sub(A)).dot(A.clone().add(B).add(C).divideScalar(3).sub(center))<0)[b,c]=[c,b];indices.push(a,b,c);};
 for(let i=1;i<n-1;i++){add(0,i,i+1);add(n,n+i,n+i+1);}
 for(let i=0;i<n;i++){const k=(i+1)%n;add(i,k,n+i);add(k,n+k,n+i);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(indices);const flat=g.toNonIndexed();flat.computeVertexNormals();return new THREE.Mesh(flat,mat);
}
function plume(radius,length){
 const group=new THREE.Group();group.userData.effect=true;
 for(const [r,l,color,opacity]of [[radius,length,0x74c7ee,.12],[radius*.49,length*.75,0xc8eeff,.34]]){
  const m=new THREE.Mesh(new THREE.ConeGeometry(r,l,12,1,true),new THREE.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}));m.rotation.z=Math.PI;m.position.y=-l*.5;m.userData.effect=true;group.add(m);
 }
 const core=new THREE.Mesh(new THREE.CircleGeometry(radius*.72,16),new THREE.MeshBasicMaterial({color:0xb8edff,side:THREE.DoubleSide}));core.rotation.x=Math.PI/2;core.position.y=-.002;core.userData.effect=true;group.add(core);group.visible=false;return group;
}
function nozzle(radius,length,steel,dark){
 const pivot=new THREE.Group();
 const bell=new THREE.Mesh(new THREE.CylinderGeometry(radius*.58,radius,length,16,1,true),steel);bell.position.y=-length*.5;pivot.add(bell);
 const innerMat=dark.clone();innerMat.side=THREE.BackSide;const inner=new THREE.Mesh(new THREE.CylinderGeometry(radius*.53,radius*.88,length*.96,16,1,true),innerMat);inner.position.y=-length*.51;pivot.add(inner);
 const lip=new THREE.Mesh(new THREE.TorusGeometry(radius,.008,5,20),steel);lip.rotation.x=Math.PI/2;lip.position.y=-length;pivot.add(lip);
 const throat=new THREE.Mesh(new THREE.CircleGeometry(radius*.57,16),dark);throat.rotation.x=Math.PI/2;throat.position.y=-.008;pivot.add(throat);
 const flame=plume(radius*.88,radius*6.2);flame.position.y=-length-.004;pivot.add(flame);
 return{pivot,plume:flame,length};
}
function liftBay(ship,x,z,steel,dark,thermal){
 const y=bottomY(x,z),housing=new THREE.Group();housing.position.set(x,y,z);ship.add(housing);
 // The shallow dark well and split doors are tangent to the belly. Only the
 // nozzle lip moves a little below it during hover; no exterior tank or ball.
 const roll=(x>0?-1:1)*.26;
 const skin=new THREE.Group();skin.rotation.z=roll;housing.add(skin);
 const rim=box(.244,.012,.282,dark,0,-.006,0);skin.add(rim);
 const opening=box(.218,.006,.254,dark,0,-.014,0);skin.add(opening);
 const doors=[];
 for(const side of [-1,1]){const door=box(.119,.012,.278,thermal,side*.060,-.018,0);skin.add(door);doors.push({mesh:door,side});}
 const lift=nozzle(.076,.080,steel,dark);housing.add(lift.pivot);
 lift.pivot.position.y=.068;lift.pivot.visible=false;
 housing.name=`lift bay ${x<0?'port':'starboard'} ${z>0?'fore':'aft'}`;
 return{...lift,housing,skin,opening,doors,surfaceY:y,baseX:x,baseZ:z};
}
function physicalBounds(ship){
 ship.updateMatrixWorld(true);const bounds=new THREE.Box3();
 ship.traverseVisible(o=>{if(!o.isMesh||o.userData.effect)return;o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));});
 return bounds;
}
export function createShip(){
 const ship=new THREE.Group();ship.name='Xinghai integrated passenger shuttle';
 const pearl=material(0xdde4e3,.60,.12),ceramic=material(0xe9ece8,.64,.06),thermal=material(0x26343e,.86,.06),steel=material(0x788b96,.48,.48),dark=material(0x12212a,.80,.08),frame=material(0x354852,.7,.15),accent=material(0xb68a56,.64,.2);
 const glass=new THREE.MeshStandardMaterial({color:0x173d50,roughness:.14,metalness:.55,emissive:0x0b2632,emissiveIntensity:.18});
 ship.add(hullMesh(pearl,thermal));
 // Two flush forward panes follow the nose surface exactly. Narrow seals and
 // a structural centre post replace the separate raised V0.9 black canopy.
 for(const side of [-1,1]){
  const config={theta0:side*.035,theta1:side*1.035,zFront:u=>1.235-u*.125,zRear:u=>.870-u*.145};
  const seal=surfacePatch({...config,theta0:side*.018,theta1:side*1.063,zFront:u=>1.248-u*.125,zRear:u=>.854-u*.145,offset:.004},frame);seal.name='flush forward glazing seal';ship.add(seal);
  const pane=surfacePatch({...config,offset:.007},glass);pane.name='flush forward window';pane.userData.glazing=true;ship.add(pane);
  for(const z of [.43,.08,-.27,-.62]){
   ship.add(surfacePatch({theta0:side*1.105,theta1:side*1.335,zFront:z+.087,zRear:z-.087,offset:.004,columns:3,rows:2},frame));
   const p=surfacePatch({theta0:side*1.13,theta1:side*1.31,zFront:z+.071,zRear:z-.071,offset:.007,columns:3,rows:2},glass);p.userData.glazing=true;ship.add(p);
  }
  // Short aft control surfaces merge inside the broad pressure hull. Their
  // tips only rise 0.16 units; there are no tall triangular tail boards.
  ship.add(prism([[side*.53,-.010,.18],[side*.78,-.022,-.47],[side*1.00,.005,-1.14],[side*.98,.025,-1.37],[side*.43,-.005,-1.34]],.056,pearl));
  ship.add(prism([[side*.87,.012,-.94],[side*1.045,.158,-1.24],[side*1.015,.168,-1.43],[side*.78,.018,-1.34]],.025,ceramic));
  const inset=prism([[side*.79,.028,-1.14],[side*.94,.035,-1.25],[side*.92,.043,-1.34],[side*.68,.025,-1.32]],.007,thermal);ship.add(inset);
  // A restrained side identification stripe follows the hull, not a bar hung
  // beside it. Port/starboard navigation lights remain tiny functional marks.
  ship.add(surfacePatch({theta0:side*1.39,theta1:side*1.42,zFront:.40,zRear:-.88,offset:.006,columns:1,rows:6},accent));
  const lamp=new THREE.Mesh(new THREE.SphereGeometry(.013,7,5),new THREE.MeshBasicMaterial({color:side<0?0xe16c5e:0x78c8ab}));lamp.position.set(side*.988,.028,-1.33);ship.add(lamp);
 }
 // Aft heat-exchanger slots follow the shell. The main roof remains a single
 // clean pressure surface, rather than overlapping flat decorative panels.
 for(const side of [-1,1])for(let i=0;i<3;i++)ship.add(surfacePatch({theta0:side*(.45+i*.10),theta1:side*(.49+i*.10),zFront:-.91,zRear:-1.19,offset:.005,columns:1,rows:2},thermal));
 const liftBays=[];for(const x of [-.34,.34])for(const z of [.49,-.65])liftBays.push(liftBay(ship,x,z,steel,dark,thermal));
 // A separate pair of aft main engines stays integrated into the tail face.
 const mainEngines=[];
 for(const x of [-.235,.235]){const e=nozzle(.136,.155,steel,dark);e.pivot.rotation.x=Math.PI/2;e.pivot.position.set(x,-.018,-1.305);e.pivot.name='independent aft main engine';ship.add(e.pivot);mainEngines.push(e);}
 const tailPanel=box(.105,.15,.012,thermal,0,.015,-1.368);ship.add(tailPanel);
 const landingGear=new THREE.Group(),gearLegs=[];ship.add(landingGear);
 for(const [x,z]of [[0,1.00],[-.49,-.68],[.49,-.68]]){
  const side=Math.sign(x),mount=new THREE.Group();mount.position.set(x,-.18,z);landingGear.add(mount);
  mount.add(beam(V(0,.035,0),V(side*.055,-.33,-.025),.024,steel));
  mount.add(beam(V(0,-.025,-.11),V(side*.055,-.295,-.025),.011,dark));
  mount.add(box(x===0?.145:.195,.040,.23,thermal,side*.055,-.35,-.025));
  const door=box(x===0?.17:.19,.012,.30,thermal,x,bottomY(x,z)-.010,z);ship.add(door);gearLegs.push({mount,side,door});
 }
 const brake=new THREE.Group();ship.add(brake);brake.visible=false;
 for(const side of [-1,1]){const jet=plume(.026,.22);jet.visible=true;jet.rotation.x=-Math.PI/2;jet.position.set(side*.29,-.105,1.23);brake.add(jet);}
 ship.userData={liftBays,nacelles:liftBays,mainEngines,landingGear,gearLegs,brake,modelForward:'+Z',modelUp:'+Y',maxLiftVectorRadians:MAX_LIFT_VECTOR,actuationVersion:2,design:'original integrated passenger lifting body',reference:'NASA HL-20 lifting-body proportions'};
 actuateShip(ship,{parked:true,liftDeploy:0,liftThrust:0,mainThrust:0,gearDeploy:1});
 const landed=physicalBounds(ship);
 actuateShip(ship,{liftDeploy:0,liftThrust:0,mainThrust:0,gearDeploy:0});const cruise=physicalBounds(ship);
 const metrics={lengthUnits:landed.max.z-landed.min.z,widthUnits:landed.max.x-landed.min.x,heightUnits:landed.max.y-landed.min.y,parkedMinY:landed.min.y,gearRetractedMinY:cruise.min.y,landedClearanceUnits:-landed.min.y};
 Object.assign(ship.userData,{modelLengthUnits:metrics.lengthUnits,groundClearanceUnits:metrics.landedClearanceUnits,geometryMetrics:metrics});
 actuateShip(ship,{parked:true,liftDeploy:0,liftThrust:0,mainThrust:0,gearDeploy:1});return ship;
}
export function actuateShip(ship,options={}){
 const {parked=false,altitudeKm=100,wallTime=0,brake=false}=options;
 // All explicit controls are in [0,1]. liftVector is a fraction of a quarter
 // turn (0 down, 1 aft), with a physical 35-degree limit for these lift units.
 // New explicit API. Legacy tilt/thrust remains accepted while the renderer
 // is upgraded: tilt π/2 means hover, tilt 0 means aft main-engine cruise.
 const legacyTilt=options.tilt??0,legacyThrust=options.thrust?1:0;
 const liftDeploy=clamp(options.liftDeploy??(!parked&&legacyTilt>.28?1:0));
 const liftThrust=clamp(options.liftThrust??(!parked&&legacyTilt>.28?legacyThrust:0));
 const mainThrust=clamp(options.mainThrust??(!parked&&legacyTilt<=.28?legacyThrust:0));
 const liftVector=clamp(options.liftVector??(parked||liftDeploy===0?0:(Math.PI/2-legacyTilt)/(Math.PI/2)));
 const gearDeploy=clamp(options.gearDeploy??(parked?1:1-smooth((altitudeKm-.018)/.09)));
 const doorOpen=smooth(liftDeploy/.43),extension=smooth((liftDeploy-.26)/.74),angle=Math.min(MAX_LIFT_VECTOR,liftVector*Math.PI/2);
 for(const bay of ship.userData.liftBays){
  bay.opening.visible=doorOpen>.003;
  for(const {mesh,side}of bay.doors){mesh.position.x=side*(.060+doorOpen*.125);mesh.position.y=-.018+doorOpen*.035;mesh.visible=doorOpen<.998;}
  bay.pivot.position.y=.068-extension*.120;bay.pivot.rotation.x=angle;
  bay.pivot.visible=extension>.002;
  const on=liftThrust>.002&&extension>.90&&!parked;bay.plume.visible=on;
  bay.plume.scale.y=(.30+.70*liftThrust)*(1+.015*Math.sin(wallTime*17));
 }
 for(const engine of ship.userData.mainEngines){engine.plume.visible=mainThrust>.002&&!parked;engine.plume.scale.y=(.36+.95*mainThrust)*(1+.012*Math.sin(wallTime*19));}
 const gear=smooth(gearDeploy);
 for(const leg of ship.userData.gearLegs){leg.mount.visible=gear>.002;leg.mount.position.y=-.18+(1-gear)*.11;leg.mount.rotation.z=-leg.side*(1-gear)*1.38;leg.mount.rotation.x=leg.side===0?(1-gear)*1.35:0;leg.door.visible=gear<.10;}
 ship.userData.landingGear.visible=gear>.002;
 ship.userData.brake.visible=!!brake&&!parked;
 ship.userData.nozzleTilt=Math.PI/2-angle;
 ship.userData.liftExhaustLocal=[0,-Math.cos(angle),-Math.sin(angle)];
 ship.userData.mainExhaustLocal=[0,0,-1];
 ship.userData.actuation={liftDeploy,liftThrust,mainThrust,liftVector,gearDeploy,doorOpen,extension,liftVectorRadians:angle};
}
