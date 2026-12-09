import * as THREE from 'three';

const V=a=>new THREE.Vector3().fromArray(a);
const clip=x=>Math.max(0,Math.min(1,x));
const colorRGB=c=>{const rgb=c.clone().convertLinearToSRGB();return[rgb.r*255,rgb.g*255,rgb.b*255]};
const rgba=(c,a=1)=>`rgba(${c.map(v=>Math.max(0,Math.min(255,Math.round(v)))).join(',')},${a})`;

function clipSegment(a,b,matrix){
 const p=new THREE.Vector4(a.x,a.y,a.z,1).applyMatrix4(matrix),q=new THREE.Vector4(b.x,b.y,b.z,1).applyMatrix4(matrix);
 let lo=0,hi=1;
 for(const f of [v=>v.w+v.x,v=>v.w-v.x,v=>v.w+v.y,v=>v.w-v.y,v=>v.w+v.z,v=>v.w-v.z]){
  const A=f(p),B=f(q);if(A<0&&B<0)return null;
  if((A<0)!==(B<0)){const t=A/(A-B);if(A<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);}
 }
 if(lo>hi)return null;
 return[a.clone().lerp(b,lo),a.clone().lerp(b,hi)];
}

// A true perspective software renderer for devices whose browser does not expose
// WebGL. It shares the same camera, planet meshes and ship transforms as WebGL.
// The planet is ray/sphere intersected; this is not a billboard or a flat disc.
export class SoftwareRenderer {
 constructor({canvas}){
  this.domElement=canvas;this.context=canvas.getContext('2d',{alpha:false});
  if(!this.context)throw new Error('当前浏览器无法建立图形画布');
  this.pixelRatio=1;this.width=540;this.height=960;this.info={render:{calls:0,triangles:0}};this.capabilities={getMaxAnisotropy:()=>1};
  this.buffer=document.createElement('canvas');this.bufferContext=this.buffer.getContext('2d',{willReadFrequently:true});this.textureCache=new WeakMap();
 }
 setPixelRatio(value){this.pixelRatio=Math.min(value,1.5)}
 setSize(w,h){this.width=w;this.height=h;this.domElement.width=Math.round(w*this.pixelRatio);this.domElement.height=Math.round(h*this.pixelRatio)}
 setClearColor(){}
 dispose(){}
 texturePixels(texture){
  if(!texture)return null;const im=texture.image;if(!im)return null;
  if(im.data&&im.width)return{data:im.data,width:im.width,height:im.height};
  if(!im.complete||!im.naturalWidth)return null;
  if(this.textureCache.has(texture))return this.textureCache.get(texture);
  const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;const g=cv.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);
  const result={data:g.getImageData(0,0,cv.width,cv.height).data,width:cv.width,height:cv.height};this.textureCache.set(texture,result);return result;
 }
 render(scene,camera){
  scene.updateMatrixWorld(true);camera.updateMatrixWorld();
  const width=this.width,height=this.height,ctx=this.context,pr=this.pixelRatio;
  ctx.setTransform(pr,0,0,pr,0,0);ctx.clearRect(0,0,width,height);
  const bg=colorRGB(scene.background||new THREE.Color('#040c16')),gradient=ctx.createLinearGradient(0,0,0,height);gradient.addColorStop(0,rgba(bg.map(v=>v*.55)));gradient.addColorStop(.52,rgba(bg));gradient.addColorStop(1,rgba(bg.map(v=>Math.min(255,v*1.07+3))));ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
  const vp=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),cam=camera.position.clone();
  const project=p=>{const clipP=p.clone().applyMatrix4(vp);return{x:(clipP.x*.5+.5)*width,y:(-.5*clipP.y+.5)*height,z:clipP.z}};
  const spheres=[],meshes=[],lines=[],sprites=[],stars=[];let sun=new THREE.Vector3(.3,.7,1).normalize();
  scene.traverseVisible(obj=>{
   if(obj.isDirectionalLight)sun.copy(obj.position).normalize();
   if(obj.isPoints)stars.push(obj);
   if(obj.isSprite)sprites.push(obj);
   if(obj.isLine2&&obj.userData.points)lines.push(obj);
   if(!obj.isMesh||obj.isLine2)return;
   if(obj.material?.uniforms?.uEarth){
    const center=new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld),scale=new THREE.Vector3(),rotation=new THREE.Quaternion();obj.matrixWorld.decompose(new THREE.Vector3(),rotation,scale);
    const ground=obj.parent.children.find(x=>x.userData?.surface&&x.visible);
    const u=obj.material.uniforms;spheres.push({object:obj,center,radius:scale.x,rotationInv:rotation.invert(),pixels:u.uHasMap.value>.5?this.texturePixels(u.uMap.value):null,seed:u.uSeed.value,type:u.uType.value,earth:u.uEarth.value,light:u.uLight.value.clone().normalize(),a:colorRGB(u.uColorA.value),b:colorRGB(u.uColorB.value),ground:ground?{...ground.userData.surface,opacity:ground.material.opacity}:null});
   }else if(!obj.material?.isShaderMaterial&&obj.material?.opacity!==0)meshes.push(obj);
  });
  // Background points use the same inertial directions as the WebGL scene.
  for(const obj of stars){const a=obj.geometry.attributes.position,c=obj.geometry.attributes.color;ctx.globalAlpha=obj.material.opacity;
   for(let i=0;i<a.count;i++){const p=new THREE.Vector3().fromBufferAttribute(a,i).applyMatrix4(obj.matrixWorld),q=project(p);if(q.z<1&&q.z>-1&&q.x>0&&q.x<width&&q.y>0&&q.y<height){const alpha=c?c.getX(i):.8;ctx.fillStyle=`rgba(204,225,245,${alpha})`;const r=i%11===0?1:.55;ctx.fillRect(q.x,q.y,r,r)}}
  }ctx.globalAlpha=1;
  this.drawPlanets(spheres,camera,vp,width,height,bg);
  const occluded=p=>{
   const d=p.clone().sub(cam),distance=d.length();d.multiplyScalar(1/Math.max(distance,1e-12));
   for(const s of spheres){const oc=cam.clone().sub(s.center),b=oc.dot(d),disc=b*b-oc.lengthSq()+s.radius*s.radius;if(disc>0){const hit=-b-Math.sqrt(disc);if(hit>0&&hit<distance-s.radius*.0002)return true}}
   return false;
  };
  // Navigation symbols retain a minimum readable angular size. Their position
  // remains the real projected celestial coordinate; a star's disk also shrinks
  // with distance instead of using an unchanging five-pixel sprite.
  const cameraRight=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
  for(const sprite of sprites){
   const p=new THREE.Vector3().setFromMatrixPosition(sprite.matrixWorld),q=project(p);if(q.z>1||q.z<-1||q.x<-80||q.x>width+80||q.y<-80||q.y>height+80||occluded(p))continue;
   ctx.globalAlpha=sprite.material.opacity??1;
   if(sprite.userData.symbol==='planet'){
    const r=sprite.userData.radiusPixels||3.2;ctx.beginPath();ctx.arc(q.x,q.y,r,0,Math.PI*2);ctx.fillStyle=sprite.userData.symbolColor||'#b5ccdd';ctx.fill();ctx.strokeStyle='rgba(210,232,244,.4)';ctx.lineWidth=.8;ctx.stroke();
   }else{
    const edge=project(p.clone().addScaledVector(cameraRight,sprite.userData.physicalRadius||0)),angular=Math.hypot(edge.x-q.x,edge.y-q.y),r=Math.max(2.5,Math.min(width,angular));
    const color=sprite.userData.symbolColor||'#ffe4b4',gr=ctx.createRadialGradient(q.x,q.y,r*.45,q.x,q.y,r*3.8);
    gr.addColorStop(0,color);gr.addColorStop(.20,'rgba(255,220,167,.30)');gr.addColorStop(1,'rgba(255,205,139,0)');ctx.fillStyle=gr;ctx.fillRect(q.x-r*4,q.y-r*4,r*8,r*8);
    ctx.beginPath();ctx.arc(q.x,q.y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
   }
  }ctx.globalAlpha=1;

  const triangles=[];
  for(const mesh of meshes)if(!mesh.userData.softwareGrid)this.collectTriangles(mesh,vp,cam,sun,triangles,scene.fog,occluded);
  triangles.sort((a,b)=>b.depth-a.depth);
  const drawTriangle=t=>{ctx.fillStyle=t.color;ctx.beginPath();ctx.moveTo(t.xy[0],t.xy[1]);ctx.lineTo(t.xy[2],t.xy[3]);ctx.lineTo(t.xy[4],t.xy[5]);ctx.closePath();ctx.fill();};
  for(const t of triangles)if(t.ground)drawTriangle(t);
  for(const line of lines){ctx.strokeStyle=line.material.color?.getStyle()||'#4ce5b5';ctx.lineWidth=line.material.linewidth||2;ctx.globalAlpha=line.material.opacity??1;ctx.lineCap='round';ctx.lineJoin='round';
   ctx.beginPath();const pts=line.userData.points;
   for(let i=1;i<pts.length;i++){
    const a=pts[i-1].clone().applyMatrix4(line.matrixWorld),b=pts[i].clone().applyMatrix4(line.matrixWorld),clipped=clipSegment(a,b,vp);if(!clipped)continue;
    const [first,last]=clipped;let previous=null;
    // Clip long segments before sampling. A visible short portion must survive
    // even when its original far endpoint is outside the view or depth range.
    for(let j=0;j<=6;j++){const p=first.clone().lerp(last,j/6),q=project(p);if(occluded(p)){previous=null;continue;}if(!previous)ctx.moveTo(q.x,q.y);else ctx.lineTo(q.x,q.y);previous=q;}
   }ctx.stroke();
  }ctx.globalAlpha=1;
  for(const t of triangles)if(!t.ground)drawTriangle(t);
  this.info.render.calls=triangles.length+spheres.length+lines.length;this.info.render.triangles=triangles.length;
 }
 drawPlanets(spheres,camera,vp,width,height,background){
  const bw=Math.min(320,Math.round(width)),bh=Math.round(bw*height/width);
  if(this.buffer.width!==bw||this.buffer.height!==bh){this.buffer.width=bw;this.buffer.height=bh;}
  const image=this.bufferContext.createImageData(bw,bh),data=image.data;
  const cm=camera.matrixWorld.elements,origin=camera.position,tan=Math.tan(camera.fov*Math.PI/360),aspect=camera.aspect;
  const prepared=spheres.map(s=>{const oc=origin.clone().sub(s.center),q=s.rotationInv;return{...s,oc,bound:oc.lengthSq()-s.radius*s.radius,qx:q.x,qy:q.y,qz:q.z,qw:q.w}});
  for(let y=0;y<bh;y++){
   const py=(1-(y+.5)/bh*2)*tan;
   for(let x=0;x<bw;x++){
    const px=((x+.5)/bw*2-1)*tan*aspect;
    let dx=cm[0]*px+cm[4]*py-cm[8],dy=cm[1]*px+cm[5]*py-cm[9],dz=cm[2]*px+cm[6]*py-cm[10];const norm=1/Math.hypot(dx,dy,dz);dx*=norm;dy*=norm;dz*=norm;
    let hit=null,dist=Infinity;
    for(const s of prepared){const b=s.oc.x*dx+s.oc.y*dy+s.oc.z*dz,discriminant=b*b-s.bound;if(discriminant<0)continue;let t=-b-Math.sqrt(discriminant);if(t<0)t=-b+Math.sqrt(discriminant);if(t>0&&t<dist){dist=t;hit=s}}
    if(!hit)continue;
    const s=hit,nx=(s.oc.x+dx*dist)/s.radius,ny=(s.oc.y+dy*dist)/s.radius,nz=(s.oc.z+dz*dist)/s.radius;
    // Apply inverse globe quaternion before latitude/longitude lookup.
    const ix=s.qw*nx+s.qy*nz-s.qz*ny,iy=s.qw*ny+s.qz*nx-s.qx*nz,iz=s.qw*nz+s.qx*ny-s.qy*nx,iw=-s.qx*nx-s.qy*ny-s.qz*nz;
    const lx=ix*s.qw-iw*s.qx-iy*s.qz+iz*s.qy,ly=iy*s.qw-iw*s.qy-iz*s.qx+ix*s.qz,lz=iz*s.qw-iw*s.qz-ix*s.qy+iy*s.qx;
    let r,g,b;
    if(s.pixels){const tex=s.pixels,u=(Math.atan2(lz,-lx)/(2*Math.PI)+1)%1,v=Math.acos(Math.max(-1,Math.min(1,ly)))/Math.PI,tx=Math.min(tex.width-1,Math.floor(u*tex.width)),ty=Math.min(tex.height-1,Math.floor(v*tex.height)),i=(ty*tex.width+tx)*4;r=tex.data[i];g=tex.data[i+1];b=tex.data[i+2];}
    else {let f=.5+.22*Math.sin(lx*17+s.seed)*Math.cos(lz*13+ly*5)+.1*Math.sin(ly*39+lz*19);if(s.type===2)f=.5+.32*Math.sin(ly*65+Math.sin(lz*19+lx*13)*2);r=s.a[0]*(1-f)+s.b[0]*f;g=s.a[1]*(1-f)+s.b[1]*f;b=s.a[2]*(1-f)+s.b[2]*f;}
    const shade=.42+.67*Math.max(0,nx*s.light.x+ny*s.light.y+nz*s.light.z),rim=Math.pow(1-Math.max(0,-(nx*dx+ny*dy+nz*dz)),5);
    const fine=1+.035*Math.sin(lx*1900+lz*850)*Math.cos(ly*1730-lz*320);
    r=r*shade*fine;g=g*shade*fine;b=b*shade*fine;
    if(s.earth>.5){if(b>r*1.3&&b>g*1.05){r+=4*shade;g+=12*shade;b+=19*shade;}r+=rim*21;g+=rim*48;b+=rim*77;}
    if(s.ground){
     const ground=s.ground,R=ground.radius;
     const tx=(nx*ground.right.x+ny*ground.right.y+nz*ground.right.z)*R,tz=(nx*ground.tangent.x+ny*ground.tangent.y+nz*ground.tangent.z)*R;
     const distance=Math.hypot(tx,tz),edge=clip((ground.extent*.95-distance)/(ground.extent*.22));
     const onPortSide=nx*ground.radial.x+ny*ground.radial.y+nz*ground.radial.z>.8;
     if(edge>0&&onPortSide){
      const seed=ground.seed*.000013;
      const broad=.52*Math.sin(tx*.8+seed)*Math.cos(tz*.696+seed*1.46)+.25*Math.sin((tx+1)*2.1+seed)*Math.cos((tz-2)*1.827+seed*1.46);
      const small=Math.sin(tx*31+Math.sin(tz*7))*Math.cos(tz*27+Math.sin(tx*9)),grain=(Math.sin(tx*1847+tz*3749+seed)*43758.5453)%1;
      const coverage=clip(.4+broad*.48),variation=1+small*.035+grain*.018;
      let a=s.a,z=s.b;
      if(ground.type==='earth'){a=[77,105,60];z=[141,143,90];}
      if(ground.type==='ocean'){a=[21,65,87];z=[43,101,122];}
      // Continuous derivative shading replaces flat per-triangle shades.
      const slopeX=.14*(.416*Math.cos(tx*.8+seed)*Math.cos(tz*.696+seed*1.46)+.525*Math.cos((tx+1)*2.1+seed)*Math.cos((tz-2)*1.827+seed*1.46));
      const slopeZ=.14*(-.362*Math.sin(tx*.8+seed)*Math.sin(tz*.696+seed*1.46)-.457*Math.sin((tx+1)*2.1+seed)*Math.sin((tz-2)*1.827+seed*1.46));
      const relief=.84+clip(.55-slopeX*.8-slopeZ*.65)*.24;
      const fog=clip((dist*R/s.radius-3)/32)*.69;
      let gr=(a[0]*(1-coverage)+z[0]*coverage)*variation*relief,gg=(a[1]*(1-coverage)+z[1]*coverage)*variation*relief,gb=(a[2]*(1-coverage)+z[2]*coverage)*variation*relief;
      if(ground.type==='gas'){
       // Pressure-layer cloud decks: broad flowing bands and soft bright billows,
       // with no grain, slope lighting, soil palette, or implied solid ground.
       const flow=Math.sin(tx*.16+Math.sin(tz*.07)*2),bank=.5+.5*Math.sin(tz*.48+flow*1.8);
       const billow=.5+.5*Math.sin(tx*1.35+Math.sin(tz*.61)*1.8)*Math.sin(tz*1.05+Math.sin(tx*.27));
       const softness=.22+.48*Math.sqrt(clip(billow))+.21*bank;
       const bright=s.b.map((v,i)=>v*.55+background[i]*.22+255*.23),shadow=s.a.map((v,i)=>v*.45+background[i]*.55);
       gr=shadow[0]*(1-softness)+bright[0]*softness;gg=shadow[1]*(1-softness)+bright[1]*softness;gb=shadow[2]*(1-softness)+bright[2]*softness;
      }
      gr=gr*(1-fog)+background[0]*fog;gg=gg*(1-fog)+background[1]*fog;gb=gb*(1-fog)+background[2]*fog;
      const blend=edge*ground.opacity;r=r*(1-blend)+gr*blend;g=g*(1-blend)+gg*blend;b=b*(1-blend)+gb*blend;
     }
    }
    const i=(y*bw+x)*4;data[i]=r;data[i+1]=g;data[i+2]=b;data[i+3]=255;
   }
  }
  this.bufferContext.putImageData(image,0,0);this.context.imageSmoothingEnabled=true;this.context.drawImage(this.buffer,0,0,width,height);
 }
 collectTriangles(mesh,vp,cam,light,out,fog,occluded){
  const geo=mesh.geometry,pos=geo.attributes?.position;if(!pos)return;
  const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
  if(!material||material.visible===false)return;
  const verts=new Array(pos.count),world=new Array(pos.count),colors=geo.attributes.color;
  const vertex=i=>{if(verts[i])return verts[i];const p=new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld),q=p.clone().applyMatrix4(vp);world[i]=p;return verts[i]={x:(q.x*.5+.5)*this.width,y:(-.5*q.y+.5)*this.height,z:q.z};};
  const base=colorRGB(material.color||new THREE.Color('white'));const emissive=material.isMeshBasicMaterial;
  const add=(ia,ib,ic)=>{
   const a=vertex(ia),b=vertex(ib),c=vertex(ic);
   if(a.z>=1||b.z>=1||c.z>=1||a.z<=-1||b.z<=-1||c.z<=-1)return;
   if(Math.max(a.x,b.x,c.x)<-1||Math.min(a.x,b.x,c.x)>this.width+1||Math.max(a.y,b.y,c.y)<-1||Math.min(a.y,b.y,c.y)>this.height+1)return;
   const A=world[ia],B=world[ib],C=world[ic],normal=B.clone().sub(A).cross(C.clone().sub(A)).normalize(),center=A.clone().add(B).add(C).multiplyScalar(1/3),depth=center.distanceToSquared(cam);
   if(mesh.userData.softwareGrid&&occluded(center))return;
   let shade=emissive?1:.47+.54*Math.max(0,normal.dot(light));if(material.side===THREE.DoubleSide)shade=.5+.5*Math.abs(normal.dot(light));
   let col=base;if(colors){const lc=new THREE.Color((colors.getX(ia)+colors.getX(ib)+colors.getX(ic))/3,(colors.getY(ia)+colors.getY(ib)+colors.getY(ic))/3,(colors.getZ(ia)+colors.getZ(ib)+colors.getZ(ic))/3);col=colorRGB(lc)}
   col=col.map(v=>v*shade);
   if(fog){const blend=clip((Math.sqrt(depth)-fog.near)/(fog.far-fog.near)),fc=colorRGB(fog.color);col=col.map((v,i)=>v*(1-blend)+fc[i]*blend)}
   out.push({xy:[a.x,a.y,b.x,b.y,c.x,c.y],color:rgba(col,material.opacity??1),depth,ground:!!mesh.userData.softwareGrid});
  };
  const grid=mesh.userData.softwareGrid;
  if(grid){const stride=4;for(let j=0;j<grid;j+=stride)for(let i=0;i<grid;i+=stride){const a=j*(grid+1)+i,b=(j+stride)*(grid+1)+i,c=a+stride,d=b+stride;add(a,b,c);add(c,b,d)}}
  else if(geo.index){const idx=geo.index;for(let i=0;i<idx.count;i+=3)add(idx.getX(i),idx.getX(i+1),idx.getX(i+2));}
  else for(let i=0;i<pos.count;i+=3)add(i,i+1,i+2);
 }
}
