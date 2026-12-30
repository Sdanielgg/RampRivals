import * as THREE from 'three';
import { bakedPixels } from './prebaked-textures';
import { cityBounds,cityHalfRoad,cityStreetX,cityStreetZ,cityRoadSamples,cityHeightAt } from './city-course';

export const cityReflectionHeight=.054;
export const cityReflectionMaskSize=512;
const width=cityBounds.maxX-cityBounds.minX,depth=cityBounds.maxZ-cityBounds.minZ;
const smooth=(a:number,b:number,x:number)=>THREE.MathUtils.smoothstep(x,a,b);
let pixels:Uint8Array<ArrayBuffer>|undefined;

/** Single periodic-free mask for the real street grid and the actual curved
 * race ribbon. No overlapping mirror layers at intersections. */
export function cityReflectionPixels(){
  if(pixels)return pixels;
  pixels=bakedPixels('city','wet-mask',cityReflectionMaskSize*cityReflectionMaskSize*4);if(pixels)return pixels;
  const n=cityReflectionMaskSize,dx=width/n,dz=depth/n;
  const strengths=new Float32Array(n*n);
  const xDistance=Array.from({length:n},(_,i)=>Math.min(...cityStreetX.map(x=>Math.abs(x-cityBounds.minX-(i+.5)*dx))));
  const zDistance=Array.from({length:n},(_,j)=>Math.min(...cityStreetZ.map(z=>Math.abs(z-cityBounds.minZ-(j+.5)*dz))));
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const d=Math.min(xDistance[i],zDistance[j]);
    strengths[j*n+i]=1-smooth(cityHalfRoad-2.5,cityHalfRoad+.35,d);
  }
  // Rasterize the smooth corner ribbons locally, rather than doing a
  // road-sample search for every pixel of the whole city.
  const radius=cityHalfRoad+.4;
  for(const p of cityRoadSamples){
    const imin=Math.max(0,Math.floor((p.x-radius-cityBounds.minX)/dx)),imax=Math.min(n-1,Math.ceil((p.x+radius-cityBounds.minX)/dx));
    const jmin=Math.max(0,Math.floor((p.z-radius-cityBounds.minZ)/dz)),jmax=Math.min(n-1,Math.ceil((p.z+radius-cityBounds.minZ)/dz));
    for(let j=jmin;j<=jmax;j++)for(let i=imin;i<=imax;i++){
      const d=Math.hypot(cityBounds.minX+(i+.5)*dx-p.x,cityBounds.minZ+(j+.5)*dz-p.z);
      strengths[j*n+i]=Math.max(strengths[j*n+i],1-smooth(cityHalfRoad-2.5,radius,d));
    }
  }
  const data=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const index=j*n+i,x=cityBounds.minX+(i+.5)*dx,z=cityBounds.minZ+(j+.5)*dz;
    // A horizontal mirror is physically meaningful only on the flat asphalt.
    // Fade before the ramp slope; actual ramp geometry still occludes the plane.
    const ramp=Math.max(cityHeightAt(x,z),cityHeightAt(x+2,z),cityHeightAt(x-2,z),cityHeightAt(x,z+2),cityHeightAt(x,z-2));
    const edge=Math.min(i,j,n-1-i,n-1-j);
    const strength=strengths[index]*(1-smooth(.015,.14,ramp))*smooth(0,2,edge);
    const v=Math.round(255*strength);data.set([v,v,v,255],index*4);
  }
  pixels=data;return data;
}
export function cityReflectionMaskAt(x:number,z:number){
  const n=cityReflectionMaskSize,i=Math.floor((x-cityBounds.minX)/width*n),j=Math.floor((z-cityBounds.minZ)/depth*n);
  if(i<0||j<0||i>=n||j>=n)return 0;
  return cityReflectionPixels()[(j*n+i)*4]/255;
}
export function createCityReflectionSurface(){
  const n=cityReflectionMaskSize;
  const mask=new THREE.DataTexture(cityReflectionPixels(),n,n,THREE.RGBAFormat,THREE.UnsignedByteType);
  mask.name='Cidade Neon / flat wet street mask';mask.colorSpace=THREE.NoColorSpace;
  mask.minFilter=mask.magFilter=THREE.LinearFilter;mask.needsUpdate=true;
  const geometry=new THREE.PlaneGeometry(width,depth);
  geometry.translate((cityBounds.minX+cityBounds.maxX)/2,-(cityBounds.minZ+cityBounds.maxZ)/2,0);
  geometry.setAttribute('reflectStrength',new THREE.Float32BufferAttribute([1,1,1,1],1));
  geometry.computeBoundingSphere();
  return {geometry,mask,dispose(){geometry.dispose();mask.dispose();}};
}
