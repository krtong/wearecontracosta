// Draw the rock wall's far picture from the site's own walls.js, in strips, at 16384 x 1024.
const { chromium } = require('playwright'); const fs=require('fs'),http=require('http'),path=require('path');
const root=path.resolve(__dirname,'../..'), out=process.argv[2]||'/tmp';
const T={'.js':'text/javascript','.html':'text/html','.json':'application/json','.png':'image/png'};
const s=http.createServer((q,r)=>{const p=path.join(root,decodeURI(q.url.split('?')[0]));if(q.url=='/b'){r.setHeader('content-type','text/html');return r.end('<canvas id=c></canvas>');}
 fs.readFile(p,(e,d)=>{if(e){r.statusCode=404;return r.end();}r.setHeader('content-type',T[path.extname(p)]||'application/octet-stream');r.end(d);});}).listen(8123);
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const pg=await b.newPage();pg.on('console',m=>console.log(m.text()));pg.on('pageerror',e=>console.log('ERR',e.message));
await pg.goto('http://localhost:8123/b');
await pg.evaluate(async()=>{const THREE=await import('/three.module.js'),{makeWall}=await import('/walls.js');
 const j=u=>fetch(u).then(r=>r.json()),bm=async u=>createImageBitmap(await(await fetch(u)).blob(),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
 const [meta,rz,zoneIm,stratIm,beds]=await Promise.all([j('/lite/meta.json'),j('/lite/ringz.json'),bm('/zone.png'),bm('/strat.png'),j('/beds.json')]);
 const {zmax,zmin}=meta,W=meta.x1-meta.x0,H=meta.y1-meta.y0,ring=meta.ring,n=ring.length,R=zoneIm.height,vOf=z=>1-(((zmax-z)/(zmax-zmin))*(R-1)+.5)/R;
 const P=[],U=[],S=[],G=[],B=[],I=[];let sd=0;
 for(let k=0;k<=n;k++){const[e,nn]=ring[k%n],h=rz.h[k%n],x=e-W/2,z=H-nn-H/2,u=(k+.5)/n;if(k){const[a,c]=ring[k-1];sd+=Math.hypot(e-a,nn-c);}
  P.push(x,h,z,x,zmin,z);U.push(u,vOf(h),u,vOf(zmin));S.push(sd,sd);G.push(h,h);const y=rz.s[k%n]-rz.h[k%n]>.3?1:0;B.push(y,y);if(k<n){const a=k*2;I.push(a,a+1,a+2,a+2,a+1,a+3);}}
 const g=new THREE.BufferGeometry(),f=(m,a,c)=>g.setAttribute(m,new THREE.Float32BufferAttribute(a,c));f('position',P,3);f('uv',U,2);f('sd',S,1);f('gtop',G,1);f('bay',B,1);g.setIndex(I);g.computeVertexNormals();
 const c=document.getElementById('c'),r=new THREE.WebGLRenderer({canvas:c,preserveDrawingBuffer:true});r.setSize(1024,1024,false);
 const px=im=>{const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);return x.getImageData(0,0,im.width,im.height).data;};
 const w=makeWall(THREE,{zoneIm,stratIm,beds,zmax,maxTex:r.capabilities.maxTextureSize,pixels:px,curveKS:'0.0'});
 // strips: scale u by 16 and shift; the pattern itself still uses the true u
 w.bakeM.uniforms.uK={value:0};w.bakeM.vertexShader=w.bakeM.vertexShader.replace('uniform float uOff;','uniform float uOff; uniform float uK;').replace(/gl_Position = .*?;/,'gl_Position = vec4((uv.x + uOff) * 32.0 - 1.0 - 2.0 * uK, uv.y * 2.0 - 1.0, 0.0, 1.0);');
 const sc=new THREE.Scene(),m=new THREE.Mesh(g,w.bakeM);m.frustumCulled=false;sc.add(m);r.autoClear=false;r.setClearColor(0x57514a,1);r.outputColorSpace=THREE.LinearSRGBColorSpace;
 window.strip=k=>{w.bakeM.uniforms.uK.value=k;r.clear();for(const o of [0,-1])
{w.bakeM.uniforms.uOff.value=o;r.render(sc,new THREE.OrthographicCamera());}return c.toDataURL('image/png');};});
for(let k=0;k<16;k++){const d=await pg.evaluate(k=>window.strip(k),k);fs.writeFileSync(out+'/s'+k+'.png',Buffer.from(d.split(',')[1],'base64'));}
await b.close();s.close();})();
