import pyarrow.parquet as pq, pyarrow.fs as pafs, re, urllib.request, json, sys
from concurrent.futures import ThreadPoolExecutor
fs=pafs.S3FileSystem(anonymous=True, region='us-west-2')
s=urllib.request.urlopen("https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/?list-type=2&prefix=release/2026-11-18.0/theme=buildings/type=building/").read().decode()
keys=re.findall(r'<Key>([^<]*parquet)</Key>',s)
W,E,S,N=-122.47,-121.50,37.69,38.13
def scan(k):
    try:
        f=pq.ParquetFile('overturemaps-us-west-2/'+k, filesystem=fs); md=f.metadata; names=[md.schema.column(i).path for i in range(md.num_columns)]
        ix={n:names.index(n) for n in ['bbox.xmin','bbox.xmax','bbox.ymin','bbox.ymax']}
        hits=[]
        for r in range(md.num_row_groups):
            g=md.row_group(r); st={n:g.column(i).statistics for n,i in ix.items()}
            if st['bbox.xmin'].min>E or st['bbox.xmax'].max<W or st['bbox.ymin'].min>N or st['bbox.ymax'].max<S: continue
            hits.append(r)
        return k,hits
    except Exception as e: return k,str(e)
out={}
with ThreadPoolExecutor(16) as ex:
    for k,h in ex.map(scan,keys):
        if h: out[k]=h
        if isinstance(h,str): print('ERR',k,h[:200],flush=True)
json.dump(out,open('ov_hits.json','w')); print(len(out), sum(len(v) for v in out.values() if isinstance(v,list)))
