import * as THREE from 'three';
import { finishLoading } from './loading-steps';

export const surfaceAtlasLayout={size:512,tile:128,padding:16,stride:160,columns:3,safeMip:4} as const;
type TilePixels={color:Uint8Array;roughness:Uint8Array;normal:Uint8Array};
type Mip={width:number;height:number;data:Uint8Array<ArrayBuffer>};
type AtlasTile={offset:THREE.Vector2;average:THREE.Vector4};

/** R=linear grayscale albedo, G=roughness, B/A=tangent normal X/Y.
 * Positive normal Z is reconstructed by the shader, keeping all nine
 * procedural surfaces in one sampler rather than 27 independent maps.
 */
export function packSurfaceAtlas(tiles:readonly TilePixels[]){return finishLoading(packSurfaceAtlasSteps(tiles));}
export function* packSurfaceAtlasSteps(tiles:readonly TilePixels[]){
  yield 'A organizar texturas';
  const {size,tile,padding,stride,columns,safeMip}=surfaceAtlasLayout;
  if(tiles.length!==9)throw new Error('Expected nine procedural surfaces');
  const linear=(v:number)=>Math.round(255*(((v/255+.055)/1.055)**2.4));
  let packed=tiles.map(t=>{
    const data=new Uint8Array(tile*tile*4);
    for(let i=0;i<data.length;i+=4){
      data[i]=t.color[i]<=10?Math.round(t.color[i]/12.92):linear(t.color[i]);
      data[i+1]=t.roughness[i+1];data[i+2]=t.normal[i];data[i+3]=t.normal[i+1];
    }
    return data;
  });
  const slots:AtlasTile[]=packed.map((data,i)=>{
    const sums=[0,0,0,0];
    for(let j=0;j<data.length;j++)sums[j%4]+=data[j];
    return {offset:new THREE.Vector2((i%columns*stride+padding)/size,(Math.floor(i/columns)*stride+padding)/size),
      average:new THREE.Vector4(...sums.map(sum=>sum/(tile*tile*255)) as [number,number,number,number])};
  });
  const mips:Mip[]=[];
  for(let level=0;level<=Math.log2(size);level++){
    yield 'A organizar texturas';
    const width=size>>level,data=new Uint8Array(width*width*4);
    if(level<=safeMip){
      const n=tile>>level,g=padding>>level,pitch=stride>>level;
      for(let i=0;i<packed.length;i++){
        yield 'A organizar texturas';
        const sx=i%columns*pitch,sy=Math.floor(i/columns)*pitch,src=packed[i];
        // Periodic gutters, including corners. Every mip is independently
        // downsampled before packing; filtering cannot mix adjacent materials.
        for(let y=-g;y<n+g;y++)for(let x=-g;x<n+g;x++){
          const from=(((y+n)%n)*n+(x+n)%n)*4;
          const to=((sy+g+y)*width+sx+g+x)*4;
          data[to]=src[from];data[to+1]=src[from+1];data[to+2]=src[from+2];data[to+3]=src[from+3];
        }
      }
      if(level<safeMip)packed=packed.map(src=>{
        const half=n>>1,dst=new Uint8Array(half*half*4);
        for(let y=0;y<half;y++)for(let x=0;x<half;x++){
          const i=(y*2*n+x*2)*4,j=(y*half+x)*4;
          for(let c=0;c<4;c++)dst[j+c]=Math.round((src[i+c]+src[i+4+c]+src[i+n*4+c]+src[i+(n+1)*4+c])*.25);
        }
        return dst;
      });
    }
    // Complete mip chain for WebGL. Beyond the safe mip the shader blends to
    // the individual tile average instead of sampling mixed materials.
    mips.push({width,height:width,data});
  }
  return {mips,slots};
}
export function createSurfaceAtlas(packed:ReturnType<typeof packSurfaceAtlas>){
  const first=packed.mips[0];
  const texture=new THREE.DataTexture(first.data,first.width,first.height,THREE.RGBAFormat,THREE.UnsignedByteType);
  texture.name='Procedural / packed surface atlas';
  texture.colorSpace=THREE.NoColorSpace;texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;
  texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=false;texture.mipmaps=packed.mips;texture.anisotropy=4;texture.needsUpdate=true;
  return {texture,slots:packed.slots,dispose(){texture.dispose();}};
}
export type SurfaceAtlas=ReturnType<typeof createSurfaceAtlas>;

const bindings=new WeakMap<THREE.MeshStandardMaterial,AtlasTile>();
/** Retain original, unwrapped material UVs for the tangent basis. Only the
 * packed sample uses fract; explicit derivatives avoid seams between repeats.
 */
export function bindSurfaceAtlas(material:THREE.MeshStandardMaterial,atlas:SurfaceAtlas,index:number){
  const slot=atlas.slots[index];
  material.map=atlas.texture;
  // Keep the stock PBR defines and varyings, but replace their three samples
  // with a single packed texel. Unused sampler uniforms are eliminated by GL.
  material.roughnessMap=atlas.texture;material.normalMap=atlas.texture;
  const existing=bindings.get(material);
  if(existing){existing.offset.copy(slot.offset);existing.average.copy(slot.average);return;}
  const binding={offset:slot.offset.clone(),average:slot.average.clone()};bindings.set(material,binding);
  const previous=material.onBeforeCompile,previousKey=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.surfaceAtlasOffset={value:binding.offset};
    shader.uniforms.surfaceAtlasAverage={value:binding.average};
    shader.fragmentShader='uniform vec2 surfaceAtlasOffset;\nuniform vec4 surfaceAtlasAverage;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
#ifdef USE_MAP
  vec2 atlasDx=dFdx(vMapUv)*0.25;
  vec2 atlasDy=dFdy(vMapUv)*0.25;
  float atlasFootprint=max(length(atlasDx),length(atlasDy))*512.0;
  float atlasClamp=min(1.0,12.0/max(atlasFootprint,0.0001));
  vec4 surfaceTexel=textureGrad(map,surfaceAtlasOffset+fract(vMapUv)*0.25,atlasDx*atlasClamp,atlasDy*atlasClamp);
  surfaceTexel=mix(surfaceTexel,surfaceAtlasAverage,smoothstep(12.0,32.0,atlasFootprint));
  diffuseColor.rgb*=surfaceTexel.r;
#endif
`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
float roughnessFactor=roughness;
#ifdef USE_ROUGHNESSMAP
  roughnessFactor*=surfaceTexel.g;
#endif
`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec2 atlasXY=surfaceTexel.ba*2.0-1.0;
  vec3 mapN=vec3(atlasXY,sqrt(max(0.0,1.0-dot(atlasXY,atlasXY))));
  mapN.xy*=normalScale;
  normal=normalize(tbn*mapN);
#endif
`);
  };
  material.customProgramCacheKey=()=>previousKey+'|ramp-packed-surface-v1';
  material.needsUpdate=true;
}
