import * as THREE from 'three';
import { isPointOccluded, isPointInFrontOfCamera } from './celestial-occlusion.js';
import {surfaceDetailWeight,saturnRingProfile,shapeQuadric} from './surface-base.js';

const V=a=>new THREE.Vector3().fromArray(a);
const clip=x=>Math.max(0,Math.min(1,x));
const colorRGB=c=>{const rgb=c.clone().convertLinearToSRGB();return[rgb.r*255,rgb.g*255,rgb.b*255]};
const rgba=(c,a=1)=>`rgba(${c.map(v=>Math.max(0,Math.min(255,Math.round(v)))).join(',')},${a})`;
const smooth=x=>{x=clip(x);return x*x*(3-2*x)};

// The perspective silhouette is a conic. Its signed distance, measured in
// sample pixels, gives continuous pixel coverage at the limb; interior pixels
// retain one ray sample. This avoids increasing the whole planet buffer.
export function sphereEdgeCoverage(cx,cy,cz,bound,px,py,stepX,stepY){
 const dot=cx*px+cy*py-cz;
 const f=dot*dot-bound*(px*px+py*py+1);
 const gradient=Math.hypot((2*dot*cx-2*bound*px)*stepX,(2*dot*cy-2*bound*py)*stepY);
 return gradient>1e-15?clip(.5+f/gradient):(f>=0?1:0);
}

// Fixed, periodic multiscale fields are generated once, then sampled in world
// kilometres. Zooming changes sampling density, never the underlying terrain.
function fieldTile(seed,size=256){
 const data=new Float32Array(size*size);let random=seed>>>0,total=0,weight=.53;
 for(const cells of [4,8,16,32,64,128]){
  const grid=new Float32Array(cells*cells);for(let i=0;i<grid.length;i++){random=(Math.imul(random,1664525)+1013904223)>>>0;grid[i]=random/4294967296;}
  for(let y=0;y<size;y++){const fy=y/size*cells,y0=Math.floor(fy),by=(y0+1)%cells,vy=smooth(fy-y0);for(let x=0;x<size;x++){const fx=x/size*cells,x0=Math.floor(fx),bx=(x0+1)%cells,vx=smooth(fx-x0),a=grid[y0*cells+x0]*(1-vx)+grid[y0*cells+bx]*vx,b=grid[by*cells+x0]*(1-vx)+grid[by*cells+bx]*vx;data[y*size+x]+=(a*(1-vy)+b*vy)*weight;}}
  total+=weight;weight*=.49;
 }
 for(let i=0;i<data.length;i++)data[i]/=total;return{width:size,height:size,data};
}
function sampleField(field,u,v){
 const x=(u-Math.floor(u))*field.width,y=(v-Math.floor(v))*field.height,x0=Math.floor(x),y0=Math.floor(y),x1=(x0+1)%field.width,y1=(y0+1)%field.height,fx=x-x0,fy=y-y0,d=field.data;
 return(d[y0*field.width+x0]*(1-fx)+d[y0*field.width+x1]*fx)*(1-fy)+(d[y1*field.width+x0]*(1-fx)+d[y1*field.width+x1]*fx)*fy;
}
function mipChain(texture){
 const levels=[texture];let source=texture;
 while(source.width>1&&source.height>1){const width=Math.max(1,source.width>>1),height=Math.max(1,source.height>>1),data=new Uint8ClampedArray(width*height*4),sw=source.width;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const dst=(y*width+x)*4,a=(y*2*sw+x*2)*4,b=a+4,c=a+sw*4,d=c+4;for(let k=0;k<4;k++)data[dst+k]=(source.data[a+k]+source.data[b+k]+source.data[c+k]+source.data[d+k])*.25;}
  source={width,height,data};levels.push(source);
 }return{...texture,levels};
}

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
  this.buffer=document.createElement('canvas');this.bufferContext=this.buffer.getContext('2d',{willReadFrequently:true});this.textureCache=new WeakMap();this.surfaceFields=new Map();this.rayCache=null;
  this.meshBuffer=document.createElement('canvas');this.meshContext=this.meshBuffer.getContext('2d');this.meshDepth=null;
 }
 setPixelRatio(value){this.pixelRatio=Math.min(value,1.5)}
 setSize(w,h){this.width=w;this.height=h;this.domElement.width=Math.round(w*this.pixelRatio);this.domElement.height=Math.round(h*this.pixelRatio)}
 setClearColor(){}
 dispose(){}
 texturePixels(texture){
  if(!texture)return null;const im=texture.image;if(!im)return null;
  if(this.textureCache.has(texture))return this.textureCache.get(texture);
  if(im.data&&im.width){const result=mipChain({data:im.data,width:im.width,height:im.height});this.textureCache.set(texture,result);return result;}
  if(!im.complete||!im.naturalWidth)return null;
  const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;const g=cv.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);
  const result=mipChain({data:g.getImageData(0,0,cv.width,cv.height).data,width:cv.width,height:cv.height});this.textureCache.set(texture,result);return result;
 }
 surfaceField(seed){const key=Math.round(seed*100000);if(this.surfaceFields.has(key))return this.surfaceFields.get(key);const result={terrain:fieldTile(key),weather:fieldTile(key^0x3f72941)};this.surfaceFields.set(key,result);return result;}
 cloudField(fields,cover){
  fields.cloudMasks??=new Map();const key=Math.round(cover*1000);if(fields.cloudMasks.has(key))return fields.cloudMasks.get(key);
  const width=256,height=128,data=new Float32Array(width*height),W=fields.weather;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const u=x/width,v=y/height,flow=sampleField(W,u*2,v*2),wisps=sampleField(W,u*14+flow*.12,v*9);data[y*width+x]=smooth((flow*.72+wisps*.28-(.66-cover*.25))/.13);}
  const result={width,height,data};fields.cloudMasks.set(key,result);return result;
 }
 render(scene,camera){
  const renderStart=performance.now();
  scene.updateMatrixWorld(true);camera.updateMatrixWorld();
  const width=this.width,height=this.height,ctx=this.context,pr=this.pixelRatio;
  ctx.setTransform(pr,0,0,pr,0,0);ctx.clearRect(0,0,width,height);
  const bg=colorRGB(scene.background||new THREE.Color('#040c16')),gradient=ctx.createLinearGradient(0,0,0,height);gradient.addColorStop(0,rgba(bg.map(v=>v*.55)));gradient.addColorStop(.52,rgba(bg));gradient.addColorStop(1,rgba(bg.map(v=>Math.min(255,v*1.07+3))));ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
  const vp=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),cam=camera.position.clone();
  const project=p=>{const clipP=p.clone().applyMatrix4(vp);return{x:(clipP.x*.5+.5)*width,y:(-.5*clipP.y+.5)*height,z:clipP.z}};
  const spheres=[],rings=[],meshes=[],lines=[],sprites=[],stars=[];let sun=new THREE.Vector3(.3,.7,1).normalize();
  scene.traverseVisible(obj=>{
   if(obj.isDirectionalLight)sun.copy(obj.position).normalize();
   if(obj.isPoints)stars.push(obj);
   if(obj.isSprite)sprites.push(obj);
   if(obj.isLine2&&obj.userData.points)lines.push(obj);
   if(!obj.isMesh||obj.isLine2)return;
   if(obj.userData.celestialRing){
    const center=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();obj.matrixWorld.decompose(center,rotation,scale);rings.push({center,radius:scale.x,normal:new THREE.Vector3(0,0,1).applyQuaternion(rotation),light:obj.material.uniforms.uLight.value});
   }else if(obj.material?.uniforms?.uEarth){
    const center=new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld),scale=new THREE.Vector3(),rotation=new THREE.Quaternion();obj.matrixWorld.decompose(new THREE.Vector3(),rotation,scale);
    const surface=obj.userData.surface,cloud=obj.parent?.children.find(x=>x.material?.uniforms?.uCover&&x.visible);
    const u=obj.material.uniforms;spheres.push({id:obj.userData.celestialBodyId,object:obj,center,radius:scale.x,radiusKm:u.uRadiusKm?.value||surface?.radius||6371,rotationInv:rotation.invert(),pixels:u.uHasMap.value>.5?this.texturePixels(u.uMap.value):null,seed:u.uSeed.value,type:u.uType.value,earth:u.uEarth.value,light:u.uLight.value.clone().normalize(),a:colorRGB(u.uColorA.value),b:colorRGB(u.uColorB.value),fields:this.surfaceField(u.uSeed.value),cloudCover:cloud?.material.uniforms.uCover.value||0,ground:u.uSurfaceEnabled?.value>.5&&surface?surface:null,shape:surface?.axes?.some(a=>a!==1)?surface:null});
   }else if(!obj.material?.isShaderMaterial&&obj.material?.opacity!==0)meshes.push(obj);
  });
  // Read-only diagnostics expose real fallback costs without changing the
  // hardware renderer or navigation. Timings are one complete CPU frame.
  const starsStart=performance.now();
  // Background points use the same inertial directions as the WebGL scene.
  for(const obj of stars){const a=obj.geometry.attributes.position,c=obj.geometry.attributes.color;ctx.globalAlpha=obj.material.opacity;
   for(let i=0;i<a.count;i++){const p=new THREE.Vector3().fromBufferAttribute(a,i).applyMatrix4(obj.matrixWorld);if(!isPointInFrontOfCamera(p,camera.matrixWorldInverse,camera.near))continue;const q=project(p);if(q.z<1&&q.z>-1&&q.x>0&&q.x<width&&q.y>0&&q.y<height){const alpha=c?c.getX(i):.8;ctx.fillStyle=`rgba(204,225,245,${alpha})`;const r=i%11===0?1:.55;ctx.fillRect(q.x,q.y,r,r)}}
  }ctx.globalAlpha=1;
  const starsMs=performance.now()-starsStart,planetStart=performance.now();
  this.drawPlanets(spheres,camera,vp,width,height,bg);
  this.drawRings(rings,spheres,camera,width,height);
  const planetMs=performance.now()-planetStart;
  this.planetCostEMA=this.planetCostEMA==null?planetMs:this.planetCostEMA*.85+planetMs*.15;
  this.planetQualityFrames=(this.planetQualityFrames||0)+1;
  if(this.planetQualityFrames>12&&this.planetCostEMA>30&&(this.planetSampleWidth||256)>224){this.planetSampleWidth=224;this.planetQualityFrames=0;}
  else if(this.planetQualityFrames>180&&this.planetCostEMA<17&&this.planetSampleWidth===224){this.planetSampleWidth=256;this.planetQualityFrames=0;}
  const occluded=(p,ignoreId=null)=>isPointOccluded(cam,p,spheres,ignoreId);
  // Navigation symbols retain a minimum readable angular size. Their position
  // remains the real projected celestial coordinate; a star's disk also shrinks
  // with distance instead of using an unchanging five-pixel sprite.
  const cameraRight=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
  for(const sprite of sprites){
   const p=new THREE.Vector3().setFromMatrixPosition(sprite.matrixWorld);if(!isPointInFrontOfCamera(p,camera.matrixWorldInverse,camera.near))continue;const q=project(p);if(q.z>1||q.z<-1||q.x<-80||q.x>width+80||q.y<-80||q.y>height+80||occluded(p,sprite.userData.celestialBodyId))continue;
   ctx.globalAlpha=sprite.material.opacity??1;
   if(sprite.userData.symbol==='planet'){
    const r=sprite.userData.radiusPixels||3.2;ctx.beginPath();ctx.arc(q.x,q.y,r,0,Math.PI*2);ctx.fillStyle=sprite.userData.symbolColor||'#b5ccdd';ctx.fill();ctx.strokeStyle='rgba(210,232,244,.4)';ctx.lineWidth=.8;ctx.stroke();
   }else{
    const edge=project(p.clone().addScaledVector(cameraRight,sprite.userData.physicalRadius||0)),angular=Math.hypot(edge.x-q.x,edge.y-q.y),r=Math.max(2.5,Math.min(width,angular));
    const color=sprite.userData.symbolColor||'#ffe4b4',gr=ctx.createRadialGradient(q.x,q.y,r*.45,q.x,q.y,r*3.8);
    gr.addColorStop(0,sprite.userData.surfaceDisk?'rgba(255,220,167,0)':color);gr.addColorStop(.20,'rgba(255,220,167,.30)');gr.addColorStop(1,'rgba(255,205,139,0)');ctx.fillStyle=gr;ctx.fillRect(q.x-r*4,q.y-r*4,r*8,r*8);
    if(!sprite.userData.surfaceDisk){ctx.beginPath();ctx.arc(q.x,q.y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();}
   }
  }ctx.globalAlpha=1;

  const triangles=[],collectStart=performance.now();
  for(const mesh of meshes)if(!mesh.userData.softwareGrid)this.collectTriangles(mesh,vp,cam,sun,triangles,scene.fog,occluded,camera.matrixWorldInverse);
  triangles.sort((a,b)=>b.depth-a.depth);
  const collectMs=performance.now()-collectStart;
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
  const meshStart=performance.now();this.drawMeshTriangles(triangles);
  const meshMs=performance.now()-meshStart,totalMs=performance.now()-renderStart;
  this.info.render.calls=triangles.length+spheres.length+lines.length;this.info.render.triangles=triangles.length;
  this.performanceMetrics={frame:(this.performanceMetrics?.frame||0)+1,totalMs,planetMs,collectMs,meshMs,starsMs,otherMs:totalMs-planetMs-collectMs-meshMs-starsMs,triangles:triangles.length,planets:spheres.length,meshes:meshes.length,planetPixels:this.buffer.width*this.buffer.height,meshPixels:this.meshBuffer.width*this.meshBuffer.height};
 }
 drawMeshTriangles(triangles){
  if(!triangles.length)return;
  const ratio=Math.min(this.pixelRatio,1.5),w=Math.round(this.width*ratio),h=Math.round(this.height*ratio);
  if(this.meshBuffer.width!==w||this.meshBuffer.height!==h){this.meshBuffer.width=w;this.meshBuffer.height=h;this.meshDepth=new Float32Array(w*h);}
  if(!this.meshDepth||this.meshDepth.length!==w*h)this.meshDepth=new Float32Array(w*h);else this.meshDepth.fill(0);
  if(!this.meshImage||this.meshImage.width!==w||this.meshImage.height!==h)this.meshImage=this.meshContext.createImageData(w,h);
  const image=this.meshImage,data=image.data,depths=this.meshDepth;data.fill(0);
  // Opaque geometry uses a per-pixel depth test. Sorting triangle centres cannot
  // resolve a canopy merging into a curved hull; it produces the old torn facets.
  // Reciprocal camera depth is interpolated, avoiding far-plane precision loss.
  const opaque=triangles.filter(t=>t.opaque),transparent=triangles.filter(t=>!t.opaque);
  for(const t of [...opaque,...transparent]){
   const [ax,ay,bx,by,cx,cy]=t.xy.map(v=>v*ratio),den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(den)<1e-8)continue;
   const minX=Math.max(0,Math.floor(Math.min(ax,bx,cx))),maxX=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx))),minY=Math.max(0,Math.floor(Math.min(ay,by,cy))),maxY=Math.min(h-1,Math.ceil(Math.max(ay,by,cy)));
   const aX=(by-cy)/den,aY=(cx-bx)/den,bX=(cy-ay)/den,bY=(ax-cx)/den,cols=t.rgb,inv=t.invDepth,alpha=t.alpha;
   for(let y=minY;y<=maxY;y++){
    let a=aX*(minX+.5-cx)+aY*(y+.5-cy),b=bX*(minX+.5-cx)+bY*(y+.5-cy);
    for(let x=minX;x<=maxX;x++,a+=aX,b+=bX){const c=1-a-b;if(a< -1e-6||b< -1e-6||c< -1e-6)continue;const p=y*w+x,z=a*inv[0]+b*inv[1]+c*inv[2];if(z<depths[p])continue;
     const i=p*4,r=a*cols[0]+b*cols[3]+c*cols[6],g=a*cols[1]+b*cols[4]+c*cols[7],bl=a*cols[2]+b*cols[5]+c*cols[8];
     if(t.opaque){depths[p]=z;data[i]=r;data[i+1]=g;data[i+2]=bl;data[i+3]=255;}
     else{const old=data[i+3]/255,next=alpha+old*(1-alpha);if(next<=0)continue;const keep=t.additive?old:old*(1-alpha);data[i]=(r*alpha+data[i]*keep)/next;data[i+1]=(g*alpha+data[i+1]*keep)/next;data[i+2]=(bl*alpha+data[i+2]*keep)/next;data[i+3]=next*255;}
    }
   }
  }
  this.meshContext.putImageData(image,0,0);this.context.imageSmoothingEnabled=true;this.context.drawImage(this.meshBuffer,0,0,this.width,this.height);
 }
 drawPlanets(spheres,camera,vp,width,height,background){
  if(!spheres.length)return;
  const bw=Math.min(this.planetSampleWidth||256,Math.round(width)),bh=Math.round(bw*height/width);
  if(this.buffer.width!==bw||this.buffer.height!==bh){this.buffer.width=bw;this.buffer.height=bh;}
  if(!this.planetImage||this.planetImage.width!==bw||this.planetImage.height!==bh)this.planetImage=this.bufferContext.createImageData(bw,bh);
  const image=this.planetImage,data=image.data,cm=camera.matrixWorld.elements,origin=camera.position,tan=Math.tan(camera.fov*Math.PI/360),aspect=camera.aspect;data.fill(0);
  const rayKey=`${bw}/${bh}/${camera.fov}/${aspect}`;
  if(this.rayCache?.key!==rayKey){const rays=new Float64Array(bw*bh*3);for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){const px=((x+.5)/bw*2-1)*tan*aspect,py=(1-(y+.5)/bh*2)*tan,n=1/Math.hypot(px,py,1),i=(y*bw+x)*3;rays[i]=px*n;rays[i+1]=py*n;rays[i+2]=-n;}this.rayCache={key:rayKey,rays};}
  const rays=this.rayCache.rays,stepX=2*tan*aspect/bw,stepY=-2*tan/bh,angularPixel=Math.max(Math.abs(stepX),Math.abs(stepY));
  const prepared=spheres.map(s=>{
   const oc=origin.clone().sub(s.center),q=s.rotationInv,D=oc.length(),view=s.center.clone().applyMatrix4(camera.matrixWorldInverse),z=-view.z;
   if(z+s.radius<=0)return null;
   let minX=0,maxX=bw-1,minY=0,maxY=bh-1;
   if(z>s.radius*1.00001){
    const d=z*z-s.radius*s.radius,ax=s.radius*Math.sqrt(view.x*view.x+d),ay=s.radius*Math.sqrt(view.y*view.y+d),fx=bw/(2*tan*aspect),fy=bh/(2*tan);
    minX=Math.max(0,Math.floor(bw*.5+(view.x*z-ax)/d*fx)-1);maxX=Math.min(bw-1,Math.ceil(bw*.5+(view.x*z+ax)/d*fx)+1);
    minY=Math.max(0,Math.floor(bh*.5-(view.y*z+ay)/d*fy)-1);maxY=Math.min(bh-1,Math.ceil(bh*.5-(view.y*z-ay)/d*fy)+1);
    if(maxX<minX||maxY<minY)return null;
   }
   const pixelRadius=s.radius/Math.max(D,1e-9)*bh/(2*tan),lod=s.pixels?Math.max(0,Math.floor(Math.log2(s.pixels.width/Math.max(1,Math.PI*2*pixelRadius)))):0;
   const tex=s.pixels?(s.pixels.levels?.[Math.min(lod,s.pixels.levels.length-1)]||s.pixels):null;
   const groundA=s.ground?.colorA?colorRGB(new THREE.Color(s.ground.colorA)):s.a,groundB=s.ground?.colorB?colorRGB(new THREE.Color(s.ground.colorB)):s.b;
   const shapeQ=s.shape?shapeQuadric(s.shape.axes,s.shape.right,s.shape.radial,s.shape.tangent):null,oq=shapeQ?new THREE.Vector3(shapeQ[0]*oc.x+shapeQ[1]*oc.y+shapeQ[2]*oc.z,shapeQ[1]*oc.x+shapeQ[3]*oc.y+shapeQ[4]*oc.z,shapeQ[2]*oc.x+shapeQ[4]*oc.y+shapeQ[5]*oc.z):oc;
   return{...s,oc,view,shapeQ,oq,bound:oc.dot(oq)-s.radius*s.radius,edgeBand:3*D*s.radius*angularPixel*(shapeQ?3:1),qx:q.x,qy:q.y,qz:q.z,qw:q.w,tex,minX,maxX,minY,maxY,kmPixelFactor:s.radiusKm/s.radius*2*tan/bh,groundA,groundB,gasBright:s.b.map((q,j)=>q*.55+background[j]*.22+255*.23),gasShadow:s.a.map((q,j)=>q*.45+background[j]*.55),cloudMask:s.cloudCover>.01?this.cloudField(s.fields,s.cloudCover):null,detailU:[2,40,800].map(km=>Math.max(1,Math.round(Math.PI*2*s.radiusKm/km))),detailV:[2,40,800].map(km=>Math.max(1,Math.round(Math.PI*s.radiusKm/km)))};
  }).filter(Boolean);
  if(!prepared.length)return;
  const firstY=Math.min(...prepared.map(s=>s.minY)),lastY=Math.max(...prepared.map(s=>s.maxY)),firstX=Math.min(...prepared.map(s=>s.minX)),lastX=Math.max(...prepared.map(s=>s.maxX));
  for(let y=firstY;y<=lastY;y++)for(let x=firstX;x<=lastX;x++){
   const ri=(y*bw+x)*3,rx=rays[ri],ry=rays[ri+1],rz=rays[ri+2],dx=cm[0]*rx+cm[4]*ry+cm[8]*rz,dy=cm[1]*rx+cm[5]*ry+cm[9]*rz,dz=cm[2]*rx+cm[6]*ry+cm[10]*rz;
   let hit=null,dist=Infinity,hitCoverage=1,edgeMiss=false;
   for(const s of prepared){
    if(x<s.minX||x>s.maxX||y<s.minY||y>s.maxY)continue;
    const Q=s.shapeQ,qdx=Q?Q[0]*dx+Q[1]*dy+Q[2]*dz:dx,qdy=Q?Q[1]*dx+Q[3]*dy+Q[4]*dz:dy,qdz=Q?Q[2]*dx+Q[4]*dy+Q[5]*dz:dz;
    const a=Q?dx*qdx+dy*qdy+dz*qdz:1,b=s.oq.x*dx+s.oq.y*dy+s.oq.z*dz,discriminant=b*b-a*s.bound;
    if(discriminant<-s.edgeBand)continue;
    let coverage=1;
    if(discriminant<s.edgeBand){
     if(!Q)coverage=sphereEdgeCoverage(s.view.x,s.view.y,s.view.z,s.bound,rx/-rz,ry/-rz,stepX,stepY);
     else{const k=-1/rz,B=b*k,F=discriminant*k*k,gx=2*(B*(cm[0]*s.oq.x+cm[1]*s.oq.y+cm[2]*s.oq.z)-s.bound*k*(cm[0]*qdx+cm[1]*qdy+cm[2]*qdz))*stepX,gy=2*(B*(cm[4]*s.oq.x+cm[5]*s.oq.y+cm[6]*s.oq.z)-s.bound*k*(cm[4]*qdx+cm[5]*qdy+cm[6]*qdz))*stepY;coverage=clip(.5+F/Math.max(1e-15,Math.hypot(gx,gy)));}
    }
    if(coverage<=0)continue;
    const root=Math.sqrt(Math.max(0,discriminant));let t=(-b-root)/a;if(t<0)t=(-b+root)/a;
    if(t>0&&t<dist){dist=t;hit=s;hitCoverage=coverage;edgeMiss=discriminant<0;}
   }
   if(!hit)continue;
   const s=hit;let nx=(s.oc.x+dx*dist)/s.radius,ny=(s.oc.y+dy*dist)/s.radius,nz=(s.oc.z+dz*dist)/s.radius;
   if(edgeMiss||s.shapeQ){const inv=1/Math.hypot(nx,ny,nz);nx*=inv;ny*=inv;nz*=inv;}
   let normalX=nx,normalY=ny,normalZ=nz;
   if(s.shapeQ){const Q=s.shapeQ;normalX=Q[0]*nx+Q[1]*ny+Q[2]*nz;normalY=Q[1]*nx+Q[3]*ny+Q[4]*nz;normalZ=Q[2]*nx+Q[4]*ny+Q[5]*nz;const k=1/Math.hypot(normalX,normalY,normalZ);normalX*=k;normalY*=k;normalZ*=k;}
   const kmPerPixel=dist*s.kmPixelFactor,fineWeight=1-smooth((kmPerPixel-.002)/.075),mediumWeight=1-smooth((kmPerPixel-.15)/2.8),F=s.fields.terrain,W=s.fields.weather;
   const ix=s.qw*nx+s.qy*nz-s.qz*ny,iy=s.qw*ny+s.qz*nx-s.qx*nz,iz=s.qw*nz+s.qx*ny-s.qy*nx,iw=-s.qx*nx-s.qy*ny-s.qz*nz;
   const lx=ix*s.qw-iw*s.qx-iy*s.qz+iz*s.qy,ly=iy*s.qw-iw*s.qy-iz*s.qx+ix*s.qz,lz=iz*s.qw-iw*s.qz-ix*s.qy+iy*s.qx;
   const u=(Math.atan2(lz,-lx)/(Math.PI*2)+1)%1,v=Math.acos(Math.max(-1,Math.min(1,ly)))/Math.PI;
   let r,g,b;
   if(s.tex){
    // Bilinear reconstruction, not nearest-neighbour square texels. Longitude
    // wraps, latitude clamps, and mipmaps were built once with the texture.
    const tex=s.tex,fx=u*tex.width-.5,fy=Math.max(0,Math.min(tex.height-1,v*tex.height-.5)),ix=Math.floor(fx),iy=Math.floor(fy),tx=(ix+tex.width)%tex.width,ty=Math.min(tex.height-1,iy),xx=(tx+1)%tex.width,yy=Math.min(tex.height-1,ty+1),a=(ty*tex.width+tx)*4,bb=(ty*tex.width+xx)*4,c=(yy*tex.width+tx)*4,d=(yy*tex.width+xx)*4,wx=fx-ix,wy=fy-iy,wa=(1-wx)*(1-wy),wb=wx*(1-wy),wc=(1-wx)*wy,wd=wx*wy,T=tex.data;
    r=T[a]*wa+T[bb]*wb+T[c]*wc+T[d]*wd;g=T[a+1]*wa+T[bb+1]*wb+T[c+1]*wc+T[d+1]*wd;b=T[a+2]*wa+T[bb+2]*wb+T[c+2]*wc+T[d+2]*wd;
   }else if(s.type===6){const belt=Math.exp(-Math.pow((ly-.24)/.13,2));r=224-belt*5;g=210-belt*6;b=183-belt*7;
   }else{let f=sampleField(s.fields.terrain,u*3,v*2);if(s.type===2)f=.5+.32*Math.sin(ly*65+sampleField(s.fields.weather,u*5,v*5)*4);r=s.a[0]*(1-f)+s.b[0]*f;g=s.a[1]*(1-f)+s.b[1]*f;b=s.a[2]*(1-f)+s.b[2]*f;}
   const broad=sampleField(F,u*s.detailU[2],v*s.detailV[2]),medium=mediumWeight>.001?sampleField(F,u*s.detailU[1]+.17,v*s.detailV[1]+.31):.5,fine=fineWeight>.001?sampleField(F,u*s.detailU[0]+.37,v*s.detailV[0]+.71):.5;
   const detail=s.type===6?1:1+(broad-.5)*.10+(medium-.5)*.20*mediumWeight+(fine-.5)*.17*fineWeight;
   const diffuse=Math.max(0,normalX*s.light.x+normalY*s.light.y+normalZ*s.light.z),shade=.42+.67*diffuse,rim=Math.pow(1-Math.max(0,-(normalX*dx+normalY*dy+normalZ*dz)),5);
   r*=shade*detail;g*=shade*detail;b*=shade*detail;
   if(s.earth>.5){if(b>r*1.3&&b>g*1.05){r+=4*shade;g+=12*shade;b+=19*shade;}r+=rim*21;g+=rim*48;b+=rim*77;}
   if(s.ground){
    const ground=s.ground,R=ground.radius,tx=(nx*ground.right.x+ny*ground.right.y+nz*ground.right.z)*R,tz=(nx*ground.tangent.x+ny*ground.tangent.y+nz*ground.tangent.z)*R;
    const distance=R*Math.sqrt(Math.max(0,2-2*(nx*ground.radial.x+ny*ground.radial.y+nz*ground.radial.z))),blend=surfaceDetailWeight(distance,ground.detailRadius);
    if(blend>.00001){
     const field=sampleField(F,tx/12,tz/12),small=sampleField(F,tx/.9+.13,tz/.9+.43),grain=fineWeight>.001?sampleField(F,tx/.08+.47,tz/.08+.81):.5,coverage=clip(.36+field*.42),relief=(.88+small*.14+(grain-.5)*.055*fineWeight)*shade;
     const a=s.groundA,z=s.groundB,gr=(a[0]*(1-coverage)+z[0]*coverage)*relief,gg=(a[1]*(1-coverage)+z[1]*coverage)*relief,gb=(a[2]*(1-coverage)+z[2]*coverage)*relief;
     r=r*(1-blend)+gr*blend;g=g*(1-blend)+gg*blend;b=b*(1-blend)+gb*blend;
    }
   }
   if(s.type===5){
    const gran=sampleField(F,u*170,v*85),spots=smooth((sampleField(W,u*18,v*9)-.67)/.16),limb=.78+.22*Math.max(0,-(nx*dx+ny*dy+nz*dz)),brightness=limb*(1-spots*.8);
    r=(s.a[0]*(1-gran)+s.b[0]*gran)*brightness;g=(s.a[1]*(1-gran)+s.b[1]*gran)*brightness;b=(s.a[2]*(1-gran)+s.b[2]*gran)*brightness;
   }
   if(s.cloudCover>.01){
    // Shader clouds were formerly omitted by Canvas. Use the same fixed seed
    // and coverage in a cached multiscale field; the Earth image already has
    // global cloud photography, so it receives only restrained extra billows.
    const mask=sampleField(s.cloudMask,u,v),cloudDetail=mediumWeight>.001&&mask>.001?sampleField(W,u*s.detailU[1],v*s.detailV[1]):.5,alpha=mask*.59*(s.earth>.5?.22:1),illum=.32+.68*diffuse,white=232+(cloudDetail-.5)*28*mediumWeight;
    r=r*(1-alpha)+white*illum*alpha;g=g*(1-alpha)+(white+5)*illum*alpha;b=b*(1-alpha)+(white+12)*illum*alpha;
   }
   const i=(y*bw+x)*4;data[i]=r;data[i+1]=g;data[i+2]=b;data[i+3]=255*hitCoverage;
  }
  this.bufferContext.putImageData(image,0,0);this.context.imageSmoothingEnabled=true;this.context.drawImage(this.buffer,0,0,width,height);
 }
 drawRings(rings,spheres,camera,width,height){
  if(!rings.length||!this.rayCache)return;
  const bw=this.buffer.width,bh=this.buffer.height,cm=camera.matrixWorld.elements,o=camera.position,rays=this.rayCache.rays;
  const image=this.planetImage,data=image.data;data.fill(0);
  const bodies=spheres.map(s=>({...s,ox:o.x-s.center.x,oy:o.y-s.center.y,oz:o.z-s.center.z,bound:o.distanceToSquared(s.center)-s.radius*s.radius}));
  for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){
   const ri=(y*bw+x)*3,rx=rays[ri],ry=rays[ri+1],rz=rays[ri+2],dx=cm[0]*rx+cm[4]*ry+cm[8]*rz,dy=cm[1]*rx+cm[5]*ry+cm[9]*rz,dz=cm[2]*rx+cm[6]*ry+cm[10]*rz;
   for(const ring of rings){
    const n=ring.normal,den=dx*n.x+dy*n.y+dz*n.z;if(Math.abs(den)<1e-9)continue;
    const cx=ring.center.x-o.x,cy=ring.center.y-o.y,cz=ring.center.z-o.z,t=(cx*n.x+cy*n.y+cz*n.z)/den;if(t<=0)continue;
    const r=Math.hypot(dx*t-cx,dy*t-cy,dz*t-cz)/ring.radius;if(r<1.23||r>2.36)continue;
    // Ring pixels behind the solid planet never paint over its front surface.
    let hidden=false;for(const s of bodies){const b=s.ox*dx+s.oy*dy+s.oz*dz,d=b*b-s.bound;if(d<0)continue;const near=-b-Math.sqrt(d);if(near>0&&near<t){hidden=true;break}}
    if(hidden)continue;
    const footprint=2*t*Math.tan(camera.fov*Math.PI/360)/(bh*ring.radius),profile=saturnRingProfile(r,footprint),illum=.55+.45*Math.abs(n.dot(ring.light.clone().normalize()));
    const i=(y*bw+x)*4;data[i]=profile.color[0]*illum;data[i+1]=profile.color[1]*illum;data[i+2]=profile.color[2]*illum;data[i+3]=profile.alpha*255;
   }
  }
  this.bufferContext.putImageData(image,0,0);this.context.imageSmoothingEnabled=true;this.context.drawImage(this.buffer,0,0,width,height);
 }
 collectTriangles(mesh,vp,cam,light,out,fog,occluded,viewMatrix){
  const geo=mesh.geometry,pos=geo.attributes?.position;if(!pos)return;
  const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material],groups=geo.groups||[];
  if(!materials.some(m=>m&&m.visible!==false))return;
  // Each mesh vertex is transformed once. The old path rebuilt Vector3,
  // Color, normal and CSS-string objects for every face sharing that vertex.
  this.geometryWorkCache??=new WeakMap();this.trianglePool??=[];
  let work=this.geometryWorkCache.get(geo);
  if(!work||work.count!==pos.count){work={count:pos.count,position:new Float64Array(pos.count*3),screen:new Float64Array(pos.count*4),normal:new Float32Array(pos.count*3),shades:[],stamp:0};this.geometryWorkCache.set(geo,work);}
  const P=work.position,S=work.screen,N=work.normal,normals=geo.attributes.normal,colors=geo.attributes.color;
  const modelView=viewMatrix?new THREE.Matrix4().multiplyMatrices(viewMatrix,mesh.matrixWorld):mesh.matrixWorld;
  const M=modelView.elements,Q=new THREE.Matrix4().multiplyMatrices(vp,mesh.matrixWorld).elements,nm=new THREE.Matrix3().getNormalMatrix(modelView).elements;
  const orientation=mesh.matrixWorld.determinant()<0?-1:1,ox=viewMatrix?0:cam.x,oy=viewMatrix?0:cam.y,oz=viewMatrix?0:cam.z;
  let lightX=light.x,lightY=light.y,lightZ=light.z;
  if(viewMatrix){const m=viewMatrix.elements;lightX=m[0]*light.x+m[4]*light.y+m[8]*light.z;lightY=m[1]*light.x+m[5]*light.y+m[9]*light.z;lightZ=m[2]*light.x+m[6]*light.y+m[10]*light.z;}
  for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),p=i*3,s=i*4;
   P[p]=M[0]*x+M[4]*y+M[8]*z+M[12];P[p+1]=M[1]*x+M[5]*y+M[9]*z+M[13];P[p+2]=M[2]*x+M[6]*y+M[10]*z+M[14];
   const iw=1/(Q[3]*x+Q[7]*y+Q[11]*z+Q[15]);
   S[s]=((Q[0]*x+Q[4]*y+Q[8]*z+Q[12])*iw*.5+.5)*this.width;
   S[s+1]=(.5-(Q[1]*x+Q[5]*y+Q[9]*z+Q[13])*iw*.5)*this.height;
   S[s+2]=(Q[2]*x+Q[6]*y+Q[10]*z+Q[14])*iw;
   S[s+3]=viewMatrix?-P[p+2]:Math.hypot(ox-P[p],oy-P[p+1],oz-P[p+2]);
   if(normals){const a=normals.getX(i),b=normals.getY(i),c=normals.getZ(i),nx=nm[0]*a+nm[3]*b+nm[6]*c,ny=nm[1]*a+nm[4]*b+nm[7]*c,nz=nm[2]*a+nm[5]*b+nm[8]*c,inv=1/(Math.hypot(nx,ny,nz)||1);N[p]=nx*inv;N[p+1]=ny*inv;N[p+2]=nz*inv;}
  }
  if(colors&&work.colorVersion!==colors.version){work.colorVersion=colors.version;work.vertexColor=new Float32Array(pos.count*3);for(let i=0;i<pos.count;i++){const c=colorRGB(new THREE.Color(colors.getX(i),colors.getY(i),colors.getZ(i)));work.vertexColor.set(c,i*3);}}
  const fc=fog?colorRGB(fog.color):[0,0,0],stamp=++work.stamp,details=materials.map((m,i)=>{
   if(!m)return null;
   let cache=work.shades[i];if(!cache){cache={rgb:new Float32Array(pos.count*3),stamp:new Uint32Array(pos.count)};work.shades[i]=cache;}
   return{material:m,base:colorRGB(m.color||new THREE.Color('white')),cache,emissive:!!m.isMeshBasicMaterial,power:12+(1-(m.roughness??.7))*44,flat:!normals||!!m.flatShading,side:m.side,alpha:m.opacity??1,additive:m.blending===THREE.AdditiveBlending};
  });
  const shade=(i,d,target,j,fx,fy,fz)=>{
   const p=i*3,c=d.cache;
   if(d.flat||c.stamp[i]!==stamp){
    let nx=d.flat?fx:N[p],ny=d.flat?fy:N[p+1],nz=d.flat?fz:N[p+2];
    const vx=ox-P[p],vy=oy-P[p+1],vz=oz-P[p+2],distance=Math.hypot(vx,vy,vz)||1,iv=1/distance;
    if(d.side===THREE.BackSide||(d.side===THREE.DoubleSide&&nx*vx+ny*vy+nz*vz<0)){nx=-nx;ny=-ny;nz=-nz;}
    let shade=1;
    if(!d.emissive){const hx=lightX+vx*iv,hy=lightY+vy*iv,hz=lightZ+vz*iv,ih=1/(Math.hypot(hx,hy,hz)||1),diffuse=Math.max(0,nx*lightX+ny*lightY+nz*lightZ),spec=Math.pow(Math.max(0,(nx*hx+ny*hy+nz*hz)*ih),d.power)*.10;shade=.40+.61*diffuse+spec;}
    const blend=fog?clip((distance-fog.near)/(fog.far-fog.near)):0,base=work.vertexColor,keep=shade*(1-blend);
    c.rgb[p]=(base?base[p]:d.base[0])*keep+fc[0]*blend;c.rgb[p+1]=(base?base[p+1]:d.base[1])*keep+fc[1]*blend;c.rgb[p+2]=(base?base[p+2]:d.base[2])*keep+fc[2]*blend;c.stamp[i]=stamp;
   }
   target[j]=c.rgb[p];target[j+1]=c.rgb[p+1];target[j+2]=c.rgb[p+2];
  };
  let groupIndex=0;
  const add=(ia,ib,ic,offset=0)=>{
   while(groupIndex+1<groups.length&&offset>=groups[groupIndex].start+groups[groupIndex].count)groupIndex++;
   const d=details[groups.length?groups[groupIndex].materialIndex:0]||details[0];if(!d||d.material.visible===false||d.alpha===0)return;
   const a=ia*4,b=ib*4,c=ic*4;
   if(S[a+2]>=1||S[b+2]>=1||S[c+2]>=1||S[a+2]<=-1||S[b+2]<=-1||S[c+2]<=-1)return;
   const ax=S[a],ay=S[a+1],bx=S[b],by=S[b+1],cx=S[c],cy=S[c+1];
   if(Math.max(ax,bx,cx)<-1||Math.min(ax,bx,cx)>this.width+1||Math.max(ay,by,cy)<-1||Math.min(ay,by,cy)>this.height+1)return;
   const A=ia*3,B=ib*3,C=ic*3,ux=P[B]-P[A],uy=P[B+1]-P[A+1],uz=P[B+2]-P[A+2],vx=P[C]-P[A],vy=P[C+1]-P[A+1],vz=P[C+2]-P[A+2];
   let nx=(uy*vz-uz*vy)*orientation,ny=(uz*vx-ux*vz)*orientation,nz=(ux*vy-uy*vx)*orientation;
   const facing=nx*(ox-P[A])+ny*(oy-P[A+1])+nz*(oz-P[A+2]);
   if((d.side===THREE.FrontSide&&facing<=0)||(d.side===THREE.BackSide&&facing>=0))return;
   if(d.flat){const inv=1/(Math.hypot(nx,ny,nz)||1);nx*=inv;ny*=inv;nz*=inv;}
   let t=this.trianglePool[out.length];if(!t){t={xy:new Float64Array(6),invDepth:new Float64Array(3),rgb:new Float32Array(9)};this.trianglePool[out.length]=t;}
   t.xy[0]=ax;t.xy[1]=ay;t.xy[2]=bx;t.xy[3]=by;t.xy[4]=cx;t.xy[5]=cy;t.invDepth[0]=1/S[a+3];t.invDepth[1]=1/S[b+3];t.invDepth[2]=1/S[c+3];
   shade(ia,d,t.rgb,0,nx,ny,nz);shade(ib,d,t.rgb,3,nx,ny,nz);shade(ic,d,t.rgb,6,nx,ny,nz);
   t.alpha=d.alpha;t.additive=d.additive;t.opaque=d.alpha>.99;t.depth=(S[a+3]+S[b+3]+S[c+3])/3;t.ground=!!mesh.userData.softwareGrid;out.push(t);
  };
  const grid=mesh.userData.softwareGrid;
  if(grid){const stride=4;for(let j=0;j<grid;j+=stride)for(let i=0;i<grid;i+=stride){const a=j*(grid+1)+i,b=(j+stride)*(grid+1)+i,c=a+stride,d=b+stride;add(a,b,c);add(c,b,d);}}
  else if(geo.index){const idx=geo.index;for(let i=0;i<idx.count;i+=3)add(idx.getX(i),idx.getX(i+1),idx.getX(i+2),i);}
  else for(let i=0;i<pos.count;i+=3)add(i,i+1,i+2,i);
 }
}
