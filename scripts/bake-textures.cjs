/* global __dirname */
// Generate or verify exact, lossless snapshots of the original procedural pixels.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three'),{Buffer}=require('node:buffer');
const {zipSync,unzipSync,strToU8}=require('three/examples/jsm/libs/fflate.module.js');
const {compressAsset}=require('./asset-compression.cjs');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'assets','textures');
function loader(){const modules=new Map();return function load(name){if(modules.has(name))return modules.get(name).exports;const file=path.join(root,'src','game',name+'.ts'),m=new Module(file,module);m.filename=file;m.paths=module.paths;modules.set(name,m);m.require=r=>r.startsWith('./')?load(r.slice(2)):Module.prototype.require.call(m,r);m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);return m.exports;};}
const load=loader(),runtime=loader(),bake=runtime('prebaked-textures'),check=process.argv.includes('--check'),expected={};
if(!check)fs.mkdirSync(folder,{recursive:true});
const base=load('procedural-textures'),atlas=load('surface-atlas'),city=load('city-surface-textures'),course=load('course-surface-textures');
function bytes(array){return new Uint8Array(array.buffer,array.byteOffset,array.byteLength);}
function set(files,key,array){files[key]=new Uint8Array(bytes(array));}
function tiles(files,kinds,generate){
 const values=kinds.map(kind=>{const t=generate(kind);for(const [key,data] of Object.entries(t))set(files,kind+'-'+key,data);return t;});
 const packed=atlas.packSurfaceAtlas(values);packed.mips.forEach((m,i)=>set(files,'mip-'+i,m.data));
 files.slots=strToU8(JSON.stringify(packed.slots.map(slot=>({offset:slot.offset.toArray(),average:slot.average.toArray()}))));
}
function make(family,generate){
 const files={},t=performance.now();generate(files);const procedural=performance.now()-t;
 const entries=Object.fromEntries(Object.entries(files).map(([key,data])=>[key,data.length])),encodings={},packed={};
 for(const [key,data] of Object.entries(files)){
  const result=key==='slots'||key.endsWith('-bounds')?{bytes:data}:compressAsset(data,key==='hdr'?[8,2]:[4]);
  packed[key]=result.bytes;if(result.encoding)encodings[key]=result.encoding;
 }
 const options={level:6,mtime:new Date(2020,0,1)},manifest={version:bake.textureBakeVersion,family,entries};
 const raw={'manifest.json':strToU8(JSON.stringify(manifest)),...files};
 packed['manifest.json']=strToU8(JSON.stringify({...manifest,encodings}));
 const oldZip=zipSync(raw,options),candidate=zipSync(packed,options),chosen=candidate.length<oldZip.length?packed:raw;
 const zip=chosen===packed?candidate:oldZip,file=path.join(folder,family+'.zip');
 if(check){
  const stored=unzipSync(fs.readFileSync(file));
  assert.deepEqual(Object.keys(stored).sort(),Object.keys(chosen).sort());
  for(const [key,data] of Object.entries(chosen))assert.deepEqual(Buffer.from(stored[key]),Buffer.from(data),family+' '+key+' changed; npm run bake:textures');
 }else fs.writeFileSync(file,zip);
 const t0=performance.now();bake.installTextureBake(family,fs.readFileSync(file));const decoded=performance.now()-t0;
 expected[family]=files;
 for(const [key,data] of Object.entries(files))if(key!=='manifest.json')assert.deepEqual(Buffer.from(bake.bakedPixels(family,key,data.length)),Buffer.from(data),family+' '+key);
 console.log('PASS',family,Object.keys(entries).length+' entries',Math.round(Object.values(entries).reduce((a,b)=>a+b,0)/1024)+' KiB raw -> '+Math.round(oldZip.length/1024)+' KiB old ZIP -> '+Math.round(zip.length/1024)+' KiB new ZIP',Math.round(procedural)+' ms generated vs '+Math.round(decoded)+' ms loaded');
}
make('base',files=>{
 tiles(files,base.textureKinds,kind=>{const color=base.texturePixels(kind);return {color,roughness:base.roughnessPixels(kind,color),normal:base.normalPixels(kind,color)};});
 const water=base.waterMapPixels();for(const [key,data] of Object.entries(water))set(files,'water-'+key,data);
 set(files,'halo',base.haloPixels());set(files,'atmosphere',load('atmosphere-noise').atmospherePixels());set(files,'grading',load('color-grading').colorGradingPixels());
});
make('city',files=>{
 tiles(files,city.cityTextureKinds,city.citySurfacePixels);
 const lights=load('city-lighting').createCityLighting();set(files,'light',lights.lightmap.image.data);set(files,'ao',lights.occlusion.image.data);lights.dispose();
 set(files,'wet-mask',load('city-reflection').cityReflectionPixels());
});
make('course',files=>tiles(files,course.courseSurfaceKinds,course.courseSurfacePixels));
for(const profile of ['serra','stunt','city','valley','moon'])make('sky-'+profile,files=>{
 const hdr=load('hdr-sky').createHdrSkyTexture(profile);set(files,'hdr',hdr.image.data);hdr.dispose();
 if(profile==='moon'){const m=load('moon-sky');set(files,'stars',m.starPixels());set(files,'earth',m.earthPixels());}
});
function treeEntries(files,season){
 const g=load('tree-geometry'),impostors=load('tree-impostor');
 function add(key,geos){const a=impostors.bakeImpostor(key,geos);set(files,key+'-image',a.pixels);files[key+'-bounds']=strToU8(JSON.stringify({radius:a.radius,bottom:a.bottom,top:a.top}));geos.forEach(geo=>geo.dispose());}
 for(const species of g.treeSpecies)for(const compact of season==='autumn'?[false,true]:[false]){const geo=g.createTreeGeometry(species,false,season,compact);add(species+(season==='autumn'?'-autumn':'')+(compact?'-compact':''),[geo.wood,geo.leaves]);}
 if(season==='summer')add('horizon-pine',[load('stunt-mountains').createHorizonTreeGeometry()]);
}
make('trees-summer',files=>treeEntries(files,'summer'));
make('trees-autumn',files=>treeEntries(files,'autumn'));
// Verify actual texture factories rather than only unzipping.
function exact(texture,family,key){assert.deepEqual(Buffer.from(bytes(texture.image.data)),Buffer.from(expected[family][key]),family+' '+key+' runtime texture');}
function atlasExact(value,family){
 assert(value);for(const [i,mip] of value.texture.mipmaps.entries())assert.deepEqual(Buffer.from(mip.data),Buffer.from(expected[family]['mip-'+i]));
 assert.deepEqual(value.slots.map(slot=>({offset:slot.offset.toArray(),average:slot.average.toArray()})),JSON.parse(Buffer.from(expected[family].slots).toString()));
}
const actualBase=runtime('procedural-textures'),packed=actualBase.createProceduralTextures(true),unpacked=actualBase.createProceduralTextures(false);
atlasExact(packed.getSurfaceAtlas(),'base');
for(const kind of base.textureKinds){exact(unpacked.get(kind),'base',kind+'-color');exact(unpacked.getRoughness(kind),'base',kind+'-roughness');exact(unpacked.getNormal(kind),'base',kind+'-normal');}
const water=unpacked.getWaterMaps();exact(water.normal,'base','water-normal');exact(water.roughness,'base','water-roughness');exact(unpacked.getGlow(),'base','halo');
packed.dispose();unpacked.dispose();
const atmosphere=runtime('atmosphere-noise').createAtmosphereNoise();exact(atmosphere.map,'base','atmosphere');atmosphere.dispose();
const grading=runtime('color-grading').createColorGradingLut();exact(grading,'base','grading');grading.dispose();
for(const [family,module,create,kinds] of [['city','city-surface-textures','createCitySurfaceMaps',city.cityTextureKinds],['course','course-surface-textures','createCourseSurfaceMaps',course.courseSurfaceKinds]]){
 const maps=runtime(module)[create](true);atlasExact(maps.atlas,family);maps.dispose();
 const fallback=runtime(module)[create](false);
 for(const kind of kinds){const geo=new THREE.BoxGeometry(),mat=new THREE.MeshStandardMaterial(),mesh=new THREE.Mesh(geo,mat);fallback.apply(mesh,kind);exact(mat.map,family,kind+'-color');exact(mat.roughnessMap,family,kind+'-roughness');exact(mat.normalMap,family,kind+'-normal');geo.dispose();mat.dispose();}
 fallback.dispose();
}
const lights=runtime('city-lighting').createCityLighting();exact(lights.lightmap,'city','light');exact(lights.occlusion,'city','ao');lights.dispose();
assert.deepEqual(Buffer.from(runtime('city-reflection').cityReflectionPixels()),Buffer.from(expected.city['wet-mask']));
for(const profile of ['serra','stunt','city','valley','moon']){const hdr=runtime('hdr-sky').createHdrSkyTexture(profile);exact(hdr,'sky-'+profile,'hdr');hdr.dispose();}
const moon=runtime('moon-sky').createMoonSkyMaps();exact(moon.starMap,'sky-moon','stars');exact(moon.earthMap,'sky-moon','earth');moon.dispose();
for(const family of ['trees-summer','trees-autumn'])for(const key of Object.keys(expected[family]).filter(k=>k.endsWith('-image'))){const id=key.slice(0,-6),a=runtime('tree-impostor').bakeImpostor(id,[]);assert.deepEqual(Buffer.from(a.pixels),Buffer.from(expected[family][key]));const {radius,bottom,top}=JSON.parse(Buffer.from(expected[family][id+'-bounds']).toString());assert.deepEqual([a.radius,a.bottom,a.top],[radius,bottom,top]);}
assert.throws(()=>bake.installTextureBake('base',new Uint8Array([0,1,2])));
assert.throws(()=>bake.installTextureBake('base',fs.readFileSync(path.join(folder,'city.zip'))));
assert.equal(bake.bakedPixels('base','halo',2),undefined);
assert.deepEqual(bake.textureFamilies('stunt'),['base','sky-stunt','trees-summer']);assert.deepEqual(bake.textureFamilies('moon'),['base','sky-moon','course']);
console.log('PASS runtime atlases, mipmaps, 81 separate material maps, water, masks, HDR half floats, lunar sky and tree impostors match exactly; corrupt/wrong archive rejected');
