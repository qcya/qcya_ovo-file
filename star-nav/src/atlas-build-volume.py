#!/usr/bin/env python3
"""Precompute finite-thickness galaxy particle volumes from existing density art.
The star clouds are illustrative density samples, not a catalogue of measured stars.
"""
from pathlib import Path
import numpy as np,json,hashlib
from PIL import Image
ROOT=Path(__file__).resolve().parent;OUT=ROOT/'assets/atlas';chunks=[];meta={};offset=0
for name in ['milkyway','spiral0','spiral1','elliptical0','elliptical1','irregular0','irregular1']:
 n=24000 if name=='milkyway' else 7000
 im=np.asarray(Image.open(OUT/('galaxy-'+name+'.webp')).convert('RGBA'));h,w=im.shape[:2]
 rng=np.random.default_rng(int(hashlib.sha256(('volume-'+name).encode()).hexdigest()[:8],16));alpha=im[:,:,3].astype(float)/255
 yy,xx=np.mgrid[:h,:w];rr=np.hypot((xx-w/2)/(w/2),(yy-h/2)/(h/2));density=np.where(rr<.99,alpha**.78,0);p=density.ravel();p/=p.sum();ix=rng.choice(len(p),n,p=p)
 x=((ix%w)+rng.random(n)-w/2)/(w/2);y=-(ix//w+rng.random(n)-h/2)/(h/2);r=np.hypot(x,y);theta=np.arctan2(y,x)
 if 'elliptical' in name:z=rng.normal(size=n)*np.maximum(.025,.20*np.exp(-r*1.8))
 elif 'irregular' in name:z=rng.normal(size=n)*(.025+.04*np.exp(-r*2))+.018*np.sin(x*4+y*8)
 else:
  # Thin and thick discs plus a genuine three-dimensional central bulge.
  sigma=.007+.055*np.exp(-(r/.17)**2);sigma*=np.where(rng.random(n)<.12,3,1)
  z=rng.normal(size=n)*sigma+.035*np.maximum(0,(r-.55)/.45)**2*np.sin(theta-.3)
 color=im.reshape(-1,4)[ix,:3].astype(float);warm=color[:,0]>color[:,2]*.98;core=r<.14
 colorid=np.where(core,2,np.where(warm,1,0)).astype(np.uint8)
 brightness=np.clip(80+rng.random(n)*115+alpha.ravel()[ix]*45,35,255).astype(np.uint8)
 records=np.zeros(n,dtype=np.dtype([('x','<i2'),('y','<i2'),('z','<i2'),('color','u1'),('light','u1')]))
 for k,v in [('x',x),('y',y),('z',z)]:records[k]=np.clip(np.round(v*30000),-32767,32767).astype(np.int16)
 records['color']=colorid;records['light']=brightness;blob=records.tobytes();chunks.append(blob);meta[name]={'offset':offset,'count':n,'stride':8};offset+=len(blob)
 print(name,n,'rms height',float(np.std(z)),flush=True)
file='galaxy-volumes-v1.bin';(OUT/file).write_bytes(b''.join(chunks))
(ROOT/'atlas-volume-data.js').write_text('export const GALAXY_VOLUME_DATA = '+json.dumps({'version':'volume-1','file':file,'scale':30000,'groups':meta},separators=(',',':'))+';\n')
print('bytes',offset)
