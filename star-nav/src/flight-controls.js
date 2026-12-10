// Camera gestures are local view changes. They never alter the plotted route.
export function attachFlightControls(canvas,renderer,onChange=()=>{}){
 const points=new Map();let previous=null;
 const gesture=()=>{const p=[...points.values()];if(!p.length)return null;return {x:p.reduce((a,q)=>a+q.x,0)/p.length,y:p.reduce((a,q)=>a+q.y,0)/p.length,d:p.length>1?Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y):0,mode:p.length>1?'pan':p[0].mode};};
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('pointerdown',e=>{
  const touch=e.pointerType==='touch'||e.pointerType==='pen';
  if(!touch&&e.button!==1&&e.button!==2)return;
  e.preventDefault();points.set(e.pointerId,{x:e.clientX,y:e.clientY,mode:touch||e.button===2?'rotate':'pan'});canvas.setPointerCapture(e.pointerId);previous=gesture();
 });
 canvas.addEventListener('pointermove',e=>{
  const point=points.get(e.pointerId);if(!point)return;point.x=e.clientX;point.y=e.clientY;
  const next=gesture();if(previous&&next){
   const dx=next.x-previous.x,dy=next.y-previous.y,zoomFactor=next.d&&previous.d?previous.d/next.d:1;
   if(dx||dy||zoomFactor!==1){
    // Positive renderer pitch lowers the orbiting camera; dragging upward
    // therefore has the opposite sign to screen-space Y.
    renderer.adjustView(next.mode==='pan'?{panX:dx,panY:dy,zoomFactor}:{yawDelta:-dx*.006,pitchDelta:-dy*.004,zoomFactor});onChange(true);
   }
  }previous=next;
 });
 const end=e=>{points.delete(e.pointerId);previous=gesture();};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);canvas.addEventListener('lostpointercapture',end);
 canvas.addEventListener('wheel',e=>{e.preventDefault();renderer.adjustView({zoomFactor:Math.exp(Math.max(-100,Math.min(100,e.deltaY))*.003)});onChange(true);},{passive:false});
 return ()=>{renderer.resetView();onChange(false);};
}
