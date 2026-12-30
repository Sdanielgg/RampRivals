import * as THREE from 'three';
import { bakedSurfaceTile,bakedSurfaceAtlas } from './prebaked-textures';
import { periodicNoise,fractalNoise,textureSize } from './procedural-textures';
import { bindSurfaceAtlas,createSurfaceAtlas,packSurfaceAtlas,packSurfaceAtlasSteps,type SurfaceAtlas } from './surface-atlas';

export const cityTextureKinds=['wetAsphalt','paving','granite','brick','stone','panels','plaster','roadPaint','steel'] as const;
export type CityTextureKind=typeof cityTextureKinds[number];
const metres:Record<CityTextureKind,number>={wetAsphalt:4.8,paving:2.4,granite:2.4,brick:2.4,stone:4.8,panels:6,plaster:3.2,roadPaint:1.6,steel:.65};
const fract=(n:number)=>n-Math.floor(n);
const clamp=(n:number)=>THREE.MathUtils.clamp(n,0,1);
const smooth=(a:number,b:number,n:number)=>THREE.MathUtils.smoothstep(n,a,b);
const byte=(n:number)=>Math.round(255*clamp(n));

/** Periodic masonry joints: stagger the rows without introducing tile seams. */
function masonry(u:number,v:number,cols:number,rows:number,gap:number,seed:number){
  const y=fract(v)*rows,row=Math.floor(y),x=fract(u)*cols+(row%2)*.5,col=Math.floor(x);
  const fu=fract(x),fv=fract(y),edge=Math.min(fu,1-fu,fv,1-fv);
  const face=smooth(gap*.42,gap*1.3,edge);
  const block=periodicNoise((col+.5)/cols,(row+.5)/rows,cols,rows,seed);
  return {face,block,edge};
}

export function sampleCitySurface(kind:CityTextureKind,u:number,v:number){
  const seed=911+cityTextureKinds.indexOf(kind)*31;
  const coarse=fractalNoise(u,v,seed),grain=periodicNoise(u,v,64,64,seed+7);
  let color=.86,roughness=.82,height=.5;
  switch(kind){
    case 'wetAsphalt': {
      const damp=periodicNoise(u,v,6,6,seed+3),aggregate=periodicNoise(u,v,50,53,seed+5);
      // Subtle repairs and darker wet patches; micro aggregate still catches light.
      const seam=Math.abs(Math.sin(Math.PI*2*(v*2+periodicNoise(u,v,3,3,seed+12)*.15)));
      color=.69+coarse*.18+aggregate*.13-damp*.08-(1-smooth(.015,.065,seam))*.08;
      roughness=.33+damp*.30+aggregate*.10;height=.28+aggregate*.40+grain*.19;
      break;
    }
    case 'paving': {
      const m=masonry(u,v,4,4,.034,seed+12);
      color=THREE.MathUtils.lerp(.46,.79+m.block*.13+grain*.055,m.face);
      roughness=THREE.MathUtils.lerp(.97,.64+coarse*.18,m.face);height=.15+m.face*(.55+grain*.14);
      break;
    }
    case 'granite': {
      const m=masonry(u,v,4,2,.022,seed+12);
      color=THREE.MathUtils.lerp(.48,.78+coarse*.10+grain*.10,m.face);
      roughness=.76+grain*.19;height=.20+m.face*(.45+grain*.22);
      break;
    }
    case 'brick': {
      const m=masonry(u,v,8,12,.045,seed+12);
      color=THREE.MathUtils.lerp(.94,.63+m.block*.25+grain*.07,m.face);
      roughness=THREE.MathUtils.lerp(.96,.77+coarse*.12,m.face);height=.15+m.face*(.62+grain*.13);
      break;
    }
    case 'stone': {
      const m=masonry(u,v,4,6,.026,seed+12);
      color=THREE.MathUtils.lerp(.49,.69+m.block*.23+grain*.065,m.face);
      roughness=.76+coarse*.17;height=.18+m.face*(.51+grain*.18);
      break;
    }
    case 'panels': {
      const m=masonry(u,v,3,2,.022,seed+12);
      color=THREE.MathUtils.lerp(.43,.75+m.block*.18+grain*.025,m.face);
      roughness=THREE.MathUtils.lerp(.90,.45+coarse*.19,m.face);height=.26+m.face*.55+grain*.04;
      break;
    }
    case 'plaster': {
      const streak=periodicNoise(u,v,22,4,seed+17);
      color=.76+coarse*.16+grain*.065-streak*.085;
      roughness=.83+coarse*.12;height=.25+grain*.33+coarse*.15;
      break;
    }
    case 'roadPaint': {
      const chipped=smooth(.12,.27,periodicNoise(u,v,37,29,seed+8));
      color=.74+chipped*.20+grain*.05;roughness=.79+grain*.16;height=.35+grain*.16;
      break;
    }
    case 'steel': {
      const brush=periodicNoise(u,v,64,8,seed+9);
      color=.71+brush*.19+coarse*.06;roughness=.39+brush*.31;height=.30+brush*.22;
      break;
    }
  }
  return {color:clamp(color),roughness:clamp(roughness),height:clamp(height)};
}

export function citySurfacePixels(kind:CityTextureKind){
  const size=textureSize,length=size*size*4;
  const color=new Uint8Array(length),roughness=new Uint8Array(length),normal=new Uint8Array(length),height=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const s=sampleCitySurface(kind,(x+.5)/size,(y+.5)/size),i=(y*size+x)*4;
    color[i]=color[i+1]=color[i+2]=byte(s.color);color[i+3]=255;
    roughness[i]=roughness[i+1]=roughness[i+2]=byte(s.roughness);roughness[i+3]=255;height[y*size+x]=s.height;
  }
  const h=(x:number,y:number)=>height[((y+size)%size)*size+(x+size)%size];
  const relief=kind==='wetAsphalt'?.006:kind==='brick'||kind==='paving'||kind==='stone'?.014:kind==='panels'?.008:.0045;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const nx=(h(x-1,y)-h(x+1,y))*size*relief*.5,ny=(h(x,y-1)-h(x,y+1))*size*relief*.5;
    const d=1/Math.hypot(nx,ny,1),i=(y*size+x)*4;
    normal[i]=byte(nx*d*.5+.5);normal[i+1]=byte(ny*d*.5+.5);normal[i+2]=byte(d*.5+.5);normal[i+3]=255;
  }
  return {color,roughness,normal};
}

type Pixels=ReturnType<typeof citySurfacePixels>;
let cachedPixels:Pixels[]|undefined;
let packed:ReturnType<typeof packSurfaceAtlas>|undefined;
export function* prepareCitySurfaceTextures(useAtlas:boolean){
 if(useAtlas){packed??=bakedSurfaceAtlas('city');if(packed)return;}
 if(!cachedPixels){const values:Pixels[]=[];for(const kind of cityTextureKinds){yield 'A preparar texturas urbanas';values.push(bakedSurfaceTile('city',kind,textureSize)??citySurfacePixels(kind));}cachedPixels??=values;}
 if(useAtlas&&!packed)packed??=yield* packSurfaceAtlasSteps(cachedPixels);
}

/** World metre UVs for meshes, with the matching instance projection on the GPU. */
export function projectCityUV(geometry:THREE.BufferGeometry,tile:number){
  const p=geometry.getAttribute('position'),n=geometry.getAttribute('normal'),uv=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),nz=Math.abs(n.getZ(i));
    if(ny>=nx&&ny>=nz){uv[i*2]=x/tile;uv[i*2+1]=z/tile;}
    else if(nx>=nz){uv[i*2]=z/tile;uv[i*2+1]=y/tile;}
    else {uv[i*2]=x/tile;uv[i*2+1]=y/tile;}
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}
function instanceUV(material:THREE.MeshStandardMaterial,tile:number){
  const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.cityTextureMetres={value:tile};
    shader.vertexShader='uniform float cityTextureMetres;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 cityP=(instanceMatrix*vec4(position,1.0)).xyz;
        vec3 cityN=abs(mat3(instanceMatrix)*normal);
        vec2 cityUV=(cityN.y>=cityN.x&&cityN.y>=cityN.z?cityP.xz:(cityN.x>=cityN.z?cityP.zy:cityP.xy))/cityTextureMetres;
        #ifdef USE_MAP
          vMapUv=cityUV;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv=cityUV;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv=cityUV;
        #endif
      #endif
    `);
  };
  material.customProgramCacheKey=()=>key+'|city-metric-instance-uv';
}

export function createCitySurfaceMaps(useAtlas:boolean){
  if(useAtlas)packed??=bakedSurfaceAtlas('city');
  if(!useAtlas||!packed)cachedPixels??=cityTextureKinds.map(kind=>bakedSurfaceTile('city',kind,textureSize)??citySurfacePixels(kind));
  let atlas:SurfaceAtlas|undefined;
  const fallback=new Map<CityTextureKind,{color:THREE.DataTexture;roughness:THREE.DataTexture;normal:THREE.DataTexture}>();
  if(useAtlas){packed??=packSurfaceAtlas(cachedPixels!);atlas=createSurfaceAtlas(packed);atlas.texture.name='Cidade Neon / packed procedural surfaces';}
  function maps(kind:CityTextureKind){
    let result=fallback.get(kind);
    if(!result){
      const p=cachedPixels![cityTextureKinds.indexOf(kind)];
      const make=(key:keyof Pixels,space:THREE.ColorSpace)=>{
        const t=new THREE.DataTexture(p[key],textureSize,textureSize,THREE.RGBAFormat,THREE.UnsignedByteType);
        t.name='Cidade Neon / '+kind+' '+key;t.colorSpace=space;t.wrapS=t.wrapT=THREE.RepeatWrapping;
        t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;return t;
      };
      result={color:make('color',THREE.SRGBColorSpace),roughness:make('roughness',THREE.NoColorSpace),normal:make('normal',THREE.NoColorSpace)};
      fallback.set(kind,result);
    }
    return result;
  }
  function apply(mesh:THREE.Mesh,kind:CityTextureKind){
    projectCityUV(mesh.geometry,metres[kind]);
    mesh.userData.citySurface=kind;
    for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      if(!(material instanceof THREE.MeshStandardMaterial))continue;
      if(atlas)bindSurfaceAtlas(material,atlas,cityTextureKinds.indexOf(kind));
      else {const m=maps(kind);material.map=m.color;material.roughnessMap=m.roughness;material.normalMap=m.normal;}
      if(mesh instanceof THREE.InstancedMesh)instanceUV(material,metres[kind]);
      material.normalScale.setScalar(kind==='wetAsphalt'?.80:1);
      material.needsUpdate=true;
    }
  }
  return {apply,atlas,dispose(){atlas?.dispose();for(const m of fallback.values()){m.color.dispose();m.roughness.dispose();m.normal.dispose();}fallback.clear();}};
}
