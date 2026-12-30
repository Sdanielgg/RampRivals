import * as THREE from 'three';
import { finishLoading,finishLoadingAsync,type LoadingOptions } from './loading-steps';
import { decodeAsset,encodedAssetLength,type AssetEncoding } from './asset-codec';
import * as zipModule from 'three/examples/jsm/libs/fflate.module.js';
// Three bundles fflate; r162's declaration re-exports an older package whose
// exports are not visible with Metro's module resolution. Its actual API is stable.
const {strFromU8,unzipSync}=zipModule as unknown as {strFromU8:(data:Uint8Array)=>string;unzipSync:(data:Uint8Array)=>Record<string,Uint8Array>};

export const geometryBakeVersion=1;
export const geometryStreamVersion=2;
export type BakedCourse='stunt'|'city'|'valley'|'moon';
type Parts=Record<string,THREE.BufferGeometry[]>;
export type HeightTile={x:number;z:number;heights:number[][]};
export type GeometryStreamInfo={id:string;chunk:number;kind:'attributes'|'mountain'|'city-paint';x:number;z:number};
type ArrayType='f32'|'u16'|'u32'|'u8'|'i8';
type Storage={offset:number;encoding?:AssetEncoding};
type AttributeData=Storage&{type:ArrayType;length:number;itemSize:number;normalized:boolean};
type GeometryData={stream?:GeometryStreamInfo;attributes:Record<string,AttributeData>;index?:AttributeData;groups:{start:number;count:number;materialIndex?:number}[];sphere?:[number,number,number,number];box?:[number,number,number,number,number,number]};
type Manifest={version:number;course:BakedCourse;parts:Record<string,Record<string,GeometryData[]>>;heights?:(Storage&{x:number;z:number;size:number})[];meadow?:Storage&{length:number}};
type Prepared={parts:Map<string,Parts>;heights?:HeightTile[];meadow?:Float64Array};
const prepared=new Map<BakedCourse,Prepared>();
let capture:((course:BakedCourse,key:string,parts:Parts)=>void)|undefined;

/** Used by the offline asset generator only; normal races never capture meshes. */
export function captureGeometryBakes(collector:typeof capture){capture=collector;}

export function bakedParts<T extends Parts>(course:BakedCourse,key:string,mobile:boolean,build:()=>T):T{
 if(mobile){
  const archive=prepared.get(course),part=archive?.parts.get(key);
  if(part){archive!.parts.delete(key);return part as T;}
 }
 const result=build();
 if(mobile&&capture){
  const cloned:Parts={};
  for(const [name,meshes] of Object.entries(result))cloned[name]=meshes.map(g=>g.clone());
  capture(course,key,cloned);
 }
 return result;
}
export function bakedMesh(course:BakedCourse,key:string,mobile:boolean,build:()=>THREE.BufferGeometry){
 return bakedParts(course,key,mobile,()=>({mesh:[build()]})).mesh[0];
}
export function hasPreparedCourse(course:BakedCourse){return prepared.has(course);}
export function clearPreparedCourse(course:BakedCourse){
 const entry=prepared.get(course);if(!entry)return;
 for(const part of entry.parts.values())for(const meshes of Object.values(part))for(const mesh of meshes)mesh.dispose();
 prepared.delete(course);
}
export function takePreparedHeights(course:'valley'|'moon'){
 const entry=prepared.get(course),heights=entry?.heights;
 if(entry)entry.heights=undefined;
 return heights;
}

export function takePreparedMeadow(){const entry=prepared.get('stunt'),samples=entry?.meadow;if(entry)entry.meadow=undefined;return samples;}

/** The ZIP only contains our deterministic geometry and optional Float64
 * collision heights. It is not a scene graph: materials/lights/physics
 * remain owned by the original course factories. */
function decodeGeometryBake(course:BakedCourse,compressed:Uint8Array):Prepared{return finishLoading(decodeGeometrySteps(course,compressed));}
function* decodeGeometrySteps(course:BakedCourse,compressed:Uint8Array):Generator<string,Prepared,void>{
 yield 'A descomprimir terreno';
 const zip=unzipSync(compressed),header=zip['manifest.json'],binary=zip['terrain.bin'];
 if(!header||!binary)throw Error('Missing terrain data');
 const manifest=JSON.parse(strFromU8(header)) as Manifest;
 if(![geometryBakeVersion,geometryStreamVersion].includes(manifest.version)||manifest.course!==course)throw Error('Wrong terrain version/course');
 const bytes=binary.byteOffset===0&&binary.byteLength===binary.buffer.byteLength?binary.buffer:binary.slice().buffer;
 function read(d:Storage,length:number,unit:number){
  const size=d.encoding?encodedAssetLength(length,d.encoding):length;
  if(!Number.isSafeInteger(d.offset)||d.offset<0||d.offset%unit||length<1||d.offset+size>bytes.byteLength)throw Error('Invalid terrain bytes');
  const raw=new Uint8Array(bytes,d.offset,size);
  return d.encoding?decodeAsset(raw,length,d.encoding):raw;
 }
 function attribute(d:AttributeData){
  const type=d.type,unit=type==='u16'?2:type==='u8'||type==='i8'?1:4;
  if(!['f32','u16','u32','u8','i8'].includes(type)||!Number.isSafeInteger(d.length)||d.length<1||d.length%d.itemSize)throw Error('Invalid terrain attribute');
  const raw=read(d,d.length*unit,unit),buffer=raw.buffer,offset=raw.byteOffset;
  const data=type==='f32'?new Float32Array(buffer,offset,d.length):type==='u16'?new Uint16Array(buffer,offset,d.length):type==='u32'?new Uint32Array(buffer,offset,d.length):type==='u8'?raw:new Int8Array(buffer,offset,d.length);
  return new THREE.BufferAttribute(data,d.itemSize,d.normalized);
 }
 function geometry(d:GeometryData){
  const g=new THREE.BufferGeometry();
  for(const [name,a] of Object.entries(d.attributes))g.setAttribute(name,attribute(a));
  if(d.index)g.setIndex(attribute(d.index));for(const group of d.groups)g.addGroup(group.start,group.count,group.materialIndex);
  if(d.sphere)g.boundingSphere=new THREE.Sphere(new THREE.Vector3(d.sphere[0],d.sphere[1],d.sphere[2]),d.sphere[3]);
  if(d.box)g.boundingBox=new THREE.Box3(new THREE.Vector3(d.box[0],d.box[1],d.box[2]),new THREE.Vector3(d.box[3],d.box[4],d.box[5]));
  if(d.stream)g.userData.terrainStream=d.stream;
  return g;
 }
 const parts=new Map<string,Parts>();
 for(const [key,record] of Object.entries(manifest.parts)){
  const group:Parts={};for(const [name,meshes] of Object.entries(record)){const list:THREE.BufferGeometry[]=[];for(const mesh of meshes){if(list.length%4===0)yield 'A preparar geometria';list.push(geometry(mesh));}group[name]=list;}parts.set(key,group);
 }
 const heights:HeightTile[]|undefined=manifest.heights?[]:undefined;
 for(const t of manifest.heights??[]){
  if(heights!.length%4===0)yield 'A preparar colisões';
  const count=t.size*t.size;
  if(t.size!==25)throw Error('Invalid terrain heightfield');
  const raw=read(t,count*8,8),a=new Float64Array(raw.buffer,raw.byteOffset,count);
  heights!.push({x:t.x,z:t.z,heights:Array.from({length:t.size},(_,i)=>Array.from(a.subarray(i*t.size,(i+1)*t.size)))});
 }
 const m=manifest.meadow;
 if(m&&m.length!==145*145)throw Error('Invalid meadow data');
 const raw=m?read(m,m.length*8,8):undefined;
 const meadow=m&&raw?new Float64Array(new Float64Array(raw.buffer,raw.byteOffset,m.length)):undefined;
 return {parts,heights,meadow};
}
export function installGeometryBake(course:BakedCourse,compressed:Uint8Array){
 const entry=decodeGeometryBake(course,compressed);clearPreparedCourse(course);prepared.set(course,entry);
}
export async function installGeometryBakeAsync(course:BakedCourse,compressed:Uint8Array,onStage?:(stage:string)=>void){
 const entry=await finishLoadingAsync(decodeGeometrySteps(course,compressed),{onStage});clearPreparedCourse(course);prepared.set(course,entry);
}
function streamPatches(entry:Prepared){
 const patches=new Map<string,THREE.BufferGeometry>();
 for(const [id,p] of entry.parts){if(p.mesh?.length!==1)throw Error('Invalid terrain detail');patches.set(id,p.mesh[0]);}
 return patches;
}
export function decodeGeometryStreamChunk(course:BakedCourse,compressed:Uint8Array){return streamPatches(decodeGeometryBake(course,compressed));}
export async function decodeGeometryStreamChunkAsync(course:BakedCourse,compressed:Uint8Array,options:LoadingOptions={}){
 return streamPatches(await finishLoadingAsync(decodeGeometrySteps(course,compressed),options));
}
