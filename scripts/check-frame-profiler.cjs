/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript');
const file=path.resolve(__dirname,'../src/game/frame-profiler.ts'),mod=new Module(file,module);
mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
const {createFrameProfiler}=mod.exports;
const stats={calls:300,triangles:600000,carTriangles:175000,width:800,height:450,nativeWidth:1600,nativeHeight:900,scalerEnabled:false,webgl2:false,instancing:true,shadowSize:512,lodTier:1,postTier:1,simMs:5,prepMs:10,renderMs:15,occMs:2,fov:66};
const profile=createFrameProfiler();
let report;
for(let i=0;i<36;i++){const value=profile.sample(100,30,stats);if(value)report=value;}
assert(report);
assert.equal(report.fps,10);
assert.equal(report.p95,100);
assert.equal(report.cpuMs,30);assert.equal(report.simMs,5);assert.equal(report.prepMs,10);assert.equal(report.renderMs,15);assert.equal(report.occMs,2);
assert.equal(report.calls,300);
assert.equal(report.carTriangles,175000);
assert.equal(report.scalerEnabled,false);
profile.reset();
for(let i=0;i<4;i++)assert.equal(profile.sample(300,30,stats),null);
report=null;
for(let i=0;i<9;i++){const value=profile.sample(300,30,stats);if(value)report=value;}
assert(report);
assert(Math.abs(report.fps-10/3)<1e-8);
assert.equal(report.p95,300,'Very slow frames must not be discarded');
assert.equal(report.width,800);
profile.reset();
assert.equal(profile.sample(400,10,stats),null);
console.log('PASS performance profiler: warmup/reset, slow frames >200 ms, actual frame dimensions, averages and p95.');
