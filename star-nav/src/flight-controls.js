// Camera gestures are local view changes. They never alter the plotted route.
export function attachFlightControls(canvas,renderer,onChange=()=>{}){
 const points=new Map();let previous=null;
 const gesture=()=>{const p=[...points.values()];if(!p.length)return null;return {x:p.reduce((a,q)=>a+q.x,0)/p.length,y:p.reduce((a,q)=>a+q.y,0)/p.length,d:p.length>1?Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y):0};};
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('pointerdown',e=>{if(e.button>2)return;points.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);previous=gesture();});
 canvas.addEventListener('pointermove',e=>{if(!points.has(e.pointerId))return;points.set(e.pointerId,{x:e.clientX,y:e.clientY});const next=gesture();if(previous&&next){renderer.adjustView({yawDelta:-(next.x-previous.x)*.006,pitchDelta:(next.y-previous.y)*.004,zoomFactor:next.d&&previous.d?previous.d/next.d:1});onChange(true);}previous=next;});
 const end=e=>{points.delete(e.pointerId);previous=gesture();};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);canvas.addEventListener('lostpointercapture',end);
 canvas.addEventListener('wheel',e=>{e.preventDefault();renderer.adjustView({zoomFactor:Math.exp(Math.max(-100,Math.min(100,e.deltaY))*.003)});onChange(true);},{passive:false});
 return ()=>{renderer.resetView();onChange(false);};
}
