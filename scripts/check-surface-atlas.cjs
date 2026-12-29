/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three');
const cache=new Map();
function load(name){
  if(cache.has(name))return cache.get(name).exports;
  const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);
  mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);
  mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
  return mod.exports;
}
const {packSurfaceAtlas,surfaceAtlasLayout,createSurfaceAtlas,bindSurfaceAtlas}=load('surface-atlas');
const {createProceduralTextures,textureKinds,applySurfaceMaps,texturePixels,roughnessPixels,normalPixels}=load('procedural-textures');
const {markBakedReceiver,createBakedLighting,applyBakedLighting}=load('baked-lighting');
const tile=128;
const sources=textureKinds.map(kind=>({color:texturePixels(kind),roughness:roughnessPixels(kind),normal:normalPixels(kind)}));
const packed=packSurfaceAtlas(sources);
assert.equal(packed.mips.length,10);
for(let l=0;l<=surfaceAtlasLayout.safeMip;l++){
 const image=packed.mips[l],n=128>>l,pad=16>>l,pitch=160>>l;
 function read(x,y){const i=(y*image.width+x)*4;return Array.from(image.data.slice(i,i+4));}
 for(let i=0;i<9;i++){
   const x=i%3*pitch+pad,y=Math.floor(i/3)*pitch+pad;
   for(let j=0;j<n;j++){
     assert.deepEqual(read(x-1,y+j),read(x+n-1,y+j));
     assert.deepEqual(read(x+n,y+j),read(x,y+j));
     assert.deepEqual(read(x+j,y-1),read(x+j,y+n-1));
     assert.deepEqual(read(x+j,y+n),read(x+j,y));
   }
   assert.deepEqual(read(x-1,y-1),read(x+n-1,y+n-1));
   if(l===0){
     for(const [tx,ty] of [[0,0],[127,127],[56,91]]){
       const j=(ty*tile+tx)*4,src=sources[i],value=read(x+tx,y+ty);
       const linear=src.color[j]/255<=.04045?src.color[j]/255/12.92:((src.color[j]/255+.055)/1.055)**2.4;
       assert(Math.abs(value[0]/255-linear)<=.5/255+.00001);
       assert.equal(value[1],src.roughness[j+1]);assert.equal(value[2],src.normal[j]);assert.equal(value[3],src.normal[j+1]);
       const nx=value[2]/255*2-1,ny=value[3]/255*2-1,nz=Math.sqrt(Math.max(0,1-nx*nx-ny*ny));
       assert(Math.abs(nz-(src.normal[j+2]/255*2-1))<.021,'Reconstructed normal matches authored Z');
     }
   }
 }
}
const atlas=createSurfaceAtlas(packed);
const a=new THREE.MeshStandardMaterial(),b=new THREE.MeshStandardMaterial();
bindSurfaceAtlas(a,atlas,0);bindSurfaceAtlas(b,atlas,1);
assert.equal(a.map,b.map);assert.equal(a.map,a.roughnessMap);assert.equal(a.map,a.normalMap);
assert.equal(a.customProgramCacheKey(),b.customProgramCacheKey(),'Different surface tiles share shader program');
const shader=()=>({uniforms:{},fragmentShader:'#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <aomap_fragment>'});
let one=shader(),two=shader();a.onBeforeCompile(one);b.onBeforeCompile(two);
assert(!one.uniforms.surfaceAtlasOffset.value.equals(two.uniforms.surfaceAtlasOffset.value));
assert(one.fragmentShader.includes('textureGrad(map,surfaceAtlasOffset+fract(vMapUv)'));
assert(one.fragmentShader.includes('normal=normalize(tbn*mapN)'));
assert.equal(one.fragmentShader.match(/textureGrad\(/g).length,1);
bindSurfaceAtlas(a,atlas,2);assert(one.uniforms.surfaceAtlasOffset.value.equals(atlas.slots[2].offset),'Material reassignment updates existing uniform');
const g=new THREE.Group(),mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),a);g.add(mesh);markBakedReceiver(mesh);
const baked=createBakedLighting([],'serra');
applyBakedLighting(g,baked);one=shader();a.onBeforeCompile(one);
assert(one.fragmentShader.includes('textureGrad(')&&one.fragmentShader.includes('bakedSunVisibility'));
assert(one.uniforms.surfaceAtlasOffset,'Baked lighting preserves atlas uniforms');
baked.dispose();a.dispose();b.dispose();mesh.geometry.dispose();atlas.dispose();
const textures=createProceduralTextures(true),materials=textureKinds.map(kind=>{
 const m=new THREE.MeshStandardMaterial();applySurfaceMaps(m,textures,kind);return m;
});
assert.equal(new Set(materials.flatMap(m=>[m.map,m.roughnessMap,m.normalMap])).size,1);
let disposed=0;materials[0].map.addEventListener('dispose',()=>disposed++);
textures.dispose();assert.equal(disposed,1);materials.forEach(m=>m.dispose());
const fallback=createProceduralTextures(),m=new THREE.MeshStandardMaterial();applySurfaceMaps(m,fallback,'grass');assert.equal(m.map,fallback.get('grass'));assert.notEqual(m.normalMap,m.map);fallback.dispose();m.dispose();
const separate=27*Array.from({length:8},(_,l)=>(128>>l)**2*4).reduce((a,b)=>a+b,0);
const bytes=packed.mips.reduce((a,m)=>a+m.data.byteLength,0);
console.log({originalSurfaceBytes:separate,atlasBytes:bytes,saving:1-bytes/separate});
assert(bytes<separate*.6);
console.log('PASS nine packed PBR materials, independent periodic mip gutters, original UV derivatives, compatible baked lighting, shared disposal, legacy fallback.');
