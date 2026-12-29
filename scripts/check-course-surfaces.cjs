/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three');
const {Buffer}=require('node:buffer');
const cache=new Map();
function load(name){if(cache.has(name))return cache.get(name).exports;const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);return mod.exports;}
const {courseSurfaceKinds,sampleCourseSurface,courseSurfacePixels,createCourseSurfaceMaps}=load('course-surface-textures');
const {packSurfaceAtlas,surfaceAtlasLayout}=load('surface-atlas');
const signatures=new Set();
for(const kind of courseSurfaceKinds){
  for(const [u,v] of [[.13,.91],[-.18,.37],[.85,-.22],[0,0],[1,.5]]){
    const sample=sampleCourseSurface(kind,u,v),repeat=sampleCourseSurface(kind,u+1,v-1);
    for(const key of ['color','roughness','height'])assert(Math.abs(sample[key]-repeat[key])<1e-10,kind+' wraps seamlessly');
  }
  const pixels=courseSurfacePixels(kind);
  assert.deepEqual(pixels,courseSurfacePixels(kind),'Fixed seed is deterministic');
  for(const key of ['color','roughness','normal']){
    assert(pixels[key].length===128*128*4);
    const channel=pixels[key].filter((_,i)=>i%4===0);
    assert(Math.max(...channel)-Math.min(...channel)>6,kind+' has actual '+key+' variation');
  }
  signatures.add(Buffer.from(pixels.color).toString('base64'));
}
assert.equal(signatures.size,9,'Nine distinct materials');
const packed=packSurfaceAtlas(courseSurfaceKinds.map(courseSurfacePixels));
for(let level=0;level<=surfaceAtlasLayout.safeMip;level++){
 const mip=packed.mips[level],n=128>>level,g=16>>level,pitch=160>>level;
 const pixel=(x,y)=>mip.data.subarray((y*mip.width+x)*4,(y*mip.width+x)*4+4);
 for(let i=0;i<9;i++){
   const x=i%3*pitch+g,y=Math.floor(i/3)*pitch+g;
   for(let j=0;j<n;j++){
     assert.deepEqual(pixel(x-1,y+j),pixel(x+n-1,y+j));
     assert.deepEqual(pixel(x+n,y+j),pixel(x,y+j));
     assert.deepEqual(pixel(x+j,y-1),pixel(x+j,y+n-1));
     assert.deepEqual(pixel(x+j,y+n),pixel(x+j,y));
   }
 }
}
const atlas=createCourseSurfaceMaps(true);
const material=new THREE.MeshStandardMaterial(),g=new THREE.BoxGeometry(1,1,1);
const ordinary=new THREE.Mesh(g,material),instanced=new THREE.InstancedMesh(g,material,2);
atlas.apply(ordinary,'weatheredSteel');atlas.apply(instanced,'weatheredSteel');atlas.apply(instanced,'weatheredSteel');
const shader={uniforms:{},vertexShader:'#include <uv_vertex>',fragmentShader:'#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>'};
material.onBeforeCompile(shader);
assert.equal(shader.vertexShader.match(/uniform float courseTextureMetres/g).length,1,'Instanced UV hook installed exactly once');
assert.equal(shader.fragmentShader.match(/textureGrad\(/g).length,1,'Single PBR surface sample');
assert.equal(material.map,material.normalMap);assert.equal(material.map,material.roughnessMap);
assert(shader.uniforms.courseTextureMetres.value>0&&shader.uniforms.surfaceAtlasOffset.value);
let disposed=0;atlas.atlas.texture.addEventListener('dispose',()=>disposed++);atlas.dispose();assert.equal(disposed,1);
const fallback=createCourseSurfaceMaps(false);const m=new THREE.MeshStandardMaterial(),fallbackMesh=new THREE.Mesh(g,m);
fallback.apply(fallbackMesh,'regolith');
assert(m.map!==m.roughnessMap&&m.roughnessMap!==m.normalMap);
assert.equal(m.map.colorSpace,THREE.SRGBColorSpace);assert.equal(m.normalMap.colorSpace,THREE.NoColorSpace);
assert.equal(m.map.wrapS,THREE.RepeatWrapping);assert(m.map.generateMipmaps);
let free=0;for(const t of [m.map,m.roughnessMap,m.normalMap])t.addEventListener('dispose',()=>free++);
fallback.dispose();assert.equal(free,3);g.dispose();material.dispose();instanced.dispose();m.dispose();
console.log('PASS nine distinct deterministic PBR surfaces, seamless mip gutters, shared atlas/instance UV shader, non-atlas fallback and disposal.');
