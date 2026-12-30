import * as THREE from 'three';
import { bakedParts,type BakedCourse } from './prebaked-geometry';
type TerrainGroups={close:THREE.BufferGeometry[];far:THREE.BufferGeometry[]};
const entries=new Map<string,{groups:TerrainGroups;bytes:number}>();
// Re-entering a race (including a new GL context) should not regenerate its
// landscape. Retain only immutable CPU geometry, never scene or GPU objects.
// Keep the memory footprint bounded on phones, evict least-recently-used data.
const maxBytes=16*1024*1024;
let used=0;
function copy(groups:TerrainGroups){
 return {close:groups.close.map(g=>g.clone()),far:groups.far.map(g=>g.clone())};
}
export function cachedCourseTerrain(key:string,mobile:boolean,build:()=>TerrainGroups):TerrainGroups{
 if(!mobile)return build();
 const cached=entries.get(key);
 if(cached){entries.delete(key);entries.set(key,cached);return copy(cached.groups);}
 const groups=key==='valley'||key==='moon'?bakedParts(key,'terrain',mobile,build):build();let bytes=0;
 for(const geo of [...groups.close,...groups.far]){
  for(const a of Object.values(geo.attributes))bytes+=a.array.byteLength;
  bytes+=geo.index?.array.byteLength??0;
 }
 // A streamed proxy must not be cached as the finished terrain. The disk
 // archive is already cached by Expo; a later race can stream fresh detail.
 if(bytes<=maxBytes&&![...groups.close,...groups.far].some(g=>g.userData.terrainStream)){
  while(used+bytes>maxBytes&&entries.size){
   const oldest=entries.keys().next().value!;
   const old=entries.get(oldest)!;used-=old.bytes;entries.delete(oldest);
   for(const g of [...old.groups.close,...old.groups.far])g.dispose();
  }
  entries.set(key,{groups:copy(groups),bytes});used+=bytes;
 }
 return groups;
}
export function courseTerrainCacheBytes(){return used;}
export function hasCachedCourseTerrain(key:BakedCourse){return entries.has(key);}
