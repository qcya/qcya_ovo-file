#!/usr/bin/env python3
"""Reproject NASA VTAD's Saturn model texture using its actual mesh and UVs.

This is a display-model texture, not a new observational or real-time map.
The checked-in JPG can be regenerated from the official GLB or --source FILE.
Requires numpy and Pillow, the same dependencies as atlas-build.py.
"""
from pathlib import Path
from urllib.request import urlopen
import argparse, hashlib, io, json, math, struct
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent
MODEL_URL = 'https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/s/Saturn_1_120536.glb'
SOURCE_SHA256 = '8dbfde533b13e938408d8aded1d1ce48a084806233f67775371d83013dba7d38'


def read_model(raw):
    if raw[:4] != b'glTF':
        raise ValueError('Expected the NASA Saturn glTF binary')
    length, kind = struct.unpack_from('<II', raw, 12)
    model = json.loads(raw[20:20+length])
    offset = 20+length
    binary_length, binary_kind = struct.unpack_from('<II', raw, offset)
    data = raw[offset+8:offset+8+binary_length]

    def view(index):
        v = model['bufferViews'][index]
        start = v.get('byteOffset', 0)
        return data[start:start+v['byteLength']]

    def accessor(index):
        a = model['accessors'][index]
        dtype = {5126:'<f4', 5123:'<u2', 5125:'<u4'}[a['componentType']]
        size = {'VEC3':3, 'VEC2':2, 'SCALAR':1}[a['type']]
        return np.frombuffer(view(a['bufferView']), dtype=dtype,
                             count=a['count']*size, offset=a.get('byteOffset',0)).reshape(a['count'],size)

    primitive = model['meshes'][0]['primitives'][0]
    material = model['materials'][primitive['material']]
    texture_index = material['pbrMetallicRoughness']['baseColorTexture']['index']
    image = model['images'][model['textures'][texture_index]['source']]
    texture = np.asarray(Image.open(io.BytesIO(view(image['bufferView']))).convert('RGB'))
    return accessor(primitive['attributes']['POSITION']), accessor(primitive['attributes']['TEXCOORD_0']), accessor(primitive['indices']).reshape(-1,3), texture


def reproject(raw, width=2048, height=1024):
    positions, uvs, triangles, texture = read_model(raw)
    positions = positions.astype(float)
    unit = positions / np.linalg.norm(positions,axis=1)[:,None]
    lon = (np.arctan2(unit[:,2],-unit[:,0])/math.tau+1)%1
    lat = np.arccos(np.clip(unit[:,1],-1,1))/math.pi
    result = np.zeros((height,width,3),dtype=np.float32)
    covered = np.zeros((height,width),dtype=bool)
    th,tw = texture.shape[:2]
    for triangle in triangles:
        a,b,c = positions[triangle]
        e1,e2 = b-a,c-a
        normal = np.cross(e1,e2)
        q00,q01,q11 = np.dot(e1,e1),np.dot(e1,e2),np.dot(e2,e2)
        determinant = q00*q11-q01*q01
        if determinant<1e-12:
            continue
        u,v = lon[triangle].copy(),lat[triangle]
        if np.ptp(u)>.5:
            u[u<.5]+=1
        xmin,xmax = math.floor(u.min()*width)-2,math.ceil(u.max()*width)+2
        if v.min()<.025 or v.max()>.975:
            xmin,xmax = 0,width-1
        # A projected triangle edge curves towards the pole. Its latitude can
        # extend beyond all three vertices, so bound the actual edges as well.
        steps=np.linspace(0,1,33)[:,None]
        edge=np.vstack([a*(1-steps)+b*steps,b*(1-steps)+c*steps,c*(1-steps)+a*steps])
        edge_lat=np.arccos(np.clip(edge[:,1]/np.linalg.norm(edge,axis=1),-1,1))/math.pi
        ymin,ymax = max(0,math.floor(edge_lat.min()*height)-2),min(height-1,math.ceil(edge_lat.max()*height)+2)
        yy,xx = np.mgrid[ymin:ymax+1,xmin:xmax+1]
        longitude=(xx+.5)/width*math.tau
        latitude=(.5-(yy+.5)/height)*math.pi
        direction=np.stack([-np.cos(latitude)*np.cos(longitude),np.sin(latitude),np.cos(latitude)*np.sin(longitude)],axis=-1)
        denom=direction@normal
        distance=np.dot(a,normal)/np.where(np.abs(denom)>1e-12,denom,np.nan)
        local=direction*distance[...,None]-a
        q20,q21=local@e1,local@e2
        B=(q11*q20-q01*q21)/determinant
        C=(q00*q21-q01*q20)/determinant
        A=1-B-C
        valid=(distance>0)&(A>=-1e-7)&(B>=-1e-7)&(C>=-1e-7)
        if not valid.any():
            continue
        uv=uvs[triangle]
        sample=A[valid,None]*uv[0]+B[valid,None]*uv[1]+C[valid,None]*uv[2]
        # Each of the model's six cube charts occupies one 1024px square.
        # Stay inside that chart's texel centres instead of filtering white
        # unused atlas padding into the reprojected cube-face boundaries.
        col=min(3,int(uv[:,0].mean()*4));row=min(2,int(uv[:,1].mean()*3))
        sx=np.clip(sample[:,0]*tw-.5,col*tw/4,(col+1)*tw/4-1)
        sy=np.clip(sample[:,1]*th-.5,row*th/3,(row+1)*th/3-1)
        ix,iy=np.floor(sx).astype(int),np.floor(sy).astype(int)
        jx,jy=np.minimum(ix+1,tw-1),np.minimum(iy+1,th-1)
        fx,fy=(sx-ix)[:,None],(sy-iy)[:,None]
        colors=(texture[iy,ix]*(1-fx)+texture[iy,jx]*fx)*(1-fy)+(texture[jy,ix]*(1-fx)+texture[jy,jx]*fx)*fy
        result[yy[valid],xx[valid]%width]=colors
        covered[yy[valid],xx[valid]%width]=True
    if not covered.all():
        raise ValueError(f'Uncovered projection pixels: {np.count_nonzero(~covered)}')
    return Image.fromarray(np.clip(result,0,255).astype('uint8'),'RGB')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--source',type=Path)
    args=parser.parse_args()
    raw=args.source.read_bytes() if args.source else urlopen(MODEL_URL,timeout=45).read()
    digest=hashlib.sha256(raw).hexdigest()
    if digest!=SOURCE_SHA256:
        raise ValueError('The NASA model differs from the reviewed source; inspect it before updating the pinned SHA-256')
    output=ROOT/'assets/saturn-nasa-vtad.jpg'
    reproject(raw).save(output,quality=94,subsampling=0,optimize=True)
    print(json.dumps({'file':str(output),'size':[2048,1024],'sourceSha256':digest,'bytes':output.stat().st_size}))


if __name__=='__main__':
    main()
