import * as THREE from 'three';
import { bakedPixels } from './prebaked-textures';
import { finishLoading } from './loading-steps';
import { cityBounds,cityBuildings,cityLightSources } from './city-course';
import { cityTrees,cityTerraceLights } from './city-streets';

const size=512;
type CityPixels={light:Uint8Array<ArrayBuffer>;ao:Uint8Array<ArrayBuffer>};
let cached:CityPixels|undefined;
function* bakeCity(){
  if(cached)return cached;
  const lightBake=bakedPixels('city','light',size*size*4),aoBake=bakedPixels('city','ao',size*size*4);
  if(lightBake&&aoBake)return cached={light:lightBake,ao:aoBake};
  const w=cityBounds.maxX-cityBounds.minX,h=cityBounds.maxZ-cityBounds.minZ;
  const values=new Float32Array(size*size*3),ao=new Uint8Array(size*size*4);
  for(let i=0;i<size*size;i++){values[i*3]=.035;values[i*3+1]=.045;values[i*3+2]=.065;ao.set([255,255,0,255],i*4);}
  function region(x:number,z:number,rx:number,rz:number,f:(i:number,wx:number,wz:number)=>void){
    const x0=Math.max(0,Math.floor((x-rx-cityBounds.minX)/w*size)),x1=Math.min(size-1,Math.ceil((x+rx-cityBounds.minX)/w*size));
    const z0=Math.max(0,Math.floor((z-rz-cityBounds.minZ)/h*size)),z1=Math.min(size-1,Math.ceil((z+rz-cityBounds.minZ)/h*size));
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++)f(j*size+i,cityBounds.minX+(i+.5)*w/size,cityBounds.minZ+(j+.5)*h/size);
  }
  for(const light of [...cityLightSources,...cityTerraceLights]){
    yield 'A preparar iluminação urbana';
    const color=new THREE.Color(light.color),radius=light.strength>100?29:18;
    region(light.x,light.z,radius,radius,(i,x,z)=>{
      const d=Math.hypot(x-light.x,z-light.z);if(d>=radius)return;
      const strength=(1-THREE.MathUtils.smoothstep(d/radius,0,1))*Math.min(.46,light.strength/330);
      values[i*3]+=color.r*strength;values[i*3+1]+=color.g*strength;values[i*3+2]+=color.b*strength;
    });
  }
  for(const b of cityBuildings)region(b.x,b.z,b.width/2+6,b.depth/2+6,(i,x,z)=>{
    const d=Math.hypot(Math.max(0,Math.abs(x-b.x)-b.width/2),Math.max(0,Math.abs(z-b.z)-b.depth/2));
    const contact=.57+.43*THREE.MathUtils.smoothstep(d,0,6);ao[i*4]=Math.min(ao[i*4],Math.round(contact*255));
  });
  for(const t of cityTrees)region(t.x,t.z,2.1,2.1,(i,x,z)=>{const d=Math.hypot(x-t.x,z-t.z);ao[i*4]=Math.min(ao[i*4],Math.round((.66+.34*THREE.MathUtils.smoothstep(d,.6,2.1))*255));});
  const light=new Uint8Array(size*size*4);
  for(let i=0;i<size*size;i++){light.set([Math.round(Math.min(1,values[i*3])*255),Math.round(Math.min(1,values[i*3+1])*255),Math.round(Math.min(1,values[i*3+2])*255),255],i*4);}
  cached={light,ao};return cached;
}
export function createCityLighting(){return finishLoading(createCityLightingSteps());}
export function* createCityLightingSteps(){
  const data=yield* bakeCity();
  const map=(pixels:Uint8Array<ArrayBuffer>,name:string)=>{
    const m=new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat,THREE.UnsignedByteType);m.name=name;m.colorSpace=THREE.NoColorSpace;m.channel=1;
    m.userData.bakeBounds=cityBounds;m.minFilter=m.magFilter=THREE.LinearFilter;m.needsUpdate=true;return m;
  };
  const lightmap=map(data.light,'Cidade Néon / baked streetlight pools'),occlusion=map(data.ao,'Cidade Néon / building contact AO');
  return {lightmap,occlusion,apply(mesh:THREE.Mesh){
    const p=mesh.geometry.getAttribute('position'),uv=new Float32Array(p.count*2),point=new THREE.Vector3();
    mesh.updateWorldMatrix(true,false);
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld);
      uv[i*2]=(point.x-cityBounds.minX)/(cityBounds.maxX-cityBounds.minX);uv[i*2+1]=(point.z-cityBounds.minZ)/(cityBounds.maxZ-cityBounds.minZ);
    }
    mesh.geometry.setAttribute('uv1',new THREE.BufferAttribute(uv,2));
    for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])if(material instanceof THREE.MeshStandardMaterial){
      material.lightMap=lightmap;material.lightMapIntensity=1.0;material.aoMap=occlusion;material.aoMapIntensity=.8;material.needsUpdate=true;
    }
  },dispose(){lightmap.dispose();occlusion.dispose();}};
}
