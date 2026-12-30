/* global __dirname */
// Regenerate the lossless mobile terrain bundles after procedural map edits.
// Usage: node scripts/bake-level-geometry.cjs [--check]
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),crypto=require('node:crypto'),ts=require('typescript'),{Buffer}=require('node:buffer');
const {zipSync,strToU8,unzipSync}=require('three/examples/jsm/libs/fflate.module.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'assets','terrain');
function createLoader(){
 const modules=new Map();return function load(name){
  if(modules.has(name))return modules.get(name).exports;
  const file=path.join(root,'src','game',name+'.ts'),m=new Module(file,module);m.filename=file;m.paths=module.paths;modules.set(name,m);
  m.require=r=>r.startsWith('./')?load(r.slice(2)):Module.prototype.require.call(m,r);
  m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);return m.exports;
 };
}
const courses=['stunt','city','valley','moon'];
function hashScene(scene){
 const h=crypto.createHash('sha256');scene.group.updateMatrixWorld(true);
 scene.group.traverse(o=>{if(o.isMesh){h.update(o.name);for(const [n,a] of Object.entries(o.geometry.attributes)){h.update(n);h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));}
 if(o.geometry.index)h.update(Buffer.from(o.geometry.index.array.buffer,o.geometry.index.array.byteOffset,o.geometry.index.array.byteLength));
 if(o.isInstancedMesh){h.update(Buffer.from(o.instanceMatrix.array.buffer));if(o.instanceColor)h.update(Buffer.from(o.instanceColor.array.buffer));}
 h.update(JSON.stringify(o.matrixWorld.elements));}});
 return h.digest('hex');
}
function release(scene){const gs=new Set(),ms=new Set();scene.group.traverse(o=>{if(o.isMesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}else if(o.isSprite)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());scene.surfaceMaps?.dispose();scene.lighting?.dispose();}
function archive(course,parts,tiles,meadow,version){
 let offset=0;const buffers=[];
 function write(array){
  const align=(8-offset%8)%8;if(align){buffers.push(Buffer.alloc(align));offset+=align;}
  const at=offset,buf=Buffer.from(array.buffer,array.byteOffset,array.byteLength);buffers.push(buf);offset+=buf.length;return at;
 }
 function attribute(a){
  const type=a.array instanceof Float32Array?'f32':a.array instanceof Uint16Array?'u16':a.array instanceof Uint32Array?'u32':null;
  assert(type,'Unexpected terrain attribute type');return {type,offset:write(a.array),length:a.array.length,itemSize:a.itemSize,normalized:a.normalized};
 }
 function geometry(g){
  const attrs={};for(const [name,a] of Object.entries(g.attributes))attrs[name]=attribute(a);
  const out={attributes:attrs,groups:g.groups};if(g.index)out.index=attribute(g.index);
  if(g.boundingSphere)out.sphere=[...g.boundingSphere.center.toArray(),g.boundingSphere.radius];
  if(g.boundingBox)out.box=[...g.boundingBox.min.toArray(),...g.boundingBox.max.toArray()];
  return out;
 }
 const manifest={version,course,parts:{}};
 for(const [key,record] of Object.entries(parts)){const p={};for(const [n,geos] of Object.entries(record))p[n]=geos.map(geometry);manifest.parts[key]=p;}
 if(tiles)manifest.heights=tiles.map(t=>({x:t.x,z:t.z,size:t.heights.length,offset:write(Float64Array.from(t.heights.flat()))}));
 if(meadow)manifest.meadow={offset:write(meadow),length:meadow.length};
 const data=Buffer.concat(buffers),header=strToU8(JSON.stringify(manifest)),zip=zipSync({'manifest.json':header,'terrain.bin':new Uint8Array(data)},{level:6,mtime:new Date(2020,0,1)});
 return {zip,header,data,meshes:Object.values(manifest.parts).flatMap(p=>Object.values(p)).reduce((n,a)=>n+a.length,0)};
}
const check=process.argv.includes('--check'),load=createLoader(),core=load('prebaked-geometry'),recorded={};
core.captureGeometryBakes((course,key,parts)=>{(recorded[course]??={})[key]=parts;});
const tex=load('procedural-textures').createProceduralTextures(true),expected={};
if(!check)fs.mkdirSync(folder,{recursive:true});
for(const course of courses){
 const factory=load(course+'-scene')['create'+course[0].toUpperCase()+course.slice(1)+'Scene'];
 const start=performance.now(),scene=factory(tex,true,true);
 const geometryMs=performance.now()-start,hash=hashScene(scene);
 let tiles;
 if(course==='valley'||course==='moon')tiles=load(course+'-course')['get'+course[0].toUpperCase()+course.slice(1)+'Tiles']();
 const meadow=course==='stunt'?load('stunt-landscape').getStuntMeadowSamples():undefined;
 const a=archive(course,recorded[course],tiles,meadow,core.geometryBakeVersion),file=path.join(folder,course+'.zip');
 if(check){
  const saved=unzipSync(fs.readFileSync(file));
  assert.deepEqual(Buffer.from(saved['manifest.json']),Buffer.from(a.header),course+' manifest changed: regenerate');
  assert.deepEqual(Buffer.from(saved['terrain.bin']),a.data,course+' geometry changed: regenerate');
 }else fs.writeFileSync(file,a.zip);
 expected[course]={hash,tiles:tiles?JSON.stringify(tiles):undefined,meadow,geometryMs};
 console.log(course,a.meshes+' baked meshes',Math.round(a.data.length/1024)+' KiB raw -> '+Math.round(a.zip.length/1024)+' KiB zip','procedural '+Math.round(geometryMs)+' ms',hash.slice(0,12));
 release(scene);
 for(const record of Object.values(recorded[course]))for(const gs of Object.values(record))gs.forEach(g=>g.dispose());
 delete recorded[course];
}
tex.dispose();core.captureGeometryBakes(undefined);
const playback=createLoader(),baked=playback('prebaked-geometry'),textures=playback('procedural-textures').createProceduralTextures(true);
for(const course of courses){
 const factory=playback(course+'-scene')['create'+course[0].toUpperCase()+course.slice(1)+'Scene'];
 const compressed=fs.readFileSync(path.join(folder,course+'.zip')),start=performance.now();
 baked.installGeometryBake(course,compressed);const decode=performance.now()-start;
 if(expected[course].meadow)assert.deepEqual(playback('stunt-landscape').getStuntMeadowSamples(),expected[course].meadow,'Meadow heights changed');
 if(expected[course].tiles){const tiles=playback(course+'-course')['get'+course[0].toUpperCase()+course.slice(1)+'Tiles']();assert.equal(JSON.stringify(tiles),expected[course].tiles,'Float64 collision heights changed');}
 const time=performance.now(),scene=factory(textures,true,true),sceneMs=performance.now()-time;assert.equal(hashScene(scene),expected[course].hash,course+' output geometry differs');
 baked.clearPreparedCourse(course);release(scene);
 console.log('PASS',course,'archive decode',Math.round(decode)+' ms, scene build',Math.round(sceneMs)+' ms, exact geometry and collision data');
}
textures.dispose();
