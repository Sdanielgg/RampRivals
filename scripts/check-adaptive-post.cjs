/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript');
const cache=new Map();
function load(name){
  if(cache.has(name))return cache.get(name).exports;
  const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);
  mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);
  mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
  return mod.exports;
}
const {createAdaptivePostProcessing,postProfiles}=load('adaptive-post-processing');
const {bloomSize}=load('bloom'),{volumetricSize}=load('volumetric-light'),{createPlanarReflection}=load('planar-reflection');
const c=createAdaptivePostProcessing();
function feed(fps,seconds,scale,shadow,enabled=true){for(let i=0;i<Math.round(fps*seconds);i++)c.sample(1/fps,scale,shadow,enabled);}
feed(60,5,1,1024);assert.equal(c.tier,0);
feed(28,10,1,1024);assert.equal(c.tier,0,'World resolution and shadows take priority');
feed(40,6,.8,512);assert.equal(c.tier,1);
feed(40,10,.6,512);assert.equal(c.tier,1,'Severe tier requires severe pressure');
feed(28,6,.6,256);assert.equal(c.tier,2);
c.pause();c.sample(2,1,1024);assert.equal(c.tier,2);
feed(60,10,.7,256);assert.equal(c.tier,2);
feed(60,7,1,1024);assert.equal(c.tier,1);
feed(60,7,1,1024);assert.equal(c.tier,0);
feed(28,12,1,256,false);assert.equal(c.tier,2,'DRS fallback still adapts effects');
const mirror=createPlanarReflection(),target=mirror.mesh.getRenderTarget();
let releases=0;target.addEventListener('dispose',()=>releases++);
const costs=[];
for(const tier of [0,1,2]){
 const mask=bloomSize(1280,720,tier),volume=volumetricSize(mask.width,mask.height,tier);
 const profile=postProfiles[tier];mirror.setQuality(tier);
 assert.equal(target.width,profile.reflectionWidth);assert.equal(target.height,profile.reflectionHeight);
 const before=releases;mirror.setQuality(tier);assert.equal(releases,before,'No redundant target allocation');
 assert.equal(mask.width,profile.maskMax);assert.equal(volume.width,profile.volumeMax);
 costs.push({tier,mask,volume,raySteps:profile.raySteps,volumeSamples:volume.width*volume.height*profile.raySteps,mirror:target.width*target.height});
}
assert(costs[2].volumeSamples<costs[0].volumeSamples*.25);
assert.equal(costs[2].mirror,costs[0].mirror/4);
mirror.setQuality(0);assert.equal(target.width,384);assert.equal(target.height,256);
mirror.dispose();
console.log(costs);
console.log('PASS adaptive effects pressure, hysteresis, recovery, actual mirror target, volume and mask sizes.');
