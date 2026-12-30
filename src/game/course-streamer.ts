import * as THREE from 'three';
import { decodeGeometryStreamChunkAsync,type GeometryStreamInfo,type BakedCourse } from './prebaked-geometry';
import { projectUV } from './procedural-textures';
import { projectCityUV } from './city-surface-textures';
import { cityBounds } from './city-course';
import { sectorizeScenery } from './spatial-culling';

type Target={geometry:THREE.BufferGeometry;info:GeometryStreamInfo;mesh:THREE.Mesh};
type Load=(course:BakedCourse,chunk:number)=>Promise<Uint8Array|undefined>;

// Release the previous GPU buffers, then replace only the detail that was
// deferred. Every playable triangle and its collision had been ready.
export function applyTerrainDetail(target:THREE.BufferGeometry,detail:THREE.BufferGeometry,info:GeometryStreamInfo){
 if(target.userData.terrainStream?.id!==info.id)return false;
 if(info.kind==='attributes'){
  const attrs=Object.entries(detail.attributes);
  if(!attrs.length||attrs.some(([name,a])=>!['color','normal'].includes(name)||target.getAttribute(name)?.count!==a.count))return false;
  target.dispose();for(const [name,a] of attrs)target.setAttribute(name,a);
 }else{
  const hasUV=!!target.getAttribute('uv'),hasLightUV=!!target.getAttribute('uv1');
  target.dispose();target.copy(detail);
  if(info.kind==='mountain'&&hasUV)projectUV(target,8,'ground');
  if(info.kind==='city-paint'){
   if(hasUV)projectCityUV(target,1.6);
   if(hasLightUV){
    const p=target.getAttribute('position'),uv=new Float32Array(p.count*2);
    for(let i=0;i<p.count;i++){uv[i*2]=(p.getX(i)-cityBounds.minX)/(cityBounds.maxX-cityBounds.minX);uv[i*2+1]=(p.getZ(i)-cityBounds.minZ)/(cityBounds.maxZ-cityBounds.minZ);}
    target.setAttribute('uv1',new THREE.BufferAttribute(uv,2));
   }
  }
 }
 delete target.userData.terrainStream;return true;
}

/** One asynchronous sector read at a time, prioritised by the car's predicted
 * position. Install only one mesh per frame; untouched proxies are safe even
 * after a teleport, a failed download or a restart. No gameplay state changes. */
export function createCourseStreamer(course:BakedCourse,root:THREE.Object3D,load:Load){
 const groups=new Map<number,Target[]>(),seen=new Set<THREE.BufferGeometry>();
 root.traverse(o=>{if(!(o instanceof THREE.Mesh)||seen.has(o.geometry))return;seen.add(o.geometry);
  const info=o.geometry.userData.terrainStream as GeometryStreamInfo|undefined;if(!info)return;
  const list=groups.get(info.chunk)??[];list.push({geometry:o.geometry,info,mesh:o});groups.set(info.chunk,list);
 });
 if(!groups.size)return null;
 const retries=new Map<number,number>(),retryAfter=new Map<number,number>();
 const queue:{target:Target;detail:THREE.BufferGeometry}[]=[];
 let disposed=false,busy=false,nextRead=0,applied=0;
 const total=[...groups.values()].reduce((sum,g)=>sum+g.length,0);
 function tick(position:{x:number;z:number},velocity:{x:number;z:number},now=performance.now()){
  if(disposed)return;
  // Install at most one mesh between draws. Pending detail is already decoded.
  const item=queue.shift();if(item){
   if(applyTerrainDetail(item.target.geometry,item.detail,item.target.info)){
    applied++;
    if(item.target.info.kind==='city-paint'&&item.target.mesh.parent){
     // Once the distant markings arrive, restore the normal city-sized
     // frustum sectors. Splitting the starter proxy would lose its target.
     const mesh=item.target.mesh,parent=mesh.parent!;
     sectorizeScenery(parent,o=>o===mesh?210:undefined);parent.updateMatrixWorld(true);
     parent.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Group){o.matrixAutoUpdate=false;o.matrixWorldAutoUpdate=false;}});
     if(!mesh.parent)mesh.geometry.dispose();
    }
   }
   item.detail.dispose();
  }
  if(busy||queue.length||now<nextRead||!groups.size)return;
  const x=position.x+velocity.x*3,z=position.z+velocity.z*3;
  let next:number|undefined,best=Infinity;
  for(const [chunk,targets] of groups){
   if(now<(retryAfter.get(chunk)??0))continue;
   const d=Math.min(...targets.map(t=>Math.hypot(t.info.x-x,t.info.z-z)));
   if(d<best){best=d;next=chunk;}
  }
  if(next===undefined)return;
  const chunk=next,targets=groups.get(chunk)!;busy=true;nextRead=now+120;
  void load(course,chunk).then(async data=>{
   if(disposed)return;
   if(!data)throw Error('Detail unavailable');
   const patches=await decodeGeometryStreamChunkAsync(course,data,{cancelled:()=>disposed});
   if(disposed){patches.forEach(g=>g.dispose());return;}
   if(targets.some(t=>!patches.has(t.info.id))){patches.forEach(g=>g.dispose());throw Error('Incomplete terrain sector');}
   for(const target of targets){const detail=patches.get(target.info.id);if(detail){queue.push({target,detail});patches.delete(target.info.id);}}
   patches.forEach(g=>g.dispose());groups.delete(chunk);
  }).catch(()=>{
   if(disposed)return;
   const attempts=(retries.get(chunk)??0)+1;retries.set(chunk,attempts);
   // Continue playing with the complete base; transient network errors retry.
   if(attempts>=2)groups.delete(chunk);else retryAfter.set(chunk,performance.now()+1200);
  }).finally(()=>{busy=false;});
 }
 return {tick,stats:()=>({applied,total,pending:groups.size,queued:queue.length,busy}),dispose(){disposed=true;groups.clear();for(const item of queue)item.detail.dispose();queue.length=0;}};
}
