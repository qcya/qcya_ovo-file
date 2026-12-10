/** Floating-origin three-dimensional atlas mathematics. Units: light years. */
export const GALACTIC_ROTATION=[[-.0548755604162154,-.873437090234885,-.4838350155487132],[.4941094278755837,-.4448296299600112,.7469822444972189],[-.8676661490190047,-.1980763734312015,.4559837761750669]];
const vec=v=>[v?.[0]||0,v?.[1]||0,v?.[2]||0];
export const point3=(high,low=[0,0,0])=>({high:vec(high),low:vec(low)});
export const asPoint3=p=>Array.isArray(p)||ArrayBuffer.isView(p)?point3(p):p;
export function difference3(a,b){a=asPoint3(a);b=asPoint3(b);return[0,1,2].map(i=>(a.high[i]||0)-(b.high[i]||0)+((a.low[i]||0)-(b.low[i]||0)));}
export const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export function cameraBasis(yaw=0,elevation=Math.PI/2){const c=Math.cos(yaw),s=Math.sin(yaw),ce=Math.cos(elevation),se=Math.sin(elevation);return{right:[c,s,0],up:[-s*se,c*se,ce],front:[s*ce,-c*ce,se]};}
export function cameraDelta(dx,dy,scale,basis){return[0,1,2].map(i=>(basis.right[i]*dx-basis.up[i]*dy)*scale);}
export function project3(p,origin,basis,k,screen){const d=difference3(p,origin);return[screen[0]+dot3(d,basis.right)*k,screen[1]-dot3(d,basis.up)*k,dot3(d,basis.front),dot3(d,d)];}
export function galacticVector(v){const q=GALACTIC_ROTATION.map(r=>dot3(r,v));return[-q[0],-q[1],q[2]];}
const OBLIQUITY=23.43928*Math.PI/180;
export function eclipticToGalactic(v){const c=Math.cos(OBLIQUITY),s=Math.sin(OBLIQUITY);return galacticVector([v[0],v[1]*c-v[2]*s,v[1]*s+v[2]*c]);}
export function galacticPosition3(xyz,sunRadius=26000){const q=galacticVector(xyz);return[q[0]+sunRadius,q[1],q[2]];}
const stableSeed=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
const frameCache=new Map();
export function orbitalFrame(systemId){if(frameCache.has(systemId))return frameCache.get(systemId);let frame;if(systemId==='sol')frame=[[1,0,0],[0,1,0],[0,0,1]].map(eclipticToGalactic);else{const seed=stableSeed(systemId),a=(seed%6283)/1000,b=.3+((seed>>>12)%1900)/1000,c=Math.cos(a),s=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b);frame=[[c,s,0],[-s*cb,c*cb,sb],[s*sb,-c*sb,cb]];}frameCache.set(systemId,frame);return frame;}
export function localOrbitalVector(v,systemId){const f=orbitalFrame(systemId);return[0,1,2].map(i=>f[0][i]*v[0]+f[1][i]*v[1]+f[2][i]*v[2]);}
export function orbitalCamera(systemId){const f=orbitalFrame(systemId),sign=f[2][2]<0?-1:1,t=.35,n=[0,1,2].map(i=>f[2][i]*Math.cos(t)*sign+f[1][i]*Math.sin(t));return{yaw:Math.atan2(n[0],-n[1]),elevation:Math.asin(n[2])};}
export function shortestAngle(a,b){return((b-a+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI;}
