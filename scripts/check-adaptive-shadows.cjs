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
const {createAdaptiveShadowResolution,applyShadowResolution,shadowLevels}=load('adaptive-shadows');
assert.deepEqual(shadowLevels,[1024,512,256]);
const adaptive=createAdaptiveShadowResolution();
function feed(fps,seconds,scale=1){for(let i=0;i<Math.round(fps*seconds);i++)adaptive.sample(1/fps,scale);}
feed(60,4);assert.equal(adaptive.size,1024);
adaptive.sample(.14);feed(60,2);assert.equal(adaptive.size,1024,'A single slow frame does not lower quality');
feed(40,5,.9);assert.equal(adaptive.size,512,'Sustained pressure lowers one level');
feed(40,10,.7);assert.equal(adaptive.size,512,'256 reserved for severe pressure');
feed(28,5,.6);assert.equal(adaptive.size,256);
adaptive.pause();feed(60,1,.6);assert.equal(adaptive.size,256,'Pause does not reset quality');
adaptive.sample(3);assert.equal(adaptive.size,256,'Background gaps do not count as slow frames');
feed(60,12,.7);assert.equal(adaptive.size,256,'Restore world resolution before increasing shadow cost');
feed(60,6,1);assert.equal(adaptive.size,512);
feed(60,6,1);assert.equal(adaptive.size,1024,'Sustained stable performance restores original quality');
assert.equal(createAdaptiveShadowResolution(800).size,512);
assert.equal(createAdaptiveShadowResolution(100).size,64);
const sun=new THREE.DirectionalLight('#fff0cb',3.2);
sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-18;sun.shadow.camera.right=18;sun.shadow.camera.far=70;sun.shadow.normalBias=.08;sun.shadow.bias=-.0015;
let releases=0;sun.shadow.map=new THREE.WebGLRenderTarget(1024,1024);const original=sun.shadow.map;
original.addEventListener('dispose',()=>releases++);
const settings=[sun.shadow.camera.left,sun.shadow.camera.right,sun.shadow.camera.far,sun.shadow.bias,sun.shadow.normalBias,sun.shadow.radius];
assert(!applyShadowResolution(sun.shadow,1024));assert.equal(releases,0);
assert(applyShadowResolution(sun.shadow,512));assert.deepEqual(sun.shadow.mapSize.toArray(),[512,512]);assert.equal(original.width,512);assert.equal(original.texture.image.width,512);assert.equal(sun.shadow.map,original);assert.equal(releases,1);
assert(sun.shadow.needsUpdate);assert(!applyShadowResolution(sun.shadow,512));assert.equal(releases,1,'No repeated per-frame reallocations');
assert(applyShadowResolution(sun.shadow,256));assert.equal(original.height,256);assert.equal(releases,2);
assert.deepEqual([sun.shadow.camera.left,sun.shadow.camera.right,sun.shadow.camera.far,sun.shadow.bias,sun.shadow.normalBias,sun.shadow.radius],settings,'World-space shadow coverage and softness settings remain');
original.dispose();sun.shadow.map=null;assert(applyShadowResolution(sun.shadow,1024));assert.equal(sun.shadow.map,null,'No forced allocation while shadows disabled');
console.log('PASS adaptive shadows: power-of-two resolution tiers, severe pressure, recovery, pause safety, real framebuffer resizing and unchanged shadow camera.');
