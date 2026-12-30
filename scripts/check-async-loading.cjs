/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),crypto=require('node:crypto'),ts=require('typescript'),{Buffer}=require('node:buffer');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'assets','terrain');
function loader(){const modules=new Map();return function load(n){if(modules.has(n))return modules.get(n).exports;const f=path.join(root,'src','game',n+'.ts'),m=new Module(f,module);modules.set(n,m);m.filename=f;m.paths=module.paths;m.require=r=>r.startsWith('./')?load(r.slice(2)):Module.prototype.require.call(m,r);m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);return m.exports;};}
function hash(scene){
 const meshes=[];scene.group.updateMatrixWorld(true);
 scene.group.traverse(o=>{if(o.isMesh){const h=crypto.createHash('sha256');h.update(o.name);for(const [n,a] of Object.entries(o.geometry.attributes)){h.update(n);h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));}if(o.geometry.index)h.update(Buffer.from(o.geometry.index.array.buffer,o.geometry.index.array.byteOffset,o.geometry.index.array.byteLength));if(o.isInstancedMesh){h.update(Buffer.from(o.instanceMatrix.array.buffer));if(o.instanceColor)h.update(Buffer.from(o.instanceColor.array.buffer));}h.update(JSON.stringify(o.matrixWorld.elements));meshes.push(h.digest('hex'));}});
 return crypto.createHash('sha256').update(meshes.sort().join('')).digest('hex');
}
function release(scene){const gs=new Set(),ms=new Set();scene.group.traverse(o=>{if(o.isMesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}else if(o.isSprite)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());scene.surfaceMaps?.dispose();scene.lighting?.dispose();}
const file=(course,suffix='')=>fs.readFileSync(path.join(folder,course+suffix+'.zip'));
(async()=>{
 for(const course of ['stunt','city','valley','moon']){
  const sync=loader(),asyncLoad=loader(),name='create'+course[0].toUpperCase()+course.slice(1)+'Scene';
  const base=sync('prebaked-geometry'),other=asyncLoad('prebaked-geometry');
  const tf=sync('procedural-textures').createProceduralTextures(true),tp=asyncLoad('procedural-textures').createProceduralTextures(true);
  base.installGeometryBake(course,file(course,'-core'));
  const stages=new Set(),scheduler=asyncLoad('loading-steps');let ticks=0,heartbeats=0;
  const interval=setInterval(()=>heartbeats++,1);
  try{
   await other.installGeometryBakeAsync(course,file(course,'-core'),s=>stages.add(s));
   const a=sync(course+'-scene')[name](tf,true,true);
   const b=await scheduler.finishLoadingAsync(asyncLoad(course+'-scene')[name+'Steps'](tp,true,true),{onStage:s=>stages.add(s),yieldControl:async()=>{ticks++;await new Promise(r=>setTimeout(r,0));}});
   assert.equal(hash(b),hash(a),course+' asynchronous scene differs');
   if(course==='valley'||course==='moon'){const m='get'+course[0].toUpperCase()+course.slice(1)+'Tiles';assert.deepEqual(asyncLoad(course+'-course')[m](),sync(course+'-course')[m]());}
   assert(ticks>5);assert(heartbeats>0);assert(stages.size>3);
   console.log('PASS',course,stages.size+' stages, '+ticks+' scheduler yields, '+heartbeats+' heartbeat ticks, exact geometry and collisions');
   release(a);release(b);
  }finally{clearInterval(interval);base.clearPreparedCourse(course);other.clearPreparedCourse(course);tf.dispose();tp.dispose();}
 }
 const L=loader()('loading-steps');let cancelled=false,closed=false;
 function* steps(){try{yield 'first';yield 'second';throw Error('should not run');}finally{closed=true;}}
 await assert.rejects(L.finishLoadingAsync(steps(),{cancelled:()=>cancelled,yieldControl:async()=>{cancelled=true;}}),L.LoadingCancelled);
 assert(closed);console.log('PASS cancelled loader closes iterator before later work');
})().catch(err=>{console.error(err);process.exit(1)});