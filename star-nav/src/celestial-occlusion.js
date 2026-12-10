// Visibility of a point along a finite camera-to-target segment. Coordinates
// share the renderer's local, uniformly scaled frame; no astronomical data is
// changed. A target's own sphere is deliberately excluded from the blockers.
export function isPointInFrontOfCamera(target,viewMatrix,near=0){
 const m=viewMatrix.elements||viewMatrix;
 return m[2]*target.x+m[6]*target.y+m[10]*target.z+m[14]<-near;
}

export function isPointOccluded(camera,target,spheres,ignoreId=null){
 const dx=target.x-camera.x,dy=target.y-camera.y,dz=target.z-camera.z;
 const distance=Math.hypot(dx,dy,dz);if(!(distance>1e-12))return false;
 const ux=dx/distance,uy=dy/distance,uz=dz/distance;
 for(const sphere of spheres){
  if(ignoreId!=null&&sphere.id===ignoreId)continue;
  const radius=sphere.radius;if(!(radius>0))continue;
  const cx=sphere.center.x-camera.x,cy=sphere.center.y-camera.y,cz=sphere.center.z-camera.z;
  const along=cx*ux+cy*uy+cz*uz;
  if(along+radius<=0)continue;
  const closestSq=Math.max(0,cx*cx+cy*cy+cz*cz-along*along),radiusSq=radius*radius;
  if(closestSq>=radiusSq)continue;
  const halfChord=Math.sqrt(radiusSq-closestSq),entry=along-halfChord,exit=along+halfChord;
  const epsilon=Math.max(1e-8,radius*1e-6);
  if(entry>epsilon&&entry<distance-epsilon)return true;
  if(entry<=epsilon&&exit>epsilon&&distance>epsilon)return true;
 }
 return false;
}
