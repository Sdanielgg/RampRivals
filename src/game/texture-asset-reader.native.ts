import {Asset} from 'expo-asset';
import {File} from 'expo-file-system';
export async function readTextureAsset(moduleId:number){
  const asset=await Asset.fromModule(moduleId).downloadAsync();
  if(!asset.localUri)throw Error('Missing cached texture resource');
  return new Uint8Array(await new File(asset.localUri).arrayBuffer());
}
