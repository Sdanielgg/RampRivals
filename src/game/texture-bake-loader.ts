import {textureBakeAssets} from './texture-bake-assets';
import {readTextureAsset} from './texture-asset-reader';
import {hasTextureBake,installTextureBakeAsync,textureFamilies,type TextureFamily} from './prebaked-textures';
import type {LocalCourseId} from './challenge-run';

const pending=new Map<TextureFamily,Promise<void>>();
/** Expo caches the static ZIP by content hash. Read only the common textures
 * and families needed by this course; a missing file has a procedural fallback. */
async function prepare(family:TextureFamily,onStage?:(stage:string)=>void){
  if(hasTextureBake(family))return;
  const existing=pending.get(family);if(existing)return existing;
  const job=(async()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const data=await Promise.race([readTextureAsset(textureBakeAssets[family]),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Texture resource timeout')),4000);})]);
      await installTextureBakeAsync(family,data,onStage);
    }catch{ /* Generation remains available on every device. */ }
    finally{if(timer)clearTimeout(timer);pending.delete(family);}
  })();
  pending.set(family,job);return job;
}
export async function prepareTextureAssets(course?:LocalCourseId,onStage?:(stage:string)=>void){
  const families=textureFamilies(course);
  if(families.every(hasTextureBake))return;
  onStage?.('A ler texturas pré-calculadas');
  await Promise.all(families.map(family=>prepare(family,onStage)));
}
