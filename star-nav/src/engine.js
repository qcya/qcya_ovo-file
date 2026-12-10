import { CAT } from './catalog-data.js';
import { N } from './near-data.js';
import { canLand } from './landing-policy.js';
const AU=149597870.7,LY=9460730472580.8,C=299792.458,YR=31557600,DAY=86400;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,t)=>a+(b-a)*t,sm=t=>t*t*t*(10+t*(-15+6*t)),V=(a,b)=>a.map((x,i)=>x+b[i]),D=(a,b)=>a.map((x,i)=>x-b[i]),M=(a,s)=>a.map(x=>x*s),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),L=a=>Math.hypot(...a),U=a=>L(a)>1e-20?M(a,1/L(a)):[1,0,0],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],mix=(a,b,u)=>V(M(a,1-u),M(b,u)),logmix=(a,b,u)=>Math.exp(lerp(Math.log(Math.max(a,1e-9)),Math.log(Math.max(b,1e-9)),u));
const hash=s=>{let h=2166136261;for(let c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0};function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
const sys=id=>CAT.systems.find(s=>s.id===id),body=id=>CAT.bodies.find(b=>b.id===id),gas=b=>['jupiter','saturn','icegas','neptune','gas'].includes(b.style),port=b=>canLand(b)?'地表基地':'观测轨道';
function pos(b){let th=(hash(b.id)%10000)/10000*2*Math.PI,inc=((hash(b.id+'i')%1000)/1000-.5)*.07;if(b.parent){return V(pos(body(b.parent)),[b.orbit*Math.cos(th),b.orbit*Math.sin(th),b.orbit*Math.sin(th)*inc])}return M([Math.cos(th),Math.sin(th),Math.sin(th)*inc],b.au*AU)}
function boundary(s){return Math.max(120,...CAT.bodies.filter(b=>b.system===s.id).map(b=>b.au+30))*AU}
const gates=[];function fixedGate(id,a,b,off){let s=sys(a),t=sys(b);if(!s||!t)return;let d=U(D(t.xyz,s.xyz)),z=U(cross(d,[.1,.2,1]));gates.push({id,a:V(s.xyz,V(M(d,.18),M(z,off))),b:V(t.xyz,V(M(d,-.18),M(z,off))),delay:3*DAY})}fixedGate('P-17','sol','trappist',.06);fixedGate('P-28','gj436','hd189',.08);fixedGate('P-39','lhs1140','55cnc',.05);fixedGate('P-46','proxima','ross128',.06);
function shortest(a,b,use){let nodes=[{name:a.name,p:a.xyz},{name:b.name,p:b.xyz}];if(use)for(let g of gates){nodes.push({name:g.id+' 入口',p:g.a,g:g.id,delay:g.delay},{name:g.id+' 出口',p:g.b,g:g.id,delay:g.delay})}let n=nodes.length,dist=Array(n).fill(Infinity),prev=Array(n).fill(-1),seen=Array(n).fill(false);dist[0]=0;function cost(i,j){let x=nodes[i],y=nodes[j];return x.g&&x.g===y.g?x.delay:L(D(x.p,y.p))*YR/6+2*DAY}for(let k=0;k<n;k++){let i=-1;for(let j=0;j<n;j++)if(!seen[j]&&(i<0||dist[j]<dist[i]))i=j;if(i===1||i<0)break;seen[i]=true;for(let j=0;j<n;j++)if(!seen[j]&&j!==i){let v=dist[i]+cost(i,j);if(v<dist[j]){dist[j]=v;prev[j]=i}}}let ids=[];for(let i=1;i>=0;i=prev[i])ids.unshift(i);return ids.map(i=>nodes[i])}
function arc(points){let s=[0];for(let i=1;i<points.length;i++)s.push(s.at(-1)+L(D(points[i],points[i-1])));return {points,s,len:s.at(-1)}}
function bezPoint(ctrl,u){let q=ctrl.map(p=>p.slice());for(let j=q.length-1;j>0;j--)for(let k=0;k<j;k++)q[k]=mix(q[k],q[k+1],u);return q[0]}
function bezDerivative(ctrl,u){return bezPoint(ctrl.slice(1).map((p,i)=>M(D(p,ctrl[i]),ctrl.length-1)),u)}
function bez(a,b,c,d,count=240){return bezN([a,b,c,d],count)}
const GL5_X=[0,-.5384693101056831,.5384693101056831,-.906179845938664,.906179845938664];
const GL5_W=[.5688888888888889,.4786286704993665,.4786286704993665,.2369268850561891,.2369268850561891];
function bezArcLength(derivativeCtrl,from,to){
 const half=(to-from)/2,mid=(to+from)/2;let sum=0;
 for(let i=0;i<5;i++)sum+=GL5_W[i]*L(bezPoint(derivativeCtrl,mid+half*GL5_X[i]));
 return half*sum;
}
function bezN(ctrl,count=400){
 const controls=ctrl.map(p=>p.slice()),derivativeCtrl=controls.slice(1).map((p,i)=>M(D(p,controls[i]),controls.length-1));
 const points=Array.from({length:count+1},(_,i)=>bezPoint(controls,i/count)),s=[0];
 // Chords are adequate for drawing/collision samples, but not for timing: a
 // linear inverse of chord lengths made endpoint preview speeds wrong by 2–3%.
 // Integrate |B'(t)| instead, retaining the same Bezier geometry and endpoints.
 for(let i=1;i<=count;i++)s.push(s.at(-1)+bezArcLength(derivativeCtrl,(i-1)/count,i/count));
 return {points,s,len:s.at(-1),ctrl:controls,derivativeCtrl};
}
function segmentClear(a,b,o){let delta=D(b,a),f=clamp(dot(D(o.p,a),delta)/Math.max(dot(delta,delta),1e-18),0,1);return L(D(V(a,M(delta,f)),o.p))-o.r}
function clearance(path,obstacles){let min=Infinity;for(let o of obstacles)for(let i=1;i<path.points.length;i++){let d=segmentClear(path.points[i-1],path.points[i],o);min=Math.min(min,d);if(d<0)return d}return min}
function joinedPath(paths){
 let offset=0;const points=[],s=[],segments=[];
 for(const path of paths){segments.push({path,start:offset,end:offset+path.len});for(let i=points.length?1:0;i<path.points.length;i++){points.push(path.points[i]);s.push(offset+path.s[i]);}offset+=path.len;}
 return{points,s,len:offset,segments};
}
function safeTransfer(st,a,b,t0,t1){
 const length=L(D(b,a)),q=length*.23;
 const obstacles=[{p:[0,0,0],r:st.radius*1.015},...CAT.bodies.filter(x=>x.system===st.id).map(x=>({p:pos(x),r:x.radius*1.002}))];
 let path=bez(a,V(a,M(t0,q)),D(b,M(t1,q)),b,240);
 if(clearance(path,obstacles)>=0)return path;
 const frame=dirFrame(U(D(b,a))),directions=[frame[1],M(frame[1],-1),frame[2],M(frame[2],-1)];
 for(const f of [.18,.4,.85,1.5,3])for(const e of directions){
  const lift=M(e,Math.max(length*f,st.radius*2));
  path=bezN([a,V(a,M(t0,q)),V(mix(a,b,.32),lift),V(mix(a,b,.68),lift),D(b,M(t1,q)),b],400);
  if(clearance(path,obstacles)>=0)return path;
 }
 // Inner moons need a local approach before the interplanetary leg. Shortening
 // a single giant Bezier's arms turns its end into a near-cusp; separate curves
 // keep that turn at the actual local clearance scale and preserve tangency.
 const arm=p=>Math.min(q,Math.max(1e-5,Math.min(...obstacles.map(o=>L(D(p,o.p))-o.r))*.35));
 const sa=arm(a),sb=arm(b);
 const bends=[null,...directions,...directions.map((d,i)=>U(V(d,directions[(i+2)%directions.length])))];
 for(const f of [.18,.4,.85,1.5,3])for(const e of bends){
  const lift=e?M(e,Math.max(length*f,st.radius*2)):[0,0,0];
  const c1=V(mix(a,b,.32),lift),c2=V(mix(a,b,.68),lift);
  let da=U(D(c1,a)),db=U(D(b,c2)),exit,entry;
  if(dot(da,t0)<-.92||dot(db,t1)<-.92)continue;
  for(let i=0;i<3;i++){
   exit=V(a,M(V(t0,da),sa));entry=D(b,M(V(t1,db),sb));
   da=U(D(c1,exit));db=U(D(entry,c2));
  }
  const departure=bez(a,V(a,M(t0,sa*.65)),D(exit,M(da,sa*.65)),exit,80);
  const transit=bez(exit,c1,c2,entry,300);
  const approach=bez(entry,V(entry,M(db,sb*.65)),D(b,M(t1,sb*.65)),b,80);
  path=joinedPath([departure,transit,approach]);
  if(clearance(path,obstacles)>=0)return path;
 }
 return null;
}
function dirFrame(d){d=U(d);let y=U(cross(Math.abs(d[2])>.97?[0,1,0]:[0,0,1],d));return [d,y,U(cross(d,y))]}
function rot(p,f){return V(V(M(f[0],p[0]),M(f[1],p[1])),M(f[2],p[2]))}
// Shape-preserving Hermite curves keep both height and downrange motion
// monotonic. Position and heading are always derived from this same function.
function monotoneCurve(xs,ys,startSlope=0,endSlope=0){
 const h=xs.slice(1).map((x,i)=>x-xs[i]),d=h.map((v,i)=>(ys[i+1]-ys[i])/v),slopes=[startSlope];
 for(let i=1;i<xs.length-1;i++){
  if(d[i-1]*d[i]<=0)slopes.push(0);
  else {const w1=2*h[i]+h[i-1],w2=h[i]+2*h[i-1];slopes.push((w1+w2)/(w1/d[i-1]+w2/d[i]));}
 }
 slopes.push(endSlope);
 return x=>{
  let i=xs.findIndex((v,j)=>j<xs.length-1&&x<xs[j+1]);if(i<0)i=xs.length-2;
  const span=h[i],u=clamp((x-xs[i])/span,0,1),u2=u*u,u3=u2*u,a=ys[i],b=ys[i+1],av=slopes[i],bv=slopes[i+1];
  return {value:(2*u3-3*u2+1)*a+(u3-2*u2+u)*span*av+(-2*u3+3*u2)*b+(u3-u2)*span*bv,
   derivative:((6*u2-6*u)*a+(3*u2-4*u+1)*span*av+(-6*u2+6*u)*b+(3*u2-2*u)*span*bv)/span};
 };
}
function departureAscent(b,scale,first,last){
 const end=last.slice(1,4),endVelocity=last.slice(4,7),endRadius=L(end),duration=last[0];
 const theta0=Math.atan2(first[2],first[1]);let angle=Math.atan2(end[1],end[0])-theta0;
 while(angle<0)angle+=Math.PI*2;
 const h=endRadius-N.R,hover=Math.min(.018/scale,h*.12),runAngle=Math.min(.18/b.radius,angle*.03);
 const times=[0,.018,.055,.12,.35,.75,1];
 const heightCurve=monotoneCurve(times,[0,hover,hover,Math.max(hover*3,h*.0018),h*.18,h*.88,h],0,dot(end,endVelocity)/endRadius*duration);
 const angleCurve=monotoneCurve(times,[0,0,runAngle,Math.max(runAngle*2,angle*.0018),Math.max(runAngle*2.8,angle*.05),angle*.51,angle],0,(end[0]*endVelocity[1]-end[1]*endVelocity[0])/(endRadius*endRadius)*duration);
 return t=>{
  const h=heightCurve(t/duration),a=angleCurve(t/duration),radius=N.R+h.value,theta=theta0+a.value,c=Math.cos(theta),s=Math.sin(theta),vr=h.derivative/duration,omega=a.derivative/duration;
  return {q:[radius*c,radius*s,0],v:[vr*c-radius*s*omega,vr*s+radius*c*omega,0]};
 };
}
function near(b,dir,arr=false){
 const scale=b.radius/N.R,ts=Math.sqrt(scale**3*N.mass/Math.max(b.mass,1e-15)),center=pos(b);
 const space=Math.min(...CAT.bodies.filter(q=>q.system===b.system&&q.id!==b.id).map(q=>L(D(pos(q),center))-q.radius),L(center)-sys(b.system).radius);
 const maxR=Math.max(b.radius*1.23,Math.min(b.radius*16.12,b.radius+Math.max(0,space-b.radius)*.22));
 let endIndex=N.rows.findIndex(r=>r[0]>N.events[2]&&L(r.slice(1,4))*scale>=maxR);if(endIndex<0)endIndex=N.rows.length-1;
 const sample=N.rows.slice(0,endIndex+1),last=sample.at(-1);
 // Every named body has one stable port and orbital plane. A new destination
 // cannot rotate its terrain, move the launch site, or move arrival to the
 // antipode. System transfers bend to this fixed escape/capture tangent.
 const yaw=hash('port-heading:'+b.id)/4294967296*Math.PI*2;
 const inclination=(hash('port-plane:'+b.id)/4294967296-.5)*Math.PI*.6;
 const fixedDirection=[Math.cos(yaw)*Math.cos(inclination),Math.sin(yaw)*Math.cos(inclination),Math.sin(inclination)];
 const frame=dirFrame(fixedDirection),theta=Math.atan2(last[5],last[4]),sign=arr?-1:1;
 const orbitRow=N.rows.find(r=>r[0]>=N.events[0]),ascent=departureAscent(b,scale,sample[0],orbitRow);
 // Include every manoeuvre knot, not just the legacy table's sample times.
 const extra=[.018,.055,.12,.35,.75].map(f=>N.events[0]*f);
 const sampledTimes=[...new Set([...sample.map(r=>r[0]),...extra])].sort((a,b)=>a-b);
 const rows=sampledTimes.map(t=>{
  const r=sample.find(r=>r[0]===t)||[t,0,0,0,0,0,0,logmix(sample[0][7],orbitRow[7],t/N.events[0])];
  let qp=r.slice(1,4),vp=r.slice(4,7);
  if(t<=N.events[0]){const controlled=ascent(t);qp=controlled.q;vp=controlled.v;}
  const q=[qp[0]*Math.cos(theta)+qp[1]*Math.sin(theta),-qp[0]*Math.sin(theta)+qp[1]*Math.cos(theta),qp[2]];
  const v=[vp[0]*Math.cos(theta)+vp[1]*Math.sin(theta),-vp[0]*Math.sin(theta)+vp[1]*Math.cos(theta),vp[2]];
  const relative=rot(M(q,scale),frame),derivative=rot(M(v,scale/ts),frame),vel=M(derivative,sign);
  // Arrival traverses the same positions in reverse template time. vel always
  // means physical flight velocity; dRelativeDt means increasing template time.
  return {p:V(center,relative),relative,t:r[0]*ts,k:r[7]*scale,v:L(vel),vel,dRelativeDt:derivative};
 });
 let cum=0;for(let i=0;i<rows.length;i++){if(i)cum+=L(D(rows[i].relative,rows[i-1].relative));rows[i].arc=cum}
 const cuts=[0,...N.events.slice(0,3).map(t=>t*ts),rows.at(-1).t];
 return {body:b,arr,rows,cuts,scale,ts,center,frame,orbitalOnly:!canLand(b),portPosition:rows[0].p,portRelative:rows[0].relative,exitDirection:U(rows.at(-1).vel)};
}
function interp(arr,key,t){let lo=0,hi=arr.length-1;while(hi-lo>1){let m=(lo+hi)>>1;if(arr[m][key]<=t)lo=m;else hi=m}return [arr[lo],arr[hi],clamp((t-arr[lo][key])/Math.max(arr[hi][key]-arr[lo][key],1e-20),0,1)]}
function sampleArc(a,x){
 if(a.segments){x=clamp(x,0,a.len);const segment=a.segments.find(q=>x<q.end)||a.segments.at(-1);return sampleArc(segment.path,x-segment.start);}
 if(a.points.length===2){const delta=D(a.points[1],a.points[0]),u=clamp(x/Math.max(a.len,1e-18),0,1),relative=M(delta,u);return{p:u===0?a.points[0].slice():u===1?a.points[1].slice():V(a.points[0],relative),dir:U(delta),relative};}
 x=clamp(x,0,a.len);let lo=0,hi=a.s.length-1;
 while(hi-lo>1){let m=(lo+hi)>>1;if(a.s[m]<=x)lo=m;else hi=m}
 const u=clamp((x-a.s[lo])/Math.max(a.s[hi]-a.s[lo],1e-18),0,1);
 if(a.ctrl){
  const count=a.points.length-1,base=lo/count,target=x-a.s[lo];
  const derivativeCtrl=a.derivativeCtrl||a.ctrl.slice(1).map((p,i)=>M(D(p,a.ctrl[i]),a.ctrl.length-1));
  let lower=base,upper=hi/count,t=lerp(lower,upper,u);
  const tolerance=Math.max(1e-10,32*Number.EPSILON*Math.max(1,Math.abs(x)));
  // The table only brackets t. Solve the true within-cell arc length so that
  // dB/ds has unit magnitude, including at the near/system stage boundaries.
  for(let i=0;i<8;i++){
   const error=bezArcLength(derivativeCtrl,base,t)-target;
   if(Math.abs(error)<=tolerance)break;
   if(error>0)upper=t;else lower=t;
   const speed=L(bezPoint(derivativeCtrl,t)),candidate=t-error/Math.max(speed,1e-18);
   t=candidate>lower&&candidate<upper?candidate:(lower+upper)/2;
  }
  return {p:bezPoint(a.ctrl,t),dir:U(bezPoint(derivativeCtrl,t))};
 }
 return {p:mix(a.points[lo],a.points[hi],u),dir:U(D(a.points[hi],a.points[lo]))};
}

// Cubic Hermite interpolation makes rendered positions and nose direction use
// the same continuous curve. Small body-relative coordinates preserve precision
// from a few metres above the port even in a distant stellar-system frame.
function sampleNear(rows,t,arr=false){
 const [a,b,u]=interp(rows,'t',t),h=b.t-a.t,u2=u*u,u3=u2*u;
 const ap=a.relative,bp=b.relative,av=a.dRelativeDt,bv=b.dRelativeDt;
 const relative=V(V(M(ap,2*u3-3*u2+1),M(av,(u3-2*u2+u)*h)),V(M(bp,-2*u3+3*u2),M(bv,(u3-u2)*h)));
 const derivative=M(V(V(M(ap,6*u2-6*u),M(av,(3*u2-4*u+1)*h)),V(M(bp,-6*u2+6*u),M(bv,(3*u2-2*u)*h))),1/h);
 const velocity=M(derivative,arr?-1:1),fallback=M(D(bp,ap),arr?-1:1);
 return {relative,velocity,dir:U(L(velocity)>1e-12?velocity:fallback),v:L(velocity),k:logmix(a.k,b.k,u),arc:lerp(a.arc,b.arc,u)};
}
// Finite acceleration in route coordinate; max effective speed for warp is fictional.
function motion(len,v0,v1,vmax,acc){v0=Math.max(0,v0);v1=Math.max(0,v1);if(len<1e-8)return{duration:0,state:()=>({s:0,v:0})};let peak=Math.min(vmax,Math.sqrt(Math.max(0,acc*len+(v0*v0+v1*v1)/2)));peak=Math.max(peak,v0,v1);let up=(peak-v0)/acc,down=(peak-v1)/acc,a=(v0+peak)*up/2,b=(v1+peak)*down/2;if(a+b>len*(1+1e-8)){let t=2*len/Math.max(v0+v1,.00001);return{duration:t,state:x=>({s:len*clamp(x/t,0,1),v:lerp(v0,v1,clamp(x/t,0,1))})}}let mid=Math.max(0,(len-a-b)/Math.max(peak,1e-12)),duration=up+mid+down;return{duration,state:t=>{t=clamp(t,0,duration);if(t<up)return{s:v0*t+.5*acc*t*t,v:v0+acc*t};if(t<up+mid)return{s:a+peak*(t-up),v:peak};let z=t-up-mid;return{s:clamp(a+peak*mid+peak*z-.5*acc*z*z,0,len),v:Math.max(v1,peak-acc*z)}}}}
// Spatial time compression keeps the first frames outside a planet close to
// that planet. Both endpoint derivatives match the neighbouring preview stages.
function exponentialK(slope){
 slope=clamp(slope,1e-28,70);let lo=-80,hi=80;
 for(let i=0;i<64;i++){const k=(lo+hi)/2,value=Math.abs(k)<1e-8?1:k/Math.expm1(k);if(value>slope)lo=k;else hi=k}
 return(lo+hi)/2;
}
function exponentialPart(k,u){return Math.abs(k)<1e-7?u:Math.expm1(k*u)/Math.expm1(k)}
function displayFraction(s,u){
 if(u<=0)return 0;if(u>=1)return 1;
 const a=exponentialPart(s.displayK0??0,u)**(s.displayPower0??1),b=exponentialPart(s.displayK1??0,1-u)**(s.displayPower1??1);
 return a/(a+b);
}
function nearTimeFraction(s,u){
 if(s.launchTimeCurve)return s.arr?1-s.launchTimeCurve(1-u).value:s.launchTimeCurve(u).value;
 const a=s.displayTimeSlope0??1,b=s.displayTimeSlope1??1,u2=u*u,u3=u2*u;
 return clamp(-2*u3+3*u2+(u3-2*u2+u)*a+(u3-u2)*b,0,1);
}
function timeAtDistance(motion,distance){
 if(distance<=0)return 0;const end=motion.state(motion.duration).s;if(distance>=end)return motion.duration;
 let lo=0,hi=motion.duration;for(let i=0;i<50;i++){const mid=(lo+hi)/2;if(motion.state(mid).s<distance)lo=mid;else hi=mid}
 return(lo+hi)/2;
}
function build(a,b,use=true){if(a.id===b.id)throw Error('请选择不同的出发地和目的地');const A=sys(a.system),B=sys(b.system),same=A.id===B.id,pa=pos(a),pb=pos(b);let route=same?[]:shortest(A,B,use),stages=[],elapsed=0,dist=0,vid=0;function push(s){s.t0=elapsed;s.d0=dist;s.v0=vid;elapsed+=s.duration;dist+=s.length;vid+=s.preview;s.t1=elapsed;s.d1=dist;s.v1=vid;stages.push(s)}
 let outDir,inDir,da,db,ctrlA,ctrlB,exit,entry;
 if(same){let delta=D(pb,pa),dir=U(delta),lift=U(cross(dir,[0,1,.1]));if(L(cross(dir,[0,1,.1]))<.1)lift=[0,0,1];let q=L(delta)*.27;ctrlA=V(V(pa,M(dir,q)),M(lift,q*.7));ctrlB=V(V(pb,M(dir,-q)),M(lift,q*.7));outDir=U(D(ctrlA,pa));inDir=U(D(pb,ctrlB));}
 else{da=U(D(route[1].p,route[0].p));db=U(D(route.at(-1).p,route.at(-2).p));exit=M(da,boundary(A));entry=M(db,-boundary(B));let delta=D(exit,pa),q=L(delta)*.25;outDir=U(V(delta,[0,0,q*.7]));inDir=U(V(D(pb,entry),[0,0,-L(D(pb,entry))*.18]));}
 const dep=near(a,outDir),arr=near(b,inDir,true),nr=dep.rows,ar=arr.rows;
 outDir=dep.exitDirection;inDir=arr.exitDirection;
 function nearStages(track,bb,arrival){
  const rs=track.rows,c=track.cuts.slice(),names=arrival?['引力区接近','轨道捕获制动','停泊轨道','下降着陆']:['地表起飞','停泊轨道滑行','轨道逃逸加速','开放逃逸轨迹'];
  if(arrival)c.reverse();
  for(let i=0;i<4;i++){
   // Appearance never grants landing permission. Unconfirmed/gaseous worlds
   // retain their orbit/capture legs, but have no surface launch or descent.
   if(track.orbitalOnly&&((arrival&&i===3)||(!arrival&&i===0)))continue;
   const t0=c[i],t1=c[i+1],lo=Math.min(t0,t1),hi=Math.max(t0,t1);
   let p=rs.filter(r=>r.t>=lo-1e-5&&r.t<=hi+1e-5);
   if(p.length<2)p=[rs[0],rs.at(-1)];if(arrival)p.reverse();
   const path=arc(p.map(r=>r.p)),coasting=arrival?i===2:i===1;
   push({nearArc0:p[0].arc,track,phaseIndex:i,kind:'near',body:bb,system:sys(bb.system),arr:arrival,orbitalOnly:track.orbitalOnly,coasting,rows:rs,nearStart:t0,nearEnd:t1,path,length:path.len,duration:Math.abs(t1-t0),preview:(arrival?[12,10,12,16]:[12,12,10,12])[i],title:track.orbitalOnly&&arrival&&i===2?'进入观测轨道':names[i],mode:coasting?'轨道滑行':'聚变推进',target:arrival&&i===3?bb.name+port(bb):names[i],voice:arrival?`正在执行${bb.name}${names[i]}，请保持预定轨迹。`:`${bb.name}，${names[i]}。曲率引擎保持锁止。`});
  }
 }
 function transfer(s,from,to,tan0,tan1,v0,v1,title,body0,body1,zoom0,zoom1){let p=safeTransfer(s,from,to,tan0,tan1);if(!p)throw Error('当前星表相位无法生成安全转移路线，请换用其他航点。');let mot=motion(p.len,v0,v1,.02*C,.009);push({kind:'system',system:s,path:p,motion:mot,duration:mot.duration,length:p.len,preview:same?32:22,title,mode:'反物质推进',target:body1?body1.name+' 接近区':'曲率准入边界',voice:`${title}，保持规划转移航线。曲率引擎锁止。`,body0,body1,zoom0,zoom1})}
 nearStages(dep,a,false);
 const p0=nr.at(-1).p,p1=ar.at(-1).p,v0=nr.at(-1).v,v1=ar.at(-1).v,k0=nr.at(-1).k,k1=ar.at(-1).k;
 if(same){transfer(A,p0,p1,outDir,inDir,v0,v1,'恒星系内转移',a,b,k0,k1)}else{
 transfer(A,p0,exit,outDir,da,v0,.02*C,'恒星系出港',a,null,k0,boundary(A)/420);
 for(let i=0;i<route.length-1;i++){let x=route[i],y=route[i+1];if(x.g&&x.g===y.g){push({kind:'jump',from:x.p,to:y.p,length:0,duration:x.delay,preview:7,title:x.g+' 虫洞穿越',mode:'虫洞接驳',target:y.name,voice:`已进入${x.g}虫洞。正在切换出口参考系。`});continue}
 let p= i===0?V(x.p,M(exit,1/LY)):x.p,q=i===route.length-2?V(y.p,M(entry,1/LY)):y.p;let path=arc([p,q]),vstart=i===0?.02*C:0,vend=i===route.length-2?.02*C:0,mot=motion(path.len*LY,vstart,vend,6*C,6*C/(2*DAY));push({kind:'warp',path,motion:mot,length:path.len*LY,duration:mot.duration,preview:28,title:'曲率高速航行',mode:'曲率巡航',target:y.name,voice:`曲率准入有效。沿分配航道前往${y.name}。`})}
 transfer(B,entry,p1,db,inDir,.02*C,v1,'恒星系进港',null,b,boundary(B)/420,k1);
 }
 nearStages(arr,b,true);
 const factor=164/vid;vid=0;for(const s of stages){s.preview*=factor;s.v0=vid;vid+=s.preview;s.v1=vid}
 const harmonic=(a,b)=>2*a*b/(a+b);
 for(let i=0;i<stages.length;i++){const s=stages[i];if(s.kind!=='near')continue;const rate=s.duration/s.preview,left=stages[i-1],right=stages[i+1];
  s.displayTimeSlope0=left?.kind==='near'?harmonic(left.duration/left.preview,rate)/rate:1;
  s.displayTimeSlope1=right?.kind==='near'?harmonic(right.duration/right.preview,rate)/rate:1;
  if((!s.arr&&s.phaseIndex===0)||(s.arr&&s.phaseIndex===3)){
   // Spend the opening seconds close enough to read the lift, low translation
   // and bank into climb. Physical time then accelerates continuously to orbit.
   const endSlope=s.arr?s.displayTimeSlope0:s.displayTimeSlope1;
   const departureKnots=[0,.9/s.preview,2.2/s.preview,3.5/s.preview,.65,.85,1];
   s.launchTimeCurve=monotoneCurve(s.arr?[0,.12,.32,.5,.69,.85,1]:departureKnots,[0,.018,.055,.12,.35,.75,1],.15,endSlope);
  }
 }
 const joinRates=stages.slice(1).map((right,i)=>{const left=stages[i];
  if(left.kind==='near')return sampleNear(left.rows,left.nearEnd,left.arr).v*left.duration/left.preview;
  if(right.kind==='near')return sampleNear(right.rows,right.nearStart,right.arr).v*right.duration/right.preview;
  if(left.kind==='jump'||right.kind==='jump')return 0;
  if(left.kind==='system'||right.kind==='system')return boundary((left.kind==='system'?left:right).system)*.05;
  return Math.min(left.motion.state(left.duration).v*left.duration/left.preview,right.motion.state(0).v*right.duration/right.preview);
 });
 for(let i=0;i<stages.length;i++){const s=stages[i];if(s.kind!=='system'&&s.kind!=='warp')continue;
  const r0=(joinRates[i-1]??0)*s.preview/s.length,r1=(joinRates[i]??0)*s.preview/s.length;
  s.displayPower0=r0<=0?2:1;s.displayPower1=r1<=0?2:1;
  s.displayK0=r0>0?exponentialK(r0):null;s.displayK1=r1>0?exponentialK(r1):null;
  if(s.displayK0===null&&s.displayK1===null){s.displayK0=4;s.displayK1=4;}
  else if(s.displayK0===null)s.displayK0=Math.max(0,s.displayK1)/2;
  else if(s.displayK1===null)s.displayK1=Math.max(0,s.displayK0)/2;
 }
 return {a,b,A,B,same,route,stages,departureMode:canLand(a)?'surface':'orbit',arrivalMode:canLand(b)?'surface':'orbit',departureTrack:dep,arrivalTrack:arr,duration:elapsed,distance:dist,preview:vid,jumps:stages.filter(s=>s.kind==='jump').length,span:same?L(D(pb,pa)):L(D(A.xyz,B.xyz))*LY};
}
function state(m,t){
 t=clamp(t,0,m.preview);
 let j=m.stages.findIndex(s=>t<s.v1);if(j<0)j=m.stages.length-1;
 const s=m.stages[j],u=t>=m.preview-1e-8?1:clamp((t-s.v0)/s.preview,0,1);
 const dt=s.kind==='system'||s.kind==='warp'?timeAtDistance(s.motion,s.length*displayFraction(s,u)):s.duration*(s.kind==='near'?nearTimeFraction(s,u):u);
 let p,dir,v,k,local,relativePosition=null,relativeVelocity=null,segmentRelativePosition=null,heightKm=null,progress=0;
 if(s.kind==='near'){
  const q=sampleNear(s.rows,lerp(s.nearStart,s.nearEnd,s.duration?dt/s.duration:u),s.arr);
  relativePosition=q.relative;relativeVelocity=q.velocity;p=V(s.track.center,q.relative);dir=q.dir;v=q.v;k=q.k;
  const rawHeight=L(q.relative)-s.body.radius;heightKm=Math.abs(rawHeight)<1e-8?0:Math.max(0,rawHeight);
  progress=clamp(Math.abs(q.arc-s.nearArc0),0,s.length);if(u===0)progress=0;if(u===1)progress=s.length;local=true;
 }else if(s.kind==='jump'){
  p=u<.5?s.from:s.to;
  // A wormhole is a topological transition, never an ordinary velocity vector.
  const prev=m.stages[j-1],next=m.stages[j+1];
  dir=u<.5&&prev?.path?sampleArc(prev.path,prev.path.len).dir:next?.path?sampleArc(next.path,0).dir:[1,0,0];
  v=0;k=.00002*LY;local=false;
 }else{
  const mo=s.motion.state(dt),res=sampleArc(s.path,mo.s/(s.kind==='warp'?LY:1));
  p=res.p;dir=res.dir;v=mo.v;progress=mo.s;local=s.kind==='system';
  if(s.kind==='warp'&&res.relative)segmentRelativePosition=M(res.relative,LY);
  if(local){
   const wide=Math.max(s.zoom0,s.zoom1,s.length/450);
   k=u<.5?logmix(s.zoom0,wide,sm(u*2)):logmix(wide,s.zoom1,sm((u-.5)*2));
  }else{
   k=Math.max(AU*1.5,s.length/370);
   if(j>0){const prev=m.stages[j-1];if(prev.kind==='system'||prev.kind==='jump')k=logmix(prev.kind==='jump'?.00002*LY:prev.zoom1,k,sm(clamp(u*4,0,1)))}
   if(j+1<m.stages.length){const next=m.stages[j+1];if(next.kind==='system'||next.kind==='jump')k=logmix(k,next.kind==='jump'?.00002*LY:next.zoom0,sm(clamp((u-.75)*4,0,1)))}
  }
 }
 const atEnd=t>=m.preview-1e-8,az=v>1e-10?(Math.atan2(dir[1],dir[0])*180/Math.PI+360)%360:null;
 const el=v>1e-10?Math.atan2(dir[2],Math.hypot(dir[0],dir[1]))*180/Math.PI:null;
 const world=local?V(s.system.xyz,M(p,1/LY)):p;
 return{m,j,s,u,displayU:u,physicalU:s.duration?dt/s.duration:u,dt,t,p,dir,v,k,local,relativePosition,relativeVelocity,segmentRelativePosition,heightKm,
  radial:relativePosition?U(relativePosition):null,
  phase:s.kind==='near'?(s.arr?'arrival':'departure'):s.kind,orbitalOnly:!!s.orbitalOnly,coasting:!!s.coasting,
  elapsed:s.t0+dt,progress,remain:atEnd?0:Math.max(0,m.distance-s.d0-progress),next:Math.max(0,s.length-progress),world,az,el,atEnd};
}

function getNearForBody(m,arrival=false){return arrival?m.arrivalTrack:m.departureTrack}

export { CAT,N,AU,LY,C,YR,DAY,clamp,lerp,sm,V,D,M,dot,L,U,cross,mix,logmix,
 hash,rng,sys,body,gas,port,pos,boundary,gates,shortest,arc,bez,bezN,
 sampleArc,sampleNear,dirFrame,rot,motion,near,build,state,getNearForBody,displayFraction,timeAtDistance };
