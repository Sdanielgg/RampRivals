/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript');
const file=path.resolve(__dirname,'../src/game/speed-fov.ts'),mod=new Module(file,module);
mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
const {createSpeedFov,speedFov}=mod.exports;
const {base,max}=speedFov;
function sample(fps){
 const f=createSpeedFov(),dt=1/fps;let previous=f.update(0,dt,false,true),peak=base,impulse=0;
 for(let i=1;i<=8*fps;i++){
  const speed=i/fps*16;
  const next=f.update(speed,dt,true);
  assert(next>=previous-.1&&next<=max,'No overshoot or abrupt changes while accelerating');previous=next;peak=Math.max(peak,next);
  if(i===2*fps)impulse=next;
 }
 for(let i=0;i<3*fps;i++)f.update(128,dt,false);
 const steady=f.value;assert(Math.abs(steady-(base+speedFov.wide))<.05);
 for(let i=1;i<=2*fps;i++)f.update(128-i/fps*64,dt,false);
 for(let i=0;i<2*fps;i++)f.update(0,dt,false);
 assert.equal(f.value,base);
 f.update(130,dt,true,true,false);assert.equal(f.value,base,'Free orbit has fixed lens');
 f.update(0,dt,true,true,true);assert.equal(f.value,base,'Respawn resets without acceleration spike');
 return {peak,impulse,steady};
}
const a=sample(30),b=sample(60),c=sample(120);
assert(Math.abs(a.peak-b.peak)<.4&&Math.abs(b.peak-c.peak)<.4,'Frame-rate independent response');
assert(b.peak>b.steady,'Acceleration boost above sustained speed');
const f=createSpeedFov();f.update(0,1/60,false,true);assert.equal(f.update(NaN,1/60,true),base);
console.log('PASS dynamic FOV:',{at30:a,at60:b,at120:c},'bounded, responsive, free orbit and braking reset.');
