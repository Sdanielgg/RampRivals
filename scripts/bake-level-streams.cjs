/* global __dirname */
// Split pre-baked terrain into a complete, safe base and streamed detail packs.
// The original lossless archives remain the source of truth for the split.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{Buffer}=require('node:buffer'),ts=require('typescript'),Module=require('node:module');
const {zipSync,unzipSync,strFromU8,strToU8}=require('three/examples/jsm/libs/fflate.module.js');
const {compressAsset}=require('./asset-compression.cjs');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'assets','terrain'),registry=path.join(root,'src','game','stream-assets.native.ts');
const mods=new Map();function load(n){if(mods.has(n))return mods.get(n).exports;const f=path.join(root,'src','game',n+'.ts'),m=new Module(f,module);mods.set(n,m);m.filename=f;m.paths=module.paths;m.require=r=>r.startsWith('./')?load(r.slice(2)):Module.prototype.require.call(m,r);m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);return m.exports;}
const courses=['stunt','city','valley','moon'],check=process.argv.includes('--check'),list={};
function source(course){
 const zip=unzipSync(fs.readFileSync(path.join(folder,course+'.zip'))),m=JSON.parse(strFromU8(zip['manifest.json'])),bin=zip['terrain.bin'];
 const bytes=bin.slice().buffer;
 function array(a){return a.type==='f32'?new Float32Array(bytes,a.offset,a.length):a.type==='u16'?new Uint16Array(bytes,a.offset,a.length):new Uint32Array(bytes,a.offset,a.length);}
 return {m,array,bytes};
}
function writer(course,version){
 let offset=0;const buffers=[],manifest={version,course,parts:{}};
 function put(a,itemSize=1){const extra=(8-offset%8)%8;if(extra){buffers.push(Buffer.alloc(extra));offset+=extra;}const at=offset,b=Buffer.from(a.buffer,a.byteOffset,a.byteLength),packed=compressAsset(b,[a.BYTES_PER_ELEMENT*itemSize,a.BYTES_PER_ELEMENT]);buffers.push(packed.bytes);offset+=packed.bytes.length;return packed.encoding?{offset:at,encoding:packed.encoding}:{offset:at};}
 function attr(a,array){return {...a,type:array instanceof Int8Array?'i8':array instanceof Uint8Array?'u8':a.type,...put(array,a.itemSize),length:array.length};}
 function geo(key,group,geometry,arrays,stream){
  const attributes={};for(const [n,a] of Object.entries(geometry.attributes))attributes[n]=attr(a,arrays(n,a));
  const g={...geometry,attributes};if(geometry.index)g.index=attr(geometry.index,arrays('index',geometry.index));if(stream)g.stream=stream;else delete g.stream;
  ((manifest.parts[key]??={})[group]??=[]).push(g);
 }
 function finish(){const data=Buffer.concat(buffers),header=strToU8(JSON.stringify(manifest));return {header,data,zip:zipSync({'manifest.json':header,'terrain.bin':new Uint8Array(data)},{level:6,mtime:new Date(2020,0,1)})};}
 return {manifest,put,geo,finish};
}
function bounds(p){let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;for(let i=0;i<p.length;i+=3){minX=Math.min(minX,p[i]);maxX=Math.max(maxX,p[i]);minZ=Math.min(minZ,p[i+2]);maxZ=Math.max(maxZ,p[i+2]);}return {minX,minZ,maxX,maxZ,x:(minX+maxX)/2,z:(minZ+maxZ)/2};}
function distance(b,p){return Math.hypot(Math.max(0,b.minX-p.x,p.x-b.maxX),Math.max(0,b.minZ-p.z,p.z-b.maxZ));}
function save(name,out){const file=path.join(folder,name+'.zip');if(check){const saved=unzipSync(fs.readFileSync(file));assert.deepEqual(Buffer.from(saved['manifest.json']),Buffer.from(out.header),name+' manifest outdated');assert.deepEqual(Buffer.from(saved['terrain.bin']),out.data,name+' binary outdated');}else fs.writeFileSync(file,out.zip);return out.zip.length;}
for(const course of courses){
 const {m,array,bytes}=source(course),spawn=load(course+'-course')[course+'Spawn'];
 const version=load('prebaked-geometry').geometryStreamVersion,core=writer(course,version),chunks=new Map(),parts=m.parts;
 const chunkFor=(b)=>Math.floor((Math.atan2(b.z-spawn.z,b.x-spawn.x)+Math.PI)/(2*Math.PI)*8)%8;
 function packDetail(id,chunk,geo,arrays){let w=chunks.get(chunk);if(!w){w=writer(course,version);chunks.set(chunk,w);}w.geo(id,'mesh',geo,arrays);}
 if(m.heights)core.manifest.heights=m.heights.map(t=>({...t,...core.put(new Float64Array(bytes,t.offset,t.size*t.size))}));
 if(m.meadow)core.manifest.meadow={...m.meadow,...core.put(new Float64Array(bytes,m.meadow.offset,m.meadow.length))};
 let count=0;
 for(const [key,record] of Object.entries(parts))for(const [group,geos] of Object.entries(record))for(const [i,g] of geos.entries()){
  const b=bounds(array(g.attributes.position)),d=distance(b,spawn),id=key+'/'+group+'/'+i,chunk=chunkFor(b);
  // All positions/indices, including every road and physical heightfield,
  // remain in the base. Exact PBR vertex attributes are streamed in sectors;
  // the byte proxy has the identical topology and cannot open terrain holes.
  if((course==='valley'||course==='moon')&&key==='terrain'&&d>300){
   const attrs={},quantized={};for(const n of ['normal','color']){const a=g.attributes[n];if(!a)continue;const values=array(a);if(n==='color'&&values.some(v=>v<0||v>1))continue;
    const q=n==='normal'?new Int8Array(values.length):new Uint8Array(values.length);for(let j=0;j<q.length;j++)q[j]=Math.round(Math.max(n==='normal'?-1:0,Math.min(1,values[j]))*(n==='normal'?127:255));
    attrs[n]=a;quantized[n]=q;
   }
   if(Object.keys(attrs).length){const proxy={...g,attributes:{...g.attributes}};for(const n of Object.keys(attrs))proxy.attributes[n]={...attrs[n],normalized:true};
    core.geo(key,group,proxy,(n,a)=>quantized[n]??array(a),{id,chunk,kind:'attributes',x:b.x,z:b.z});
    packDetail(id,chunk,{attributes:attrs,groups:[]},(_,a)=>array(a));count++;continue;}
  }
  // Far-away mountain LODs are real geometry assets: use the next lower LOD
  // until the exact mesh arrives. Low-detail horizons are always present.
  if(course==='stunt'&&/^mountain-\d+-(high|medium)$/.test(key)&&d>(key.endsWith('-high')?290:570)){
   const fallback=parts[key.replace(/-(high|medium)$/,key.endsWith('-high')?'-medium':'-low')]?.mesh[0];
   if(fallback){core.geo(key,group,fallback,(_,a)=>array(a),{id,chunk,kind:'mountain',x:b.x,z:b.z});packDetail(id,chunk,g,(_,a)=>array(a));count++;continue;}
  }
  // Only decorative street paint outside the spawn view is deferred. Roads,
  // curbs, collision ramps and all driving markings remain in the initial ZIP.
  if(course==='city'&&key==='streets'&&group==='paint'&&!g.index){
   const p=array(g.attributes.position),keep=[];
   for(let j=0;j<p.length;j+=9){let near=false;for(let k=0;k<9;k+=3)if(Math.hypot(p[j+k]-spawn.x,p[j+k+2]-spawn.z)<560)near=true;if(near)keep.push(j/3);}
   if(keep.length>0&&keep.length*9<p.length){
    const attrs={};for(const [n,a] of Object.entries(g.attributes)){const src=array(a),out=new Float32Array(keep.length*3*a.itemSize);for(let j=0;j<keep.length;j++)out.set(src.subarray(keep[j]*a.itemSize,(keep[j]+3)*a.itemSize),j*3*a.itemSize);attrs[n]=out;}
    const proxy={...g,groups:[]};delete proxy.box;delete proxy.sphere;
    core.geo(key,group,proxy,(n)=>attrs[n],{id,chunk:0,kind:'city-paint',x:spawn.x,z:spawn.z});
    packDetail(id,0,g,(_,a)=>array(a));count++;continue;
   }
  }
  core.geo(key,group,g,(_,a)=>array(a));
 }
 const initial=save(course+'-core',core.finish());let total=initial;const detail=[];
 for(const [id,w] of chunks){const name=course+'-detail-'+id;total+=save(name,w.finish());detail.push(id);}
 list[course]={initial:course+'-core',detail:detail.sort((a,b)=>a-b)};
 const old=fs.statSync(path.join(folder,course+'.zip')).size;
 console.log(course,count+' streamed meshes; initial '+Math.round(initial/1024)+' KiB vs '+Math.round(old/1024)+' KiB ('+Math.round(100*(1-initial/old))+'% smaller), total '+Math.round(total/1024)+' KiB');
}
const code="// Generated by scripts/bake-level-streams.cjs; do not edit.\nimport type { BakedCourse } from './prebaked-geometry';\nexport const streamCoreAssets:Record<BakedCourse,number>={\n"+courses.map(c=>" "+c+":require('../../assets/terrain/"+list[c].initial+".zip'),").join('\n')+"\n};\nexport const streamDetailAssets:Record<BakedCourse,Record<number,number>>={\n"+courses.map(c=>" "+c+":{"+list[c].detail.map(d=>d+":require('../../assets/terrain/"+c+"-detail-"+d+".zip')").join(',')+"},").join('\n')+"\n};\n";
if(check)assert.equal(fs.readFileSync(registry,'utf8'),code,'Asset registry outdated');else fs.writeFileSync(registry,code);
