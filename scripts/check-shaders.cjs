/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os'),assert=require('node:assert/strict'),{spawn}=require('node:child_process'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),wait=ms=>new Promise(r=>setTimeout(r,ms));
const chrome=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>fs.existsSync(p));
if(!chrome)throw Error('Set CHROME_PATH to a local Chromium browser.');
const desktop=process.argv.includes('--desktop'),webgl1=process.argv.includes('--webgl1'),preloadEnabled=process.argv.includes('--preload');
const page=`<!doctype html><meta charset="utf-8"><canvas width="640" height="360"></canvas>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/","cannon-es":"/node_modules/cannon-es/dist/cannon-es.js"}}</script>
<script>window.report={done:false,out:[],errors:[]};window.addEventListener("error",e=>{window.report={done:true,error:e.message||"Module load error",out:[],errors:[]}});</script><script type="module">
import {createSceneAsync} from '/src/game/scene';
import {installGeometryBakeAsync,clearPreparedCourse} from '/src/game/prebaked-geometry';
import {emptyControls,createPhysics} from '/src/game/physics';
import {createRacePreloader} from '/src/game/race-preload';
import {installTextureBakeAsync,textureFamilies,hasTextureBake} from '/src/game/prebaked-textures';
const errors=[];const log=console.error;console.error=(...args)=>{errors.push(args.map(String).join(' '));log(...args);};
const out=[];window.report={done:false,out,errors};
try{
 const native=${!desktop},preloadEnabled=${preloadEnabled};
 const gl=document.querySelector('canvas').getContext('${webgl1?'webgl':'webgl2'}',{antialias:false});if(!gl)throw Error('Missing WebGL context');
 gl.endFrameEXP=()=>{};
 const courses=native?['moon','valley','stunt','city']:['city','valley','stunt','moon'];
 let world;
 const prepareAssets=async course=>{
  for(const family of textureFamilies(course))if(!hasTextureBake(family))await installTextureBakeAsync(family,new Uint8Array(await(await fetch('/assets/textures/'+family+'.zip')).arrayBuffer()));
  if(native)await installGeometryBakeAsync(course,new Uint8Array(await(await fetch('/assets/terrain/'+course+'-core.zip')).arrayBuffer()));
 };
 const preloader=createRacePreloader({delay:0,prepare:async (spec,options)=>{if(!spec.reuseCourse)await prepareAssets(spec.course);if(options.cancelled())return;return createPhysics(spec.car,undefined,spec.course);},dispose:p=>p.dispose(),discard:clearPreparedCourse});
 for(const course of courses){
  const stages=new Set(),began=performance.now();
  let lease,taken=false,preloadedMs=0;
  if(preloadEnabled){const spec={course,car:'rally'};let stop;await new Promise((resolve,reject)=>{stop=preloader.select(spec,state=>{if(state==='ready')resolve();else if(state==='fallback')reject(Error('Preloading failed'));});});preloader.handoff(spec);stop();lease=preloader.claim(spec);await lease.ready;preloadedMs=performance.now()-began;}else await prepareAssets(course);
  const takePhysics=lease?()=>{const p=lease.takePhysics();if(p)taken=true;return p;}:undefined;
  if(!world){world=await createSceneAsync(gl,'rally',native,course,{takePhysics});world.setReducedGraphics(false);world.setPerformanceMode("baseline");}
  const status=await world.startChallengeAsync('rally',course,{onStage:s=>stages.add(s),takePhysics});
  if(preloadEnabled&&!taken)throw Error('Preloaded physics was not consumed');lease?.release();
  const before=world.shaderStatus();
  if(!status||status.phase!=='countdown'||status.elapsed!==0||before.fallback||before.linked<5||before.linked!==before.programs||!stages.has('A compilar shaders'))throw Error('Warmup failed '+course+' '+JSON.stringify(before));
  clearPreparedCourse(course);
  const loaded=performance.now()-began,t=performance.now();
  const info=world.frame(1/60,emptyControls()),after=world.shaderStatus(),first=performance.now()-t;
  if(info.challenge.courseId!==course||world.performanceStatus().triangles<10000)throw Error('Invalid first race frame');
  // Normal mobile passes have the same GL target and light counts used
  // during warmup; no new program should be needed for the first frame.
  if(native&&(after.programs>before.programs||after.linked!==after.programs))throw Error('Cold native shader on first frame '+course+' '+JSON.stringify({before,after}));
  out.push({course,native,before,after,loadedMs:Math.round(loaded),preloadedMs:Math.round(preloadedMs),taken,firstFrameMs:Math.round(first),triangles:world.performanceStatus().triangles});
 }
  const previous=courses.at(-1),next=courses[0];let cancel=false;
 if(native){
   const stages=new Set(),status=await world.startChallengeAsync('cart',previous,{onStage:s=>stages.add(s)});
   const before=world.shaderStatus();world.frame(1/60,emptyControls());const after=world.shaderStatus();
   if(status.vehicleId!=='cart'||before.fallback||!stages.has('A compilar shaders')||after.linked!==after.programs)throw Error('New vehicle shaders not prepared');
   out.push({course:previous,vehicle:'cart',before,after});
 }
 if(native)await installGeometryBakeAsync(next,new Uint8Array(await(await fetch('/assets/terrain/'+next+'-core.zip')).arrayBuffer()));
 try{await world.startChallengeAsync('rally',next,{cancelled:()=>cancel,onStage:s=>{if(s==='A compilar shaders')cancel=true;}});throw Error('Expected cancellation');}
 catch(e){if(e.name!=='LoadingCancelled')throw e;}
 if(world.frame(1/60,emptyControls()).challenge.courseId!==previous)throw Error('Cancelled warmup replaced active map');
 clearPreparedCourse(next);
 world.dispose();
 if(errors.some(e=>/WebGLProgram: Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION/.test(e)))throw Error(errors.join(' '));
 window.report.done=true;
}catch(e){window.report={done:true,error:String(e.stack||e),out,errors};}
</script>`;
const transpiled=new Map();
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),pathname=decodeURIComponent(url.pathname);
 if(pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'}).end(page);return;}
 if(!/^\/(src\/game\/|assets\/(terrain|textures)\/|node_modules\/(three\/|cannon-es\/))/.test(pathname)||pathname.includes('..')){res.writeHead(404).end();return;}
 let file=path.join(root,pathname.slice(1));if(!path.extname(file))file+='.ts';
 try{if(file.endsWith('.ts')){let js=transpiled.get(file);if(!js){js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;transpiled.set(file,js);}res.writeHead(200,{'Content-Type':'text/javascript'}).end(js);}
 else res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':'application/octet-stream'}).end(fs.readFileSync(file));}
 catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'ramp-shader-check-'));
 const browser=spawn(chrome,['--headless=new','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-sandbox','--no-sandbox','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+folder,'http://127.0.0.1:'+server.address().port],{windowsHide:true,stdio:'ignore'});
 let ws;browser.on("exit",(code,signal)=>console.log("Browser exited",code,signal));browser.on("error",err=>console.error(err));
 try{
  const until=Date.now()+20000,portFile=path.join(folder,'DevToolsActivePort');
  while(!fs.existsSync(portFile)&&Date.now()<until)await wait(100);
  console.log("Browser started:",fs.existsSync(portFile));const port=fs.readFileSync(portFile,'utf8').split(/\r?\n/)[0];let tab;
  while(!tab&&Date.now()<until){tab=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page'&&x.url.startsWith('http://127.0.0.1'));if(!tab)await wait(100);}
  ws=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  let id=0;async function call(method,params={}){const n=++id;return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{ws.removeEventListener('message',on);reject(Error('CDP timeout '+method));},40000);function on(event){const x=JSON.parse(event.data);if(x.id!==n)return;clearTimeout(timeout);ws.removeEventListener('message',on);if(x.error)reject(Error(JSON.stringify(x.error)));else resolve(x.result);}ws.addEventListener('message',on);ws.send(JSON.stringify({id:n,method,params}));});}
  console.log("WebGL page connected");const deadline=Date.now()+240000;let count=0;
  while(Date.now()<deadline){
   const {result}=await call('Runtime.evaluate',{expression:'JSON.stringify(window.report)',returnByValue:true});
   const r=result.value?JSON.parse(result.value):null;
   if(r){while(count<r.out.length)console.log('PASS',JSON.stringify(r.out[count++]));if(r.done){if(r.error)throw Error(r.error+' '+JSON.stringify(r.errors));assert(count===(desktop?4:5));console.log('PASS cancelled precompilation retains previous race');return;}}
   await wait(1000);
  }
  throw Error('Timed out waiting for rendering check');
 }finally{ws?.close();browser.kill();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
