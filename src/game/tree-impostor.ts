import * as THREE from 'three';
import { bakedTreeImpostor } from './prebaked-textures';
import { finishLoading } from './loading-steps';
import { createInstancedBatch,type StaticInstance } from './gpu-instancing';

export const impostorAtlas={tile:128,columns:4,rows:2,views:8,padding:5} as const;
type Atlas={pixels:Uint8Array<ArrayBuffer>;radius:number;bottom:number;top:number};
const cached=new Map<string,Atlas>();
const light=new THREE.Vector3(-15,8,-40).normalize();
const linearToByte=(v:number)=>Math.round(255*THREE.MathUtils.clamp(v<=.0031308?v*12.92:1.055*Math.pow(v,1/2.4)-.055,0,1));

/** Orthographic colour/depth bake of the actual procedural wood and leaf meshes.
 * Independent images for eight angles; no external image, canvas or GPU readback.
 */
export function bakeImpostor(key:string,geometries:THREE.BufferGeometry[]):Atlas{return finishLoading(bakeImpostorSteps(key,geometries));}
export function* bakeImpostorSteps(key:string,geometries:THREE.BufferGeometry[]){
  const existing=cached.get(key);if(existing)return existing;
  const {tile,columns,rows,views,padding}=impostorAtlas,width=tile*columns;
  const baked=bakedTreeImpostor(key,width*tile*rows*4);if(baked){cached.set(key,baked);return baked;}
  const pixels=new Uint8Array(width*tile*rows*4);
  let radius=0,bottom=0,top=0;
  for(const geo of geometries){
    const p=geo.getAttribute('position');
    for(let i=0;i<p.count;i++){
      radius=Math.max(radius,Math.hypot(p.getX(i),p.getZ(i)));
      bottom=Math.min(bottom,p.getY(i));top=Math.max(top,p.getY(i));
    }
  }
  radius*=tile/(tile-2*padding);const vertical=(top-bottom)*padding/(tile-2*padding);bottom-=vertical;top+=vertical;
  interface Vertex { x:number;y:number;depth:number;r:number;g:number;b:number }
  const edge=(a:Vertex,b:Vertex,x:number,y:number)=>(b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x);
  for(let view=0;view<views;view++){
    yield 'A preparar árvores distantes';
    const angle=view*Math.PI*2/views,sin=Math.sin(angle),cos=Math.cos(angle);
    const depth=new Float32Array(tile*tile).fill(-Infinity);
    const offsetX=(view%columns)*tile,offsetY=Math.floor(view/columns)*tile;
    for(const geo of geometries){
      const p=geo.getAttribute('position'),n=geo.getAttribute('normal'),c=geo.getAttribute('color'),index=geo.index;
      const vertices:Vertex[]=[];
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
        const ny=n?.getY(i)??1,direct=Math.max(0,(n?.getX(i)??0)*light.x+ny*light.y+(n?.getZ(i)??0)*light.z);
        const noise=.96+.07*Math.sin(x*71.3+y*93.7+z*109.3);
        const shade=(.48+.65*direct+.20*Math.max(0,ny))*noise;
        vertices.push({x:((x*cos-z*sin)/(radius*2)+.5)*tile,y:(y-bottom)/(top-bottom)*tile,depth:x*sin+z*cos,
          r:(c?.getX(i)??.28)*shade,g:(c?.getY(i)??.40)*shade,b:(c?.getZ(i)??.18)*shade});
      }
      for(let t=0;t+2<(index?.count??p.count);t+=3){
        if(t%768===0)yield 'A preparar árvores distantes';
        const a=vertices[index?index.getX(t):t],b=vertices[index?index.getX(t+1):t+1],c=vertices[index?index.getX(t+2):t+2];
        const area=edge(a,b,c.x,c.y);if(Math.abs(area)<1e-6)continue;
        const x0=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))),x1=Math.min(tile-1,Math.ceil(Math.max(a.x,b.x,c.x)));
        const y0=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))),y1=Math.min(tile-1,Math.ceil(Math.max(a.y,b.y,c.y)));
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const wa=edge(b,c,x+.5,y+.5)/area,wb=edge(c,a,x+.5,y+.5)/area,wc=1-wa-wb;
          if(wa<0||wb<0||wc<0)continue;
          const d=wa*a.depth+wb*b.depth+wc*c.depth,i=y*tile+x;if(d<=depth[i])continue;
          depth[i]=d;const k=((offsetY+y)*width+offsetX+x)*4;
          pixels[k]=linearToByte(wa*a.r+wb*b.r+wc*c.r);
          pixels[k+1]=linearToByte(wa*a.g+wb*b.g+wc*c.g);
          pixels[k+2]=linearToByte(wa*a.b+wb*b.b+wc*c.b);pixels[k+3]=255;
        }
      }
    }
    // Colour dilation keeps alpha-cutout edges from acquiring a black fringe
    // under bilinear filtering. Alpha stays zero outside the original silhouette.
    for(let y=1;y<tile-1;y++)for(let x=1;x<tile-1;x++){
      const i=y*tile+x;if(depth[i]!==-Infinity)continue;
      for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]){
        if(depth[(y+dy)*tile+x+dx]===-Infinity)continue;
        const from=((offsetY+y+dy)*width+offsetX+x+dx)*4,to=((offsetY+y)*width+offsetX+x)*4;
        pixels[to]=pixels[from];pixels[to+1]=pixels[from+1];pixels[to+2]=pixels[from+2];break;
      }
    }
  }
  const atlas={pixels,radius,bottom,top};cached.set(key,atlas);return atlas;
}

// Per-render-camera orientation. The mirror's actual cameraPosition is used
// as well as the main camera's, so the impostor is not a fixed flat cutout.
export function billboardVertexShader(shader:string){
  return shader.replace('#include <project_vertex>',`
#ifdef USE_INSTANCING
  vec3 billboardCenter = (modelMatrix * instanceMatrix[3]).xyz;
  vec3 billboardX = (modelMatrix * instanceMatrix[0]).xyz;
  vec3 billboardY = (modelMatrix * instanceMatrix[1]).xyz;
  vec3 billboardZ = (modelMatrix * instanceMatrix[2]).xyz;
  vec3 billboardDirection = cameraPosition - billboardCenter;
  billboardDirection.y = 0.0;
  float billboardDistance = length(billboardDirection);
  billboardDirection = billboardDistance > 0.0001 ? billboardDirection / billboardDistance : vec3(0.0,0.0,1.0);
  vec3 billboardRight = vec3(billboardDirection.z,0.0,-billboardDirection.x);
  float horizontalScale=max(length(billboardX),length(billboardZ));
  vec3 billboardWorld=billboardCenter + billboardRight * transformed.x * horizontalScale + vec3(0.0,transformed.y*length(billboardY),0.0);
  vec4 mvPosition=viewMatrix*vec4(billboardWorld,1.0);
  gl_Position=projectionMatrix*mvPosition;
  #ifdef USE_MAP
    float billboardAngle=atan(dot(billboardDirection,normalize(billboardX)),dot(billboardDirection,normalize(billboardZ)));
    float billboardView=mod(floor(billboardAngle*1.273239545+0.5)+8.0,8.0);
    vMapUv=(vMapUv+vec2(mod(billboardView,4.0),floor(billboardView/4.0)))/vec2(4.0,2.0);
  #endif
#else
  #include <project_vertex>
#endif
`);
}

export function createImpostorBatch(name:string,key:string,geometries:THREE.BufferGeometry[],items:StaticInstance[]){return finishLoading(createImpostorBatchSteps(name,key,geometries,items));}
export function* createImpostorBatchSteps(name:string,key:string,geometries:THREE.BufferGeometry[],items:StaticInstance[]){
  const atlas=yield* bakeImpostorSteps(key,geometries);
  const texture=new THREE.DataTexture(atlas.pixels,impostorAtlas.tile*impostorAtlas.columns,impostorAtlas.tile*impostorAtlas.rows,THREE.RGBAFormat,THREE.UnsignedByteType);
  texture.name='Impostor / '+key;texture.colorSpace=THREE.SRGBColorSpace;
  texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;
  const geometry=new THREE.PlaneGeometry(atlas.radius*2,atlas.top-atlas.bottom);
  geometry.translate(0,(atlas.top+atlas.bottom)/2,0);
  // Bounding volumes must enclose EVERY possible axial orientation for
  // frustum/occlusion culling, not only the unrotated two triangles.
  geometry.boundingBox=new THREE.Box3(new THREE.Vector3(-atlas.radius,atlas.bottom,-atlas.radius),new THREE.Vector3(atlas.radius,atlas.top,atlas.radius));
  geometry.boundingSphere=geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  const mesh:THREE.InstancedMesh=createInstancedBatch(name,geometry,items);
  (mesh.material as THREE.Material).dispose();
  const material=new THREE.MeshBasicMaterial({map:texture,alphaTest:.38,side:THREE.FrontSide,depthWrite:true});
  material.userData.treeImpostor=true;
  material.onBeforeCompile=shader=>{shader.vertexShader=billboardVertexShader(shader.vertexShader);};
  material.customProgramCacheKey=()=> 'ramp-tree-impostor';
  material.addEventListener('dispose',()=>texture.dispose());
  mesh.material=material;mesh.castShadow=false;mesh.receiveShadow=false;mesh.userData.treeLOD='impostor';
  mesh.userData.treeCount=items.length;
  return mesh;
}
