// The lift system lives in covered belly bays. A separate aft drive takes over
// during climb; the lift nozzles never become permanently exposed cruise pods.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
export function shipActuation({ascentFraction=1,near=false,arriving=false,parked=false,jump=false,coasting=false,prepareLift=0,landingStow=1,arrived=false,altitudeKm=100,wallTime=0}={}){
 const f=Math.max(0,ascentFraction);
 let liftDeploy=near?1-smooth((f-.13)/.10):0;
 let liftThrust=near?1-smooth((f-.065)/.10):0;
 let liftVector=near?smooth((f-.025)/.06)*(.38):0;
 let gearDeploy=near?1-smooth((f-.055)/.07):0;
 let mainThrust=arriving?0:near?smooth((f-.018)/.072):1;
 if(parked){liftDeploy=arrived?1-smooth(landingStow):smooth(prepareLift);liftThrust=0;mainThrust=0;liftVector=0;gearDeploy=1;}
 if(jump){liftDeploy=0;liftThrust=0;mainThrust=0;gearDeploy=0;}
 if(coasting){liftThrust=0;mainThrust=0;}
 // Vector is a fraction of a quarter turn, from downward to aft exhaust.
 const tilt=liftDeploy>.001?(1-liftVector)*Math.PI/2:0;
 return {liftDeploy,liftThrust,mainThrust,liftVector,gearDeploy,tilt,
  thrust:mainThrust>0||liftThrust>0,brake:!coasting&&!parked&&arriving&&liftThrust<.1,
  altitudeKm,parked,wallTime};
}
