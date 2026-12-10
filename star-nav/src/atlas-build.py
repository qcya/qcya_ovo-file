#!/usr/bin/env python3
"""Build deterministic atlas catalogues and pre-rendered maps.
Use the Python runtime with numpy and Pillow. No images are generated per frame.
Downloaded input archives are optional at --source; checked-in atlas-catalog.js
is sufficient for re-generating art. Inputs: HYG 4.1 (CC BY-SA 4.0), NASA HEASARC.
"""
from pathlib import Path
import argparse, json, re, math, hashlib, csv, colorsys
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
ROOT=Path(__file__).resolve().parent
OUT=ROOT/'assets'/'atlas'; OUT.mkdir(parents=True,exist_ok=True)
PC=3.261563777; SOLAR_R=696340

def jsdata(p):
    # Catalogue modules can append reviewed extension records after the static
    # literal. Decode that first literal without treating later JS as JSON.
    return json.JSONDecoder().raw_decode(p.read_text().split('=',1)[1].lstrip())[0]
def seed(s):return int(hashlib.sha256(s.encode()).hexdigest()[:8],16)
def smooth(x):x=np.clip(x,0,1);return x*x*(3-2*x)
def noise(x,y,z,k,octaves=5):
    rng=np.random.default_rng(k);out=np.zeros_like(x,dtype=float);weight=0
    for i in range(octaves):
        f=2.2*2**i;phase=rng.random(4)*math.tau;d=rng.normal(size=(3,3));d/=np.linalg.norm(d,axis=1)[:,None]
        n=np.sin((x*d[0,0]+y*d[0,1]+z*d[0,2])*f+phase[0])*np.cos((x*d[1,0]+y*d[1,1]+z*d[1,2])*f*.8+phase[1])
        n+=.5*np.sin((x*d[2,0]+y*d[2,1]+z*d[2,2])*f*1.7+phase[2]);a=.55**i;out+=n*a;weight+=1.5*a
    return out/weight*.5+.5


def make_catalog(source):
    old=jsdata(ROOT/'catalog-data.js')
    aliases={'Sirius':'天狼星','Canopus':'老人星','Arcturus':'大角星','Vega':'织女星','Capella':'五车二','Rigel':'参宿七','Procyon':'南河三','Betelgeuse':'参宿四','Altair':'牛郎星','Aldebaran':'毕宿五','Antares':'心宿二','Spica':'角宿一','Pollux':'北河三','Fomalhaut':'北落师门','Deneb':'天津四','Regulus':'轩辕十四','Castor':'北河二','Bellatrix':'参宿五','Alnilam':'参宿二','Alnitak':'参宿一','Mintaka':'参宿三','Barnard\'s Star':'巴纳德星','Rigil Kentaurus':'南门二 A','Toliman':'南门二 B','Epsilon Eridani':'天苑四','Ran':'天苑四','Tau Ceti':'天仓五','Proxima Centauri':'比邻星','Wolf 359':'沃尔夫 359','Lalande 21185':'拉兰德 21185','Lacaille 9352':'拉卡耶 9352','Ross 128':'Ross 128','Luyten\'s Star':'鲁坦星','Sirius B':'天狼星 B','Van Maanen\'s Star':'范马南星','Groombridge 34':'格鲁姆布里奇 34'}
    stars=[]
    for r in csv.DictReader((source/'hyg-v41.csv').open()):
        d=float(r['dist']);mag=float(r['mag']);proper=r['proper']
        if not(0<d<5000 and (d<20 or proper or mag<4)):continue
        xyz=[round(float(r[k])*PC,7)for k in ['x','y','z']]
        if any(sum((xyz[i]-s['xyz'][i])**2 for i in range(3))<.13**2 for s in old['systems']):continue
        spec=r['spect'] or 'G';cls=spec[0] if spec[0] in 'OBAFGKMD' else 'G'
        if proper=='Capella':cls='G'
        temp={'O':35000,'B':18000,'A':8500,'F':6700,'G':5500,'K':4300,'M':3200,'D':12000}[cls]
        lum=max(.00001,float(r['lum'] or '.5'));rad=.012 if cls=='D' else min(1700,max(.08,math.sqrt(lum)*(5772/temp)**2))
        designation=proper or r['bf'].strip() or r['gl'].strip() or ('HIP '+r['hip'] if r['hip'] else 'HD '+r['hd'] if r['hd'] else 'HYG '+r['id'])
        name=aliases.get(designation,designation)
        stars.append({'id':'hyg-'+r['id'],'name':name,'alias':designation if name!=designation else '', 'xyz':xyz,'ly':round(d*PC,3),'spect':spec,'class':cls,'radius':round(rad*SOLAR_R),'mag':mag,'named':bool(proper),'catalog':'HYG 4.1','radiusEstimated':True})
    stars.sort(key=lambda s:(not s['named'],s['mag'],s['ly']))
    galnames={'MESSIER031':('andromeda','仙女座星系 · M31','仙女座星系'),'MESSIER033':('triangulum','三角座星系 · M33','三角座星系'),'MESSIER032':('m32','M32 椭圆星系','M32'),'LMC':('lmc','大麦哲伦星系','大麦哲伦星系'),'SMC':('smc','小麦哲伦星系','小麦哲伦星系'),'Sag dSph':('sagittarius-dwarf','人马座矮椭球星系','人马座矮星系'),'Sculptor':('sculptor','玉夫座矮星系','玉夫座矮星系'),'Fornax':('fornax','天炉座矮星系','天炉座矮星系'),'Carina':('carina','船底座矮星系','船底座矮星系'),'Draco':('draco','天龙座矮星系','天龙座矮星系'),'UMin':('ursa-minor','小熊座矮星系','小熊座矮星系'),'LeoI':('leo-i','狮子座 I 矮星系','狮子座 I'),'LeoII':('leo-ii','狮子座 II 矮星系','狮子座 II'),'LeoA':('leo-a','狮子座 A 矮星系','狮子座 A'),'WLM':('wlm','沃尔夫–隆德马克–梅洛特星系','WLM'),'NGC6822':('ngc6822','巴纳德星系 · NGC 6822','巴纳德星系'),'IC1613':('ic1613','IC 1613 不规则星系','IC 1613'),'IC0010':('ic10','IC 10 星暴星系','IC 10'),'NGC0205':('ngc205','M110 椭圆星系','M110'),'Tucana':('tucana','杜鹃座矮星系','杜鹃座矮星系'),'Phoenix':('phoenix','凤凰座矮星系','凤凰座矮星系'),'Cetus':('cetus','鲸鱼座矮星系','鲸鱼座矮星系'),'NGC3109':('ngc3109','NGC 3109 星系','NGC 3109'),'NGC0300':('ngc300','NGC 300 螺旋星系','NGC 300'),'NGC0055':('ngc55','NGC 55 不规则星系','NGC 55'),'Antlia':('antlia','唧筒座矮星系','唧筒座矮星系'),'SexA':('sextans-a','六分仪座 A','六分仪座 A'),'SexB':('sextans-b','六分仪座 B','六分仪座 B'),'NGC0185':('ngc185','NGC 185 椭圆星系','NGC 185'),'NGC0147':('ngc147','NGC 147 椭圆星系','NGC 147')}
    galaxies=[]
    for r in json.loads((source/'galaxies-parsed.json').read_text()):
        if r['name'] in ['Milky Way','Segue 3','Bol520','Willman1'] or not 0<r['distance']<3:continue
        nam=r['name'];id,name,short=galnames.get(nam,(re.sub('[^a-z0-9]+','-',nam.lower()),nam+' 星系',nam))
        typ='elliptical' if r['type']<0 else 'spiral' if r['type']<8 else 'irregular';diam=r['diameter'] if math.isfinite(r['diameter']) and r['diameter']>0 else 1.0
        galaxies.append({'id':id,'name':name,'short':short,'ra':r['ra'],'dec':r['dec'],'ly':round(r['distance']*1e6*PC),'radius':round(diam*1000*PC/2),'kind':typ,'flatten':round(max(.3,min(1,r['ratio'] if math.isfinite(r['ratio']) else .8)),2),'angle':round((seed(id)%1000)/1000*math.pi,3),'featured':nam in galnames,'catalogName':nam})
    galaxies.sort(key=lambda g:(not g['featured'],-g['radius']))
    data={'version':'atlas-1','epoch':'J2000 (catalog snapshots; illustrative future map)','stars':stars,'galaxies':galaxies,'sources':[{'name':'HYG 4.1 / David Nash · Hipparcos, Yale, Gliese','url':'https://github.com/astronexus/HYG-Database/blob/main/hyg/README.md','license':'CC BY-SA 4.0','transform':'Nearby (<20 pc), proper-named or bright (V<4), finite catalog distances <5 kpc; positions converted pc→ly; stellar radii approximated for display.'},{'name':'NASA HEASARC · Updated Nearby Galaxy Catalog','url':'https://heasarc.gsfc.nasa.gov/W3Browse/all/neargalcat.html','reference':'Karachentsev, Makarov & Kaisina 2013, AJ 145, 101','transform':'Distance <3 Mpc; RA/Dec and catalog distance converted to projected map position; radii use catalog Holmberg diameters.'}]}
    (ROOT/'atlas-catalog.js').write_text('// Derived HYG subset: CC BY-SA 4.0; see assets/atlas/ATTRIBUTION.md.\nexport const ATLAS_DATA = '+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n')
    return data


def sphere_asset(b):
    kind=b.get('style','rock');name=b['id'];N=2048 if kind=='saturn' else 512;R=424 if kind=='saturn' else 192;yy,xx=np.mgrid[:N,:N];x=(xx-N/2)/R;y=-(yy-N/2)/R;rr=x*x+y*y;inside=rr<=1;z=np.sqrt(np.maximum(0,1-rr));k=seed(name)
    rubble=name in ['bennu','ryugu']
    if rubble:
        kind='rubble';theta=np.arctan2(y,x);profile=.82+.18*np.exp(-np.abs(y)/.17)
        rough=1+.014*np.sin(theta*19+k%31)+.009*np.sin(theta*31+.2)
        rr=((x/profile)**2+(y/.93)**2)/(rough*rough);inside=rr<=1;z=np.sqrt(np.maximum(0,1-rr))
    if kind!='saturn':n=noise(x,y,z,k);detail=noise(x*8,y*8,z*8,k+13,4);terrain=noise(x*2,y*2,z*2,k+17,4)
    rgb=np.zeros((N,N,3));alpha=np.zeros((N,N))
    if name=='earth':
        tex=np.asarray(Image.open(ROOT/'assets/earth.jpg').convert('RGB'));h,w=tex.shape[:2];lon=np.arctan2(x,z)+1.3;lat=np.arcsin(np.clip(y,-1,1));u=((lon/(math.tau)+.5)%1*w).astype(int)%w;v=np.clip((.5-lat/math.pi)*h,0,h-1).astype(int);rgb=tex[v,u].astype(float)
        clouds=smooth((noise(x*2.7,y*2.7,z*2.7,k+32,5)-.57)/.16)*.75;rgb=rgb*(1-clouds[...,None])+np.array([235,242,248])*clouds[...,None]
    elif name=='jupiter' and (ROOT/'assets/jupiter-cassini.jpg').exists():
        # NASA/JPL/SSI Cassini PIA07782: the real cylindrical map includes the
        # Great Red Spot, small storms and the asymmetric cloud belts.
        tex=np.asarray(Image.open(ROOT/'assets/jupiter-cassini.jpg').convert('RGB'));h,w=tex.shape[:2]
        u=(((np.arctan2(x,z)/math.tau+.42)%1)*w).astype(int)%w;v=np.clip((.5-np.arcsin(np.clip(y,-1,1))/math.pi)*h,0,h-1).astype(int);rgb=tex[v,u].astype(float)
    elif kind=='saturn':
        # NASA VTAD model texture, reprojected using the original mesh and UVs.
        # It is a display texture, not a claimed observational global mosaic.
        tex=np.asarray(Image.open(ROOT/'assets/saturn-nasa-vtad.jpg').convert('RGB'));h,w=tex.shape[:2]
        angle=-.18;inclination=math.radians(65);X=x*math.cos(angle)+y*math.sin(angle);Y=-x*math.sin(angle)+y*math.cos(angle)
        north=Y*math.sin(inclination)+z*math.cos(inclination);front=-Y*math.cos(inclination)+z*math.sin(inclination)
        u=(((np.arctan2(X,front)/math.tau+.42)%1)*w).astype(int)%w;v=np.clip((.5-np.arcsin(np.clip(north,-1,1))/math.pi)*h,0,h-1).astype(int);rgb=tex[v,u].astype(float)
    elif kind in ['jupiter','icegas','neptune','gas']:
        warp=noise(x*3,y*3,z*3,k+1)*.25;band=(np.sin(y*53+warp*20)+np.sin(y*121+warp*29)*.25)*.5+.5
        palettes={'jupiter':([119,77,57],[231,215,180]),'saturn':([155,137,88],[242,221,166]),'icegas':([82,157,173],[185,226,224]),'neptune':([23,52,130],[89,142,205]),'gas':([87,90,140],[202,192,209])};a,c=map(np.array,palettes[kind]);f=np.clip(band*.62+terrain*.38,0,1);rgb=a[None,None,:]*(1-f[...,None])+c[None,None,:]*f[...,None]
        if kind=='jupiter':
            storm=np.exp(-(((x+.36)/.26)**2+((y+.22)/.105)**2)*2.2);rgb=rgb*(1-storm[...,None]*.75)+np.array([170,91,54])*storm[...,None]*.75
        if kind=='neptune':
            streak=smooth((np.sin(y*118+warp*2)-.92)/.08)*np.exp(-((x+.2)/.65)**2);rgb+=streak[...,None]*45
    elif kind in ['earth','ocean']:
        sea=.56 if kind=='earth' else .73;land=smooth((n-sea)/.04);rgb=np.array([21,65,108])+(np.array([70,111,58])-np.array([21,65,108]))*land[...,None];dry=smooth((terrain-.58)/.15)*land;rgb=rgb*(1-dry[...,None]) + np.array([150,133,83])*dry[...,None]
        cloud=smooth((noise(x*3,y*3,z*3,k+4,5)-.61)/.16)*.8;rgb=rgb*(1-cloud[...,None])+np.array([227,236,244])*cloud[...,None]
    elif kind in ['venus','titan']:
        f=np.clip(n*.6+np.sin(y*15+detail*4)*.12+.2,0,1);a=np.array([125,90,35]);c=np.array([237,210,147]);rgb=a*(1-f[...,None])+c*f[...,None]
    elif kind=='lava':
        rock=np.array([49,34,30])+(detail[...,None]-.5)*35;crack=np.maximum(0,1-np.abs(n-.5)*35)**5;rgb=rock*(1-crack[...,None])+np.array([255,84,18])*crack[...,None]
    else:
        a,c=map(np.array,([103,54,36],[199,129,84]) if kind=='mars' else ([98,116,129],[204,218,220]) if kind=='ice' else ([74,78,83],[166,169,171]))
        f=np.clip(n*.7+detail*.3,0,1);rgb=a*(1-f[...,None])+c*f[...,None]
        if kind=='ice':
            fractures=np.maximum(0,1-np.abs(terrain-.48)*40)**3;rgb*=1-fractures[...,None]*.34
        rng=np.random.default_rng(k);craters=np.zeros((N,N));
        if kind not in ['mars','rubble'] or name in ['mercury','moon']:
            for _ in range(125):
                cx,cy=rng.uniform(-1,1,2);radius=rng.uniform(.012,.14)**1.2;dist=np.sqrt((x-cx)**2+(y-cy)**2)/radius;craters+=np.exp(-((dist-.86)/.12)**2)*13-np.exp(-dist*dist*2.5)*15+np.exp(-((dist-.65)/.16)**2)*(x-cx)/radius*15
            rgb+=craters[...,None]
        if kind=='mars':
            ice=smooth((np.abs(y)-.84)/.1);rgb=rgb*(1-ice[...,None])+np.array([220,221,211])*ice[...,None]
    if rubble:
        # Bennu/Ryugu are rubble piles, with a top-like equatorial ridge. Use a
        # deterministic population of faceted stones instead of lunar craters.
        base=np.clip(48+detail*52+terrain*18,0,255);tile=Image.fromarray(np.repeat(base[...,None],3,axis=2).astype('uint8'),'RGB');d=ImageDraw.Draw(tile);rng=np.random.default_rng(k)
        for _ in range(1500):
            px,py=rng.uniform(N/2-R,N/2+R,2);ix,iy=int(px),int(py)
            if not(0<=ix<N and 0<=iy<N and inside[iy,ix]):continue
            size=rng.uniform(1.1,8.5)**1.08;phase=rng.random()*math.tau
            pts=[(px+math.cos(phase+j*math.tau/6)*size*rng.uniform(.65,1.15),py+math.sin(phase+j*math.tau/6)*size*rng.uniform(.65,1.15))for j in range(6)]
            tone=int(rng.uniform(62,138));d.polygon(pts,fill=(tone,tone,int(tone*.97)))
            d.polygon([pts[0],pts[1],pts[2],(px,py)],fill=(min(180,tone+22),min(180,tone+22),min(175,tone+19)))
            d.line([pts[3],pts[4],pts[5]],fill=(max(26,tone-31),max(26,tone-31),max(25,tone-32)),width=1)
        rgb=np.asarray(tile,dtype=float)
    # Stable directional illumination, generous fill preserves visible geology.
    light=np.maximum(0,-.42*x+.44*y+.79*z);shade=.18+.82*light;shade*=.72+.28*z
    rgb*=shade[...,None];rgb=np.clip(rgb,0,255);alpha[inside]=255
    # Atmosphere uses the same apparent planetary radius; it never replaces land.
    if name=='earth' or kind in ['earth','ocean','venus','titan','icegas','neptune']:
        edge=np.sqrt(rr);halo=np.exp(-((edge-1.01)/.025)**2)*(1-smooth((edge-1.03)/.04));outer=(edge>1)&(edge<1.1);hcol=np.array([81,158,237])if kind not in ['venus','titan']else np.array([214,168,91]);rgb[outer]=hcol;alpha[outer]=halo[outer]*110
        limb=(1-z)**4*inside*.18;rgb=rgb*(1-limb[...,None])+hcol*limb[...,None]
    image=np.dstack([rgb,alpha]).clip(0,255).astype('uint8');im=Image.fromarray(image,'RGBA')
    if kind=='saturn':
        # A plane/sphere intersection preserves occlusion at every ring angle.
        # Radial structure matches surface-base.js, from NASA ring fact tables.
        angle=-.18;X=x*math.cos(angle)+y*math.sin(angle);Y=-x*math.sin(angle)+y*math.cos(angle);zr=-math.tan(math.radians(65))*Y;rad=np.sqrt(X*X+Y*Y+zr*zr)
        ra=np.zeros_like(rad);rc=np.zeros((N,N,3));
        for lo,hi,opacity,color in [(1.23,1.52,.30,[145,135,119]),(1.52,1.95,.86,[221,204,166]),(1.95,2.025,.025,[105,101,96]),(2.025,2.27,.64,[198,182,148]),(2.27,2.36,.035,[195,182,155]),(2.318,2.327,.4,[195,182,155])]:
            band=(rad>=lo)&(rad<hi);ra[band]=opacity;rc[band]=color
        bands=.055*np.sin(rad*95)+.025*np.sin(rad*620);ra*=1+bands*.55;rc*= (.95+bands)[...,None]
        ra[inside&(zr<z)]=0
        dot=-.42*x+.44*y+.79*zr;shadow=(dot<0)&(dot*dot>(rad*rad-1));rc[shadow]*=.42
        sa=alpha/255;combined=ra+sa*(1-ra);rgb=(rc*ra[...,None]+rgb*(sa*(1-ra))[...,None])/np.maximum(combined[...,None],1e-9)
        im=Image.fromarray(np.dstack([rgb,combined*255]).clip(0,255).astype('uint8'),'RGBA')
    if kind=='saturn':
        # 2048px geometry samples -> 1024px atlas. Filter premultiplied alpha,
        # preserving clean Cassini gaps without dark fringes or stair steps.
        im=im.convert('RGBa').resize((1024,1024),Image.Resampling.LANCZOS).convert('RGBA')
        im.save(OUT/(name+'.webp'),'WEBP',lossless=True,method=6)
    else:im.save(OUT/(name+'.webp'),'WEBP',quality=87,method=6)
    return {'file':name+'.webp','diskFraction':R/(N/2),'kind':'body'}


def star_asset(cls):
    N=512;R=169;yy,xx=np.mgrid[:N,:N];x=(xx-256)/R;y=-(yy-256)/R;rho=np.sqrt(x*x+y*y);z=np.sqrt(np.maximum(0,1-rho*rho));inside=rho<=1;k=seed('star-'+cls)
    palette={'O':(139,179,255),'B':(175,204,255),'A':(231,237,255),'F':(255,248,218),'G':(255,214,116),'K':(255,158,73),'M':(255,96,51),'D':(222,235,255),'blackhole':(255,173,87)}
    col=np.array(palette[cls],float);n=noise(x*10,y*10,z*10,k,5);gran=(.75+.34*n)*(.64+.36*z);rgb=col*gran[...,None];alpha=inside*255.
    if cls!='blackhole':
        edge=np.exp(-np.maximum(0,rho-1)*13);rays=.66+.34*np.sin(np.arctan2(y,x)*31+n*7)**2;outside=~inside;rgb[outside]=col;alpha[outside]=edge[outside]*rays[outside]*105
        if cls in ['G','K','M']:
            spots=np.zeros_like(x)
            for cx,cy,rad in [(-.34,.19,.018),(-.30,.16,.011),(-.28,.20,.008),(.39,-.24,.014),(.42,-.22,.008),(.58,.32,.01)]:
                d=((x-cx)**2+(y-cy)**2)/(rad*rad);spots+=np.exp(-d*2)*.64+np.exp(-d*.35)*.16
            rgb*=1-np.minimum(.8,spots*inside)[...,None]
    else:
        theta=np.arctan2(y,x);ring=np.exp(-((rho-.61)/.045)**2);warp=np.exp(-((np.sqrt(x*x+(y*4.2)**2)-.8)/.13)**2);a=np.maximum(ring*.8,warp*(.65+.35*np.cos(theta-.5)));rgb=col*(.7+.3*n)[...,None];alpha=a*255;insidehole=rho<.52;alpha[insidehole]=255;rgb[insidehole]=np.array([1,3,7]);
    Image.fromarray(np.dstack([rgb,alpha]).clip(0,255).astype('uint8'),'RGBA').save(OUT/('star-'+cls+'.webp'),'WEBP',quality=90,method=6)
    return {'file':'star-'+cls+'.webp','diskFraction':R/(N/2),'kind':'star'}


def galaxy_asset(name,kind='spiral',variant=0):
    N=1536 if name=='milkyway' else 768;yy,xx=np.mgrid[:N,:N];scale=N*.5;x=(xx-N/2)/scale;y=-(yy-N/2)/scale;r=np.hypot(x,y);theta=np.arctan2(y,x);rng=np.random.default_rng(seed(name));
    # North-pole view: radius increases counterclockwise. All arms and the local
    # Orion feature share the same logarithmic pitch and Cartesian convention.
    pitch=math.tan(math.radians(12.5));basePhase=theta-np.log(np.maximum(r,.025)/.42)/pitch
    cloud=noise(x*10,y*10,np.zeros_like(x),seed(name),5)
    fine=noise(x*35,y*35,np.zeros_like(x),seed(name)+51,4)
    broad=noise(x*3,y*3,np.zeros_like(x),seed(name)+81,4)
    # Perturb the density, never reverse the logarithmic centreline's winding.
    # The broad ridge plus clumpy substructure avoids bright, mechanical rings.
    phase=basePhase+.22*np.sin(theta*5+r*8)+.45*(cloud-.5)
    ridge=np.maximum(0,.5+.5*np.cos(phase*2))
    arm=ridge**7*.65+ridge**19*.35
    secondary=np.maximum(0,.5+.5*np.cos(phase*2+math.pi))**15*.32
    fade=smooth((r-.21)/.18)*(1-smooth((r-.81)/.21))
    clumps=np.clip((cloud-.22)/.57,0,1)**1.6*(.35+fine*1.15)
    modulation=.5+.5*np.sin(theta*3.5+r*29+broad*7)**2
    disk=np.exp(-r*3.5)*(.17+.09*broad)
    arms=(arm+secondary)*fade*clumps*modulation*np.exp(-r*.35)*1.5
    local=np.zeros_like(x)
    if name=='milkyway':
        # Orion sits between the .42 and .594 principal/secondary crossings.
        # Its 12.5-degree centreline and subtle cloud density match the main arms.
        localRadius=.52*np.exp(theta*pitch);angular=np.exp(-(theta/.31)**8)
        local=np.exp(-((r-localRadius)/.018)**2)*angular*.22*clumps
    bx=x*math.cos(.47)+y*math.sin(.47);by=-x*math.sin(.47)+y*math.cos(.47)
    bar=np.exp(-((bx/.25)**2+(by/.075)**2)*1.3);bulge=np.exp(-(r/.115)**2)
    dust=np.maximum(0,.5+.5*np.cos(phase*2+.39))**16*fade*(.2+cloud*.8)
    if kind=='elliptical':arms=0;local=0;bar=0;disk=np.exp(-r*4)*.8;bulge=np.exp(-(r/.2)**2)*.5;dust=0
    if kind=='irregular':arms=(.1+clumps)*np.exp(-r*3)*(1+.5*np.sin(x*11+y*7));bar=np.exp(-((bx/.45)**2+(by/.12)**2))*.2;bulge=0;disk*=.3;dust*=.2
    cool=(arms+local)*(1-dust*.8);warm=bar*.48+bulge*.8
    alpha=np.clip((disk+cool+warm)*(1-smooth((r-.9)/.12)),0,.98)
    heat=np.clip((warm+disk*.42)/(disk+cool+warm+1e-6),0,1)
    rgb=np.stack([122+heat*126+cloud*29,157+heat*78+cloud*24,198+heat*19+cloud*27],axis=-1)
    # Star-forming knots, wisps and unresolved stars share this same density.
    knots=smooth((fine-.60)/.15)*fade*np.minimum(1,(arms+local)*4)
    rgb=rgb*(1-knots[...,None]*.27)+np.array([220,226,244])*knots[...,None]*.27
    stars=rng.random((N,N));points=(stars>.988)*np.minimum(1,alpha*3)
    rgb=rgb*(1-points[...,None]*.65)+np.array([238,237,224])*points[...,None]*.65
    alpha=np.clip(alpha+points*.31+knots*.1,0,1)
    Image.fromarray(np.dstack([rgb,alpha*255]).clip(0,255).astype('uint8'),'RGBA').save(OUT/('galaxy-'+name+'.webp'),'WEBP',quality=90,method=6)
    return {'file':'galaxy-'+name+'.webp','kind':'galaxy','coordinateView':'north galactic pole, x toward Sun, y opposite Galactic l=90'}


def main():
    ap=argparse.ArgumentParser();ap.add_argument('--source',type=Path);ap.add_argument('--catalog-only',action='store_true');a=ap.parse_args()
    data=make_catalog(a.source) if a.source else jsdata(ROOT/'atlas-catalog.js');print('catalog',len(data['stars']),'stars',len(data['galaxies']),'external galaxies',flush=True)
    if a.catalog_only:return
    cat=jsdata(ROOT/'catalog-data.js');manifest={'version':'atlas-art-1.1.1','assets':{}}
    for b in cat['bodies']:manifest['assets']['body:'+b['id']]=sphere_asset(b)
    for cls in ['O','B','A','F','G','K','M','D','blackhole']:manifest['assets']['star:'+cls]=star_asset(cls)
    manifest['assets']['galaxy:milkyway']=galaxy_asset('milkyway')
    for kind in ['spiral','elliptical','irregular']:
        for i in range(2):manifest['assets']['galaxy:'+kind+str(i)]=galaxy_asset(kind+str(i),kind,i)
    (ROOT/'atlas-assets.js').write_text('export const ATLAS_ASSETS = '+json.dumps(manifest,separators=(',',':'))+';\n')
    print('assets',len(manifest['assets']),'bytes',sum(p.stat().st_size for p in OUT.glob('*.webp')),flush=True)
if __name__=='__main__':main()
