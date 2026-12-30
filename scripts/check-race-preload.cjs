/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript');
const file=path.resolve(__dirname,'../src/game/race-preload.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
const {createRacePreloader}=mod.exports;
const wait=ms=>new Promise(r=>setTimeout(r,ms)),spec=(course,car='rally')=>({course,car});
(async()=>{
 const started=[],jobs=[],disposed=[],discarded=[];
 const manager=createRacePreloader({delay:8,handoffMs:30,prepare:async(selection,options)=>{
   started.push(selection);options.onStage('assets');return await new Promise(resolve=>jobs.push({selection,options,resolve}));
 },dispose:result=>disposed.push(result),discard:course=>discarded.push(course)});
 const until=async n=>{for(let i=0;i<100&&started.length<n;i++)await wait(3);assert.equal(started.length,n);};
 let stop=manager.select(spec('stunt'));stop();stop=manager.select(spec('moon'));await until(1);
 assert.equal(started[0].course,'moon','Only selected race starts after debounce');
 manager.handoff(spec('moon'));stop();const stages=[],lease=manager.claim(spec('moon'),s=>stages.push(s));
 jobs[0].resolve('physics-moon');await lease.ready;assert.equal(started.length,1,'Claim joins in-flight preparation');
 assert.equal(lease.takePhysics(),'physics-moon');assert.equal(lease.takePhysics(),undefined);lease.release();assert(!disposed.includes('physics-moon'));assert(discarded.includes('moon'));
 let old=manager.select(spec('city'));await until(2);let next=manager.select(spec('valley'));old();
 await wait(12);assert.equal(started.length,2,'Only one speculative job at a time');assert(jobs[1].options.cancelled());
 jobs[1].resolve('stale-city');await until(3);assert(disposed.includes('stale-city'));
 const foreground=manager.claim(spec('valley'));next();jobs[2].resolve('physics-valley');await foreground.ready;
 assert.equal(foreground.takePhysics(),'physics-valley');foreground.release();
 const before=discarded.length;manager.select(spec('stunt','rally'));await until(4);
 const changeCar=manager.claim(spec('stunt','cart'));await until(5);
 jobs[3].resolve('stale-rally');await wait(1);assert(disposed.includes('stale-rally'));assert(!discarded.slice(before).includes('stunt'),'Do not discard geometry used by new vehicle');
 changeCar.release();jobs[4].resolve('cancelled-cart');await changeCar.ready;assert(disposed.includes('cancelled-cart'));assert(discarded.slice(before).includes('stunt'));
 manager.handoff(spec('moon'));await until(6);jobs[5].resolve('timeout-moon');await wait(45);assert(disposed.includes('timeout-moon'),'Abandoned route handoff expires');
 const ready=manager.select(spec('city'));await until(7);jobs[6].resolve('already-ready');await wait(1);manager.handoff(spec('city'));ready();const reuse=manager.claim(spec('city'));await reuse.ready;assert.equal(started.length,7);assert.equal(reuse.takePhysics(),'already-ready');reuse.release();
 console.log('PASS debounced map selection, in-flight/completed handoff, one background job, stale cancellation, vehicle change, expiry and exactly-once physics ownership');
})().catch(err=>{console.error(err);process.exitCode=1;});
