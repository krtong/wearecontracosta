import pyarrow.parquet as pq, pyarrow.fs as pafs, pyarrow.compute as pc, pyarrow as pa, json
fs=pafs.S3FileSystem(anonymous=True, region='us-west-2')
W,E,S,N=-122.47,-121.50,37.69,38.13
hits=json.load(open('ov_hits.json')); parts=[]
for k,rgs in hits.items():
    f=pq.ParquetFile('overturemaps-us-west-2/'+k, filesystem=fs)
    for r in rgs:
        t=f.read_row_group(r, columns=['bbox','geometry'])
        b=t.column('bbox').combine_chunks()
        m=pc.and_(pc.and_(pc.less_equal(b.field('xmin'),E),pc.greater_equal(b.field('xmax'),W)),pc.and_(pc.less_equal(b.field('ymin'),N),pc.greater_equal(b.field('ymax'),S)))
        t=t.filter(m); parts.append(t.select(['geometry'])); print(k[-30:],r,t.num_rows,flush=True)
pq.write_table(pa.concat_tables(parts),'buildings.parquet'); print('done')
