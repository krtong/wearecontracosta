import shapefile, numpy as np, glob, sys, pyarrow.parquet as pq, shapely
from pyproj import Transformer
from PIL import Image, ImageDraw, ImageFilter
X0,X1,Y0,Y1=549000,629000,4175000,4218000
R=float(sys.argv[1]); W=int((X1-X0)/R); H=int((Y1-Y0)/R)
tr=Transformer.from_crs(4269,26910,always_xy=True); tw=Transformer.from_crs(4326,26910,always_xy=True)
CL={'S1100':36,'S1630':18,'S1200':22,'S1400':12,'S1640':9,'S1730':9,'S1740':9,'S1780':12}
im=Image.new('L',(W,H),0); d=ImageDraw.Draw(im); cen=[]
px=lambda e,n:list(zip(((np.array(e)-X0)/R).tolist(),((Y1-np.array(n))/R).tolist()))
for z in sorted(glob.glob('tl_2024_*_roads.zip')):
  r=shapefile.Reader(z); fi=[f[0] for f in r.fields[1:]].index('MTFCC')
  for sr in r.iterShapeRecords():
    m=sr.record[fi]
    if m not in CL: continue
    pts=np.array(sr.shape.points)
    if not len(pts) or pts[:,0].max()<-122.47 or pts[:,0].min()>-121.50 or pts[:,1].max()<37.69 or pts[:,1].min()>38.13: continue
    for a,b in zip(list(sr.shape.parts),list(sr.shape.parts[1:])+[len(pts)]):
      e,n=tr.transform(pts[a:b,0],pts[a:b,1]); p=px(e,n)
      d.line(p,fill=255,width=max(1,round(CL[m]/R)),joint='curve'); cen.append(p)
print('roads',len(cen),flush=True)
t=pq.read_table('buildings.parquet'); g=shapely.from_wkb(t.column('geometry').to_numpy(zero_copy_only=False)); nb=0
for geom in g:
  for poly in (geom.geoms if geom.geom_type=='MultiPolygon' else [geom]):
    if poly.geom_type!='Polygon': continue
    c=np.asarray(poly.exterior.coords); e,n=tw.transform(c[:,0],c[:,1]); d.polygon(px(e,n),fill=0); nb+=1
print('buildings',nb,flush=True)
for p in cen: d.line(p,fill=255,width=1)
im=im.filter(ImageFilter.GaussianBlur(.6))
im.save(f'mask_{int(R)}m.png',optimize=True); im.save(f'mask_{int(R)}m.webp',lossless=True)
print(W,H,np.asarray(im).mean())
