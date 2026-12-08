// Deterministic material generation. No network or generative-image service.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
function ihash(x,y,z,seed){let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,2147483647)^seed;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295;}
function noise(x,y,z,seed){const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z);x-=a;y-=b;z-=c;x=x*x*(3-2*x);y=y*y*(3-2*y);z=z*z*(3-2*z);return mix(mix(mix(ihash(a,b,c,seed),ihash(a+1,b,c,seed),x),mix(ihash(a,b+1,c,seed),ihash(a+1,b+1,c,seed),x),y),mix(mix(ihash(a,b,c+1,seed),ihash(a+1,b,c+1,seed),x),mix(ihash(a,b+1,c+1,seed),ihash(a+1,b+1,c+1,seed),x),y),z);}
function fbm(x,y,z,seed,oct=6){let v=0,a=.52;for(let i=0;i<oct;i++){v+=noise(x,y,z,seed+i*751)*a;x=x*2.03+17.1;y=y*2.03-9.2;z=z*2.03+4.4;a*=.49;}return v;}
function rgb(s){return [parseInt(s.slice(1,3),16),parseInt(s.slice(3,5),16),parseInt(s.slice(5,7),16)];}
function ramp(p,t){t=clamp(t)*(.9999*(p.length-1));const i=Math.floor(t);return p[i].map((x,j)=>mix(x,p[i+1][j],t-i));}
export function generateMaterial(recipe,width=1024,height=512,progress=()=>{}){
 const data=new Uint8Array(width*height*4),pal=recipe.palette.map(rgb),seed=recipe.seed|0;
 const craters=Array.from({length:28},(_,i)=>{const y=ihash(i,7,3,seed)*2-1,a=ihash(i,8,3,seed)*Math.PI*2,r=Math.sqrt(1-y*y);return [r*Math.cos(a),y,r*Math.sin(a),.008+ihash(i,9,3,seed)*.10]});
 for(let j=0;j<height;j++){
  const lat=(.5-j/(height-1))*Math.PI,y=Math.sin(lat),cl=Math.cos(lat);
  for(let i=0;i<width;i++){
   const lon=(i/(width-1)-.5)*Math.PI*2,x=cl*Math.cos(lon),z=cl*Math.sin(lon),n=fbm(x*3.5+8,y*3.5,z*3.5,seed),detail=fbm(x*42,y*42,z*42,seed+373,3);
   let c,t=clamp((n-.21)*1.8);
   if(recipe.type==='gas'||recipe.type==='venus'){
    const wav=fbm(x*5,y*5,z*5,seed,4),bands=.5+.22*Math.sin(y*68+wav*12)+.13*Math.sin(y*142+wav*8)+.12*Math.sin(y*28);
    const storm=Math.exp(-((x-.40)**2/.045+(y+.24)**2/.003+(z-.75)**2/.10));
    t=clamp(bands-storm*.35);c=ramp(pal,t);
   }else if(recipe.type==='ocean'){
    c=ramp(pal,.12+detail*.23);if(Math.abs(y)>.82){const ice=clamp((Math.abs(y)-.82)*6+n*.25);c=c.map((a,k)=>mix(a,[196,219,220][k],ice));}
   }else if(recipe.type==='earth'){
    const land=n-recipe.seaLevel;if(land<0)c=[18+detail*13,62+detail*20,102+detail*25];else c=ramp(pal,clamp(.46+land*2));
    if(Math.abs(y)>.86)c=c.map((a,k)=>mix(a,[225,232,224][k],clamp((Math.abs(y)-.86)*8)));
   }else if(recipe.type==='ice'){
    const cracks=1-clamp(Math.abs(Math.sin((n*8+y*2+x)*18))*8);c=ramp(pal,clamp(.55+n*.5-cracks*.55));
   }else if(recipe.type==='lava'){
    const ridges=Math.abs(fbm(x*13,y*13,z*13,seed,4)-.5);c=ramp(pal,ridges<.032?clamp(.68+detail*.32):detail*.33);
   }else{
    let crater=0;for(const p of craters){const d=Math.hypot(x-p[0],y-p[1],z-p[2])/p[3];if(d<1.2)crater+=d<.75?-.10*(1-d/.75):.12*Math.exp(-((d-.9)**2)*110);}
    c=ramp(pal,clamp(t+crater+(detail-.5)*.28));
   }
   const grain=.92+noise(x*220,y*220,z*220,seed+175)*.16,idx=(j*width+i)*4;
   data[idx]=clamp(c[0]*grain,0,255);data[idx+1]=clamp(c[1]*grain,0,255);data[idx+2]=clamp(c[2]*grain,0,255);data[idx+3]=255;
  }
  if(j%64===0)progress(j/height);
 }
 const size=129,heightfield=new Float32Array(size*size);
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
  const x=(i/(size-1)-.5)*10,z=(j/(size-1)-.5)*10,r=Math.hypot(x,z),flat=clamp((r-.6)/1.4);
  heightfield[j*size+i]=Math.max(0,fbm(x,z,7,seed,5)-.32)*flat*recipe.roughness;
 }
 return {texture:{width,height,data},heightfield};
}
if(typeof self!=='undefined'&&typeof document==='undefined')self.onmessage=({data:{id,recipe,width,height}})=>{
 try{const result=generateMaterial(recipe,width,height,p=>self.postMessage({id,progress:p}));self.postMessage({id,result},[result.texture.data.buffer,result.heightfield.buffer]);}catch(e){self.postMessage({id,error:e.message});}
};
