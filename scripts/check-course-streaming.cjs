/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),crypto=require('node:crypto'),ts=require('typescript'),{Buffer}=require('node:buffer'),THREE=require('three');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'assets','terrain');
function loader(){const modules=new Map();return function load(n){if(modules.has(n))return modules.get(n).exports;const f=path.join(root,'src','game',n+'.ts'),m=new Module(f,module);modules.set(n,m);m.filename=f;m.paths=module.paths;m.require=r=>r.startsWith('./')?load(r.slice(2)):Module.prototype.require.call(m,r);m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);return m.exports;};}
function hash(scene){
 const meshes=[];scene.group.updateMatrixWorld(true);
 scene.group.traverse(o=>{if(o.isMesh){const h=crypto.createHash('sha256');h.update(o.name);for(const [n,a] of Object.entries(o.geometry.attributes)){h.update(n);h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));}if(o.geometry.index)h.update(Buffer.from(o.geometry.index.array.buffer,o.geometry.index.array.byteOffset,o.geometry.index.array.byteLength));if(o.isInstancedMesh){h.update(Buffer.from(o.instanceMatrix.array.buffer));if(o.instanceColor)h.update(Buffer.from(o.instanceColor.array.buffer));}h.update(JSON.stringify(o.matrixWorld.elements));meshes.push(h.digest('hex'));}});
 return crypto.createHash('sha256').update(meshes.sort().join('')).digest('hex');
}
function targets(scene){const list=[];scene.group.traverse(o=>{if(o.isMesh&&o.geometry.userData.terrainStream)list.push(o.geometry);});return list;}
function release(scene){const gs=new Set(),ms=new Set();scene.group.traverse(o=>{if(o.isMesh){gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])ms.add(m);}else if(o.isSprite)ms.add(o.material);});gs.forEach(g=>g.dispose());ms.forEach(m=>m.dispose());scene.surfaceMaps?.dispose();scene.lighting?.dispose();}
const file=(course,suffix='')=>fs.readFileSync(path.join(folder,course+suffix+'.zip'));
(async()=>{
 for(const course of ['stunt','city','valley','moon']){
  const full=loader(),partial=loader(),name='create'+course[0].toUpperCase()+course.slice(1)+'Scene';
  const ff=full(course+'-scene')[name],pf=partial(course+'-scene')[name],core1=full('prebaked-geometry'),core2=partial('prebaked-geometry');
  const tf=full('procedural-textures').createProceduralTextures(true),tp=partial('procedural-textures').createProceduralTextures(true);
  core1.installGeometryBake(course,file(course));core2.installGeometryBake(course,file(course,'-core'));
  if(course==='valley'||course==='moon'){const m='get'+course[0].toUpperCase()+course.slice(1)+'Tiles';assert.deepEqual(partial(course+'-course')[m](),full(course+'-course')[m](),course+' exact collisions before streaming');}
  const a=ff(tf,true,true),b=pf(tp,true,true),expected=hash(a),list=targets(b);assert(list.length>0,course+' has streamed detail');
  core1.clearPreparedCourse(course);core2.clearPreparedCourse(course);
  // Every terrain sector with an attribute proxy retains identical positions
  // and indices to the corresponding original mesh, even before a download.
  const am=[];a.group.traverse(o=>{if(o.isMesh)am.push(o);});const bm=[];b.group.traverse(o=>{if(o.isMesh)bm.push(o);});if(course!=='city')assert.equal(am.length,bm.length);
  for(let i=0;course!=='city'&&i<bm.length;i++){
    const p=bm[i].geometry,q=am[i].geometry;if(p.userData.terrainStream?.kind==='attributes'){
      assert.deepEqual(p.attributes.position.array,q.attributes.position.array);assert.deepEqual(p.index?.array,q.index?.array);
    }
  }
  const spawn=partial(course+'-course')[course+'Spawn'],calls=[];
  const streamer=partial('course-streamer').createCourseStreamer(course,b.group,async(c,k)=>{calls.push(k);return file(c,'-detail-'+k);});
  assert(streamer);const chunks=new Set(list.map(g=>g.userData.terrainStream.chunk));
  let now=performance.now();
  for(let i=0;i<5000;i++){
   streamer.tick(spawn,{x:0,z:0},now+=20);if(streamer.stats().busy)await new Promise(r=>setTimeout(r,0));else await Promise.resolve();
   const s=streamer.stats();if(!s.pending&&!s.busy&&!s.queued)break;
  }
  const s=streamer.stats();assert.equal(s.applied,s.total,course+' all detail restored');assert.equal(new Set(calls).size,chunks.size);
  assert.equal(hash(b),expected,course+' streaming final geometry differs');
  console.log('PASS',course,s.total+' targets',chunks.size+' sector requests, exact full scene and collision geometry restored');
  streamer.dispose();release(a);release(b);tf.dispose();tp.dispose();
 }
 // Cancel a request while it is in flight: no late detail can touch a disposed
 // scene, and a failed request cannot remove the safe base.
 const load=loader(),{createCourseStreamer}=load('course-streamer'),group=new THREE.Group(),geo=new THREE.BoxGeometry(1,1,1);
 geo.userData.terrainStream={id:'test',chunk:0,kind:'attributes',x:0,z:0};group.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial()));
 let finish;const p=new Promise(r=>finish=r),st=createCourseStreamer('moon',group,()=>p);
 st.tick({x:0,z:0},{x:0,z:0});st.dispose();finish(undefined);await p;await Promise.resolve();assert.equal(geo.userData.terrainStream.id,'test');
 console.log('PASS cancelled download cannot modify a previous race');
})().catch(err=>{console.error(err);process.exit(1)});
