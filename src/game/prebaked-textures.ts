import * as THREE from 'three';
import { decodeAsset,type AssetEncoding } from './asset-codec';
import { finishLoading,finishLoadingAsync } from './loading-steps';
import * as zipModule from 'three/examples/jsm/libs/fflate.module.js';
import type { packSurfaceAtlas } from './surface-atlas';
import type { LocalCourseId } from './challenge-run';

const {unzipSync,strFromU8}=zipModule as unknown as {unzipSync:(bytes:Uint8Array)=>Record<string,Uint8Array<ArrayBuffer>>;strFromU8:(bytes:Uint8Array)=>string};
export const textureBakeVersion=2;
export type TextureFamily='base'|'city'|'course'|'sky-serra'|'sky-stunt'|'sky-city'|'sky-valley'|'sky-moon'|'trees-summer'|'trees-autumn';
type SurfaceFamily='base'|'city'|'course';
const archives=new Map<TextureFamily,Record<string,Uint8Array<ArrayBuffer>>>();
export function textureFamilies(course?:LocalCourseId):TextureFamily[]{
  const profile=course==='challenge'||!course?'serra':course;
  const families:TextureFamily[]=['base',`sky-${profile}`];
  if(course==='city')families.push('city');
  if(course==='city'||course==='valley')families.push('trees-autumn');
  if(course==='stunt')families.push('trees-summer');
  if(course==='valley'||course==='moon')families.push('course');
  return families;
}
export function hasTextureBake(family:TextureFamily){return archives.has(family);}
export function clearTextureBake(family:TextureFamily){archives.delete(family);}
function* installTextureSteps(family:TextureFamily,bytes:Uint8Array){
  yield 'A descomprimir texturas';
  const files=unzipSync(bytes);
  if(!files['manifest.json'])throw Error('Missing texture manifest');
  const manifest=JSON.parse(strFromU8(files['manifest.json'])) as {version:number;family:TextureFamily;entries:Record<string,number>;encodings?:Record<string,AssetEncoding>};
  if(![1,textureBakeVersion].includes(manifest.version)||manifest.family!==family)throw Error('Wrong texture bake version/family');
  for(const [name,length] of Object.entries(manifest.entries)){
    yield 'A descodificar texturas';
    const data=files[name],encoding=manifest.encodings?.[name];
    if(!Number.isSafeInteger(length)||length<1||!data)throw Error('Incomplete texture bake '+name);
    if(encoding)files[name]=decodeAsset(data,length,encoding);
    else if(data.length!==length)throw Error('Wrong texture length '+name);
  }
  archives.set(family,files);
}
export function installTextureBake(family:TextureFamily,bytes:Uint8Array){return finishLoading(installTextureSteps(family,bytes));}
export async function installTextureBakeAsync(family:TextureFamily,bytes:Uint8Array,onStage?:(stage:string)=>void){return finishLoadingAsync(installTextureSteps(family,bytes),{onStage});}
export function bakedPixels(family:TextureFamily,name:string,length:number){
  const bytes=archives.get(family)?.[name];
  return bytes?.length===length?bytes:undefined;
}
export function bakedHalfPixels(family:TextureFamily,name:string,length:number){
  const bytes=bakedPixels(family,name,length*2);
  if(!bytes)return;
  // ZIP entries own their byte buffers. Align the Uint16 view if necessary.
  return bytes.byteOffset%2===0?new Uint16Array(bytes.buffer,bytes.byteOffset,length):new Uint16Array(bytes.slice().buffer);
}
export function bakedTreeImpostor(key:string,length:number){
  const family=key.includes('-autumn')?'trees-autumn':'trees-summer';
  const pixels=bakedPixels(family,key+'-image',length),header=archives.get(family)?.[key+'-bounds'];
  if(!pixels||!header)return;
  try{
    const {radius,bottom,top}=JSON.parse(strFromU8(header)) as {radius:number;bottom:number;top:number};
    if(![radius,bottom,top].every(Number.isFinite)||radius<=0||top<=bottom)return;
    return {pixels,radius,bottom,top};
  }catch{return;}
}
export function bakedSurfaceTile(family:SurfaceFamily,kind:string,size:number){
  const length=size*size*4;
  const color=bakedPixels(family,kind+'-color',length),roughness=bakedPixels(family,kind+'-roughness',length),normal=bakedPixels(family,kind+'-normal',length);
  return color&&roughness&&normal?{color,roughness,normal}:undefined;
}
export function bakedSurfaceAtlas(family:SurfaceFamily):ReturnType<typeof packSurfaceAtlas>|undefined{
  const header=archives.get(family)?.slots;if(!header)return;
  try{
    const values=JSON.parse(strFromU8(header)) as {offset:number[];average:number[]}[];
    if(values.length!==9||values.some(v=>v.offset.length!==2||v.average.length!==4||[...v.offset,...v.average].some(n=>!Number.isFinite(n))))return;
    const mips=[];
    for(let width=512,level=0;width>=1;width>>=1,level++){
      const data=bakedPixels(family,'mip-'+level,width*width*4);if(!data)return;
      mips.push({width,height:width,data});
    }
    const slots=values.map(v=>({offset:new THREE.Vector2(...v.offset as [number,number]),average:new THREE.Vector4(...v.average as [number,number,number,number])}));
    return {mips,slots};
  }catch{return;}
}
