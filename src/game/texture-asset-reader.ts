import {Asset} from 'expo-asset';
export async function readTextureAsset(moduleId:number){
  const asset=await Asset.fromModule(moduleId).downloadAsync();
  const response=await fetch(asset.localUri??asset.uri);
  if(!response.ok)throw Error('Texture resource unavailable');
  return new Uint8Array(await response.arrayBuffer());
}
