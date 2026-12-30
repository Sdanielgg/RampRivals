import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { hasPreparedCourse, installGeometryBakeAsync, type BakedCourse } from './prebaked-geometry';
import { hasCachedCourseTerrain } from './course-terrain-cache';
import { streamCoreAssets,streamDetailAssets } from './stream-assets.native';
import type { LocalCourseId } from './challenge-run';

// Metro already supports .zip assets. Expo caches each file by asset hash;
// only the selected race is read. No new native module or development build.
async function readAsset(moduleId:number){
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const asset=await Promise.race([Asset.fromModule(moduleId).downloadAsync(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Terrain asset timeout')),8000);})]);
  if(!asset.localUri)throw Error('No local terrain asset');
  return new Uint8Array(await new File(asset.localUri).arrayBuffer());
 }finally{if(timer)clearTimeout(timer);}
}
export async function loadCourseDetail(course:BakedCourse,chunk:number){
 const moduleId=streamDetailAssets[course][chunk];if(moduleId===undefined)return;
 try{return await readAsset(moduleId);}catch{return undefined;}
}
const pending=new Map<BakedCourse,Promise<void>>();
export async function prepareCourseGeometry(course:LocalCourseId,onStage?:(stage:string)=>void){
 if(course==='challenge'||hasPreparedCourse(course)||hasCachedCourseTerrain(course))return;
 let job=pending.get(course);if(job)return job;
 job=(async()=>{
  try{await installGeometryBakeAsync(course,await readAsset(streamCoreAssets[course]),onStage);}
  catch{ /* Missing/corrupt/slow asset: retain the original procedural path. */ }
  finally{pending.delete(course);}
 })();
 pending.set(course,job);return job;
}
