import * as THREE from 'three';
import { bakedSurfaceTile,bakedSurfaceAtlas } from './prebaked-textures';
import { periodicNoise, fractalNoise, projectUV, textureSize } from './procedural-textures';
import { bindSurfaceAtlas, createSurfaceAtlas, packSurfaceAtlas,packSurfaceAtlasSteps, type SurfaceAtlas } from './surface-atlas';

// One small PBR atlas shared by Vale Dourado and Circuito Lunar. The terrain
// retains its vertex colours for regional variation (and its exact collision mesh).
export const courseSurfaceKinds = ['autumnSoil','stratifiedRock','gravel','dryAsphalt','weatheredConcrete','weatheredSteel','regolith','lunarBasalt','wornPaint'] as const;
export type CourseSurfaceKind = typeof courseSurfaceKinds[number];

const clamp = (n: number) => THREE.MathUtils.clamp(n, 0, 1);
const smooth = (a: number,b: number,n: number) => THREE.MathUtils.smoothstep(n,a,b);
const byte = (n: number) => Math.round(clamp(n)*255);
const metres: Record<CourseSurfaceKind,number> = {
  autumnSoil: 5.5, stratifiedRock: 5.8, gravel: 2.2, dryAsphalt: 2.8,
  weatheredConcrete: 3.4, weatheredSteel: 1.8, regolith: 3.6, lunarBasalt: 2.7, wornPaint: 1.2,
};
const relief: Record<CourseSurfaceKind,number> = {
  autumnSoil: .016, stratifiedRock: .018, gravel: .022, dryAsphalt: .009,
  weatheredConcrete: .014, weatheredSteel: .006, regolith: .018, lunarBasalt: .027, wornPaint: .005,
};

/** Periodic, correlated colour, micro-height and roughness. All noise is
 * evaluated at load time, never per fragment or per frame. */
export function sampleCourseSurface(kind: CourseSurfaceKind,u: number,v: number){
  const seed = 937+courseSurfaceKinds.indexOf(kind)*57;
  const coarse=fractalNoise(u,v,seed), grain=periodicNoise(u,v,64,64,seed+7);
  const mid=periodicNoise(u,v,24,24,seed+13);
  const pores=1-smooth(.10,.25,periodicNoise(u,v,86,86,seed+17));
  let color=.92,roughness=.92,height=.5;
  switch(kind){
    case 'autumnSoil': {
      const leaf=smooth(.56,.78,periodicNoise(u+coarse*.06,v,26,13,seed+19));
      const clumps=periodicNoise(u,v,10,12,seed+21);
      color=.70+.14*coarse+.10*clumps+.065*grain+.075*leaf-.09*pores;
      height=.28+.30*clumps+.18*grain+.12*leaf-.13*pores;
      roughness=.87+.12*clumps;break;
    }
    case 'stratifiedRock': {
      const layers=periodicNoise(u+coarse*.14,v+coarse*.22,5,16,seed+21)*2-1;
      const seam=(1-smooth(.025,.16,Math.abs(layers)))*smooth(.3,.7,coarse);
      color=.77+.14*coarse+.07*grain+.045*layers-.09*seam;
      height=.48+.14*layers+.14*mid+.10*grain-.12*seam;
      roughness=.79+.17*mid+.05*seam;break;
    }
    case 'gravel': {
      const chip=smooth(.45,.79,periodicNoise(u+coarse*.04,v,37,48,seed+20));
      color=.68+.15*coarse+.17*chip+.08*grain-.13*pores;
      height=.28+.47*chip+.11*grain-.17*pores;
      roughness=.86+.13*mid;break;
    }
    case 'dryAsphalt': {
      const aggregate=smooth(.42,.81,mid*.42+grain*.58);
      const cracks=(1-smooth(.03,.095,Math.abs(mid-.48)))*smooth(.48,.75,coarse);
      const stain=periodicNoise(u,v,5,5,seed+32);
      color=.82+.055*stain+.10*aggregate+.04*grain-.10*pores-.04*cracks;
      height=.38+.25*aggregate+.10*grain-.15*pores-.08*cracks;
      roughness=.77+.20*aggregate+.025*pores;break;
    }
    case 'weatheredConcrete': {
      const streak=periodicNoise(u,v,28,5,seed+30);
      const joint=1-smooth(.008,.025,Math.abs(Math.sin(2*Math.PI*(v*2+coarse*.014))));
      color=.80+.12*coarse+.05*grain-.08*streak-.12*pores-.13*joint;
      height=.52+.14*grain+.12*mid-.19*pores-.20*joint;
      roughness=.79+.16*streak+.04*pores;break;
    }
    case 'weatheredSteel': {
      const brush=periodicNoise(u,v,10,80,seed+31);
      const oxidation=smooth(.48,.74,periodicNoise(u+mid*.025,v,8,12,seed+29));
      color=.81+.11*brush+.06*grain-.21*oxidation;
      height=.42+.17*brush+.07*grain+.11*oxidation;
      roughness=.46+.22*brush+.24*oxidation;break;
    }
    case 'regolith': {
      const dust=periodicNoise(u,v,12,12,seed+42);
      const fragments=smooth(.53,.82,periodicNoise(u+coarse*.05,v-coarse*.03,46,46,seed+45));
      const pitting=1-smooth(.16,.34,periodicNoise(u,v,19,23,seed+48));
      color=.72+.14*coarse+.08*dust+.12*fragments+.07*grain-.095*pitting-.04*pores;
      height=.36+.14*dust+.30*fragments+.13*grain-.20*pitting-.10*pores;
      roughness=.9+.1*dust;break;
    }
    case 'lunarBasalt': {
      const fractures=1-smooth(.015,.095,Math.abs(Math.sin(2*Math.PI*(u*3+v*5+coarse*1.8+mid*.15))));
      const inclusions=smooth(.62,.85,periodicNoise(u,v,39,39,seed+50));
      color=.66+.16*coarse+.12*grain+.12*inclusions-.19*fractures-.10*pores;
      height=.43+.19*mid+.15*grain+.11*inclusions-.29*fractures-.17*pores;
      roughness=.82+.14*coarse+.035*fractures;break;
    }
    case 'wornPaint': {
      const chip=smooth(.10,.30,periodicNoise(u,v,55,33,seed+55));
      color=.74+.22*chip+.035*grain-.04*pores;
      height=.35+.15*chip+.04*grain;
      roughness=.78+.18*mid;break;
    }
  }
  return {color:clamp(color),roughness:clamp(roughness),height:clamp(height)};
}

export function courseSurfacePixels(kind: CourseSurfaceKind){
  const size=textureSize,length=size*size*4;
  const color=new Uint8Array(length),roughness=new Uint8Array(length),normal=new Uint8Array(length);
  const height=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const s=sampleCourseSurface(kind,(x+.5)/size,(y+.5)/size),i=(y*size+x)*4;
    color[i]=color[i+1]=color[i+2]=byte(s.color);color[i+3]=255;
    roughness[i]=roughness[i+1]=roughness[i+2]=byte(s.roughness);roughness[i+3]=255;
    height[y*size+x]=s.height;
  }
  const h=(x:number,y:number)=>height[((y+size)%size)*size+(x+size)%size];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const dx=(h(x-1,y)-h(x+1,y))*size*relief[kind]*.5;
    const dy=(h(x,y-1)-h(x,y+1))*size*relief[kind]*.5;
    const n=1/Math.hypot(dx,dy,1),i=(y*size+x)*4;
    normal[i]=byte(dx*n*.5+.5);normal[i+1]=byte(dy*n*.5+.5);normal[i+2]=byte(n*.5+.5);normal[i+3]=255;
  }
  return {color,roughness,normal};
}

type Pixels=ReturnType<typeof courseSurfacePixels>;
let cachedPixels: Pixels[]|undefined;
let packed: ReturnType<typeof packSurfaceAtlas>|undefined;
export function* prepareCourseSurfaceTextures(useAtlas:boolean){
 if(useAtlas){packed??=bakedSurfaceAtlas('course');if(packed)return;}
 if(!cachedPixels){const values:Pixels[]=[];for(const kind of courseSurfaceKinds){yield 'A preparar texturas do mapa';values.push(bakedSurfaceTile('course',kind,textureSize)??courseSurfacePixels(kind));}cachedPixels??=values;}
 if(useAtlas&&!packed)packed??=yield* packSurfaceAtlasSteps(cachedPixels);
}

// Instanced beams and rocks have nonuniform scales. A metric projection in
// the vertex shader prevents a long bridge beam stretching one tiny tile.
function instanceProjection(material:THREE.MeshStandardMaterial,tile:number){
  const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.courseTextureMetres={value:tile};
    shader.vertexShader='uniform float courseTextureMetres;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 surfaceP=(instanceMatrix*vec4(position,1.0)).xyz;
        mat3 basis=mat3(instanceMatrix);
        vec3 surfaceN=abs(basis*(normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]))));
        vec2 surfaceUV=(surfaceN.y>=surfaceN.x&&surfaceN.y>=surfaceN.z?surfaceP.xz:(surfaceN.x>=surfaceN.z?surfaceP.zy:surfaceP.xy))/courseTextureMetres;
        #ifdef USE_MAP
          vMapUv=surfaceUV;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv=surfaceUV;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv=surfaceUV;
        #endif
      #endif
    `);
  };
  material.customProgramCacheKey=()=>key+'|course-metric-uv-v1';
}

export function createCourseSurfaceMaps(useAtlas:boolean){
  if(useAtlas)packed??=bakedSurfaceAtlas('course');
  if(!useAtlas||!packed)cachedPixels??=courseSurfaceKinds.map(kind=>bakedSurfaceTile('course',kind,textureSize)??courseSurfacePixels(kind));
  let atlas:SurfaceAtlas|undefined;
  const fallback=new Map<CourseSurfaceKind,{color:THREE.DataTexture;roughness:THREE.DataTexture;normal:THREE.DataTexture}>();
  if(useAtlas){
    packed??=packSurfaceAtlas(cachedPixels!);
    atlas=createSurfaceAtlas(packed);atlas.texture.name='Vale Dourado / Circuito Lunar - packed surfaces';
  }
  const applied=new WeakMap<THREE.MeshStandardMaterial,CourseSurfaceKind>();
  const projected=new WeakSet<THREE.MeshStandardMaterial>();
  function maps(kind:CourseSurfaceKind){
    let result=fallback.get(kind);
    if(!result){
      const p=cachedPixels![courseSurfaceKinds.indexOf(kind)];
      const make=(key:keyof Pixels,space:THREE.ColorSpace)=>{
        const t=new THREE.DataTexture(p[key],textureSize,textureSize,THREE.RGBAFormat,THREE.UnsignedByteType);
        t.name='Course procedural / '+kind+' '+key;t.colorSpace=space;t.wrapS=t.wrapT=THREE.RepeatWrapping;
        t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
      };
      result={color:make('color',THREE.SRGBColorSpace),roughness:make('roughness',THREE.NoColorSpace),normal:make('normal',THREE.NoColorSpace)};
      fallback.set(kind,result);
    }
    return result;
  }
  function apply(mesh:THREE.Mesh,kind:CourseSurfaceKind,projection:'ground'|'box'='box',tile=metres[kind]){
    projectUV(mesh.geometry,tile,projection);
    mesh.userData.courseSurface=kind;
    for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      if(!(material instanceof THREE.MeshStandardMaterial))continue;
      if(mesh instanceof THREE.InstancedMesh&&!projected.has(material)){
        instanceProjection(material,tile);projected.add(material);material.needsUpdate=true;
      }
      if(applied.get(material)===kind)continue;
      if(atlas)bindSurfaceAtlas(material,atlas,courseSurfaceKinds.indexOf(kind));
      else {const m=maps(kind);material.map=m.color;material.roughnessMap=m.roughness;material.normalMap=m.normal;}
      material.normalScale.setScalar(kind==='regolith'?.9:kind==='wornPaint'?.65:1);
      material.needsUpdate=true;applied.set(material,kind);
    }
  }
  return {apply,atlas,dispose(){
    atlas?.dispose();for(const m of fallback.values()){m.color.dispose();m.roughness.dispose();m.normal.dispose();}fallback.clear();
  }};
}
export type CourseSurfaceMaps=ReturnType<typeof createCourseSurfaceMaps>;
