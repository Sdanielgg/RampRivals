import * as THREE from 'three';
import { stuntSamples, stuntPointAt, stuntLength, clearOfStuntRoute } from './stunt-course';
import { PaintedMesh, seededRandom } from './visual-theme';
import { displaceBrush, displacementNoise } from './noise-displacement';
import { createInstancedBatch, type StaticInstance } from './gpu-instancing';
import { textureMesh, type ProceduralTextures, type TextureKind } from './procedural-textures';
import { treeSpecies,treeDimensions,type TreeSpecies } from './tree-geometry';
import { createTreeLODSteps } from './tree-lod';
import { finishLoading } from './loading-steps';
import { addStuntVegetationSteps } from './stunt-vegetation';
import type { AdaptiveLodTier } from './adaptive-lod';
import { takePreparedMeadow } from './prebaked-geometry';

export const stuntGroundGrid = { size: 1440, divisions: 144, centerX: 650 } as const;

function distanceFromCourse(x: number, z: number) {
  let nearest = Infinity;
  for (const p of stuntSamples) nearest = Math.min(nearest, (x - p.x) ** 2 + (z - p.z) ** 2);
  return Math.sqrt(nearest);
}

/** Coherent vertex displacement in meadow areas; zero within the playable corridor. */
function rawStuntMeadowHeight(x: number, z: number) {
  const distance=distanceFromCourse(x,z);
  const envelope = THREE.MathUtils.smoothstep(distance, 32, 70);
  const hills = .5 + .5 * displacementNoise(x * .033, 0, z * .033, 419);
  const detail = .5 + .5 * displacementNoise(x * .12, 0, z * .12, 503);
  const foothills=THREE.MathUtils.smoothstep(distance,95,260)*(6+11*(.5+.5*displacementNoise(x*.018,0,z*.018,834)));
  return -.025 + envelope * (hills * 2.2 + detail * .55) + foothills;
}

let meadowSamples:Float64Array|undefined;
const meadowStep=stuntGroundGrid.size/stuntGroundGrid.divisions,meadowCount=stuntGroundGrid.divisions+1;
const meadowMinX=stuntGroundGrid.centerX-stuntGroundGrid.size/2,meadowMinZ=-stuntGroundGrid.size/2;
export function getStuntMeadowSamples(){
 if(!meadowSamples){
  const baked=takePreparedMeadow();meadowSamples=baked??new Float64Array(meadowCount*meadowCount);
  if(!baked)for(let i=0;i<meadowCount;i++)for(let j=0;j<meadowCount;j++)meadowSamples[i*meadowCount+j]=rawStuntMeadowHeight(meadowMinX+i*meadowStep,meadowMinZ+j*meadowStep);
 }
 return meadowSamples;
}
export function stuntMeadowHeight(x:number,z:number){
 const i=(x-meadowMinX)/meadowStep,j=(z-meadowMinZ)/meadowStep;
 if(meadowSamples&&Number.isInteger(i)&&Number.isInteger(j)&&i>=0&&j>=0&&i<meadowCount&&j<meadowCount)return meadowSamples[i*meadowCount+j];
 return rawStuntMeadowHeight(x,z);
}

/** Match the exact triangles of the decorative ground grid for planted scenery. */
export function stuntMeadowSurface(x: number, z: number) {
  const step = stuntGroundGrid.size / stuntGroundGrid.divisions;
  const minX = stuntGroundGrid.centerX - stuntGroundGrid.size / 2;
  const minZ = -stuntGroundGrid.size / 2;
  const px = (x - minX) / step, pz = (z - minZ) / step;
  const ix = Math.floor(px), iz = Math.floor(pz);
  const u = px - ix, v = pz - iz;
  const x0 = minX + ix * step, z0 = minZ + iz * step;
  const a = stuntMeadowHeight(x0, z0), b = stuntMeadowHeight(x0 + step, z0);
  const c = stuntMeadowHeight(x0, z0 + step), d = stuntMeadowHeight(x0 + step, z0 + step);
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

type Mountain = number[];
export function addStuntLandscape(group: THREE.Group, textures: ProceduralTextures, instanced: boolean, mountains: Mountain[], mobile=false) {return finishLoading(addStuntLandscapeSteps(group,textures,instanced,mountains,mobile));}
export function* addStuntLandscapeSteps(group: THREE.Group, textures: ProceduralTextures, instanced: boolean, mountains: Mountain[], mobile=false) {
  const random = seededRandom(9402);
  const occupied: { x: number; z: number; radius: number }[] = [];
  const clear = (x: number, z: number, radius: number) =>
    clearOfStuntRoute(x, z, 15.5 + radius) &&
    !mountains.some(m => Math.hypot(x - m[0], z - m[1]) < m[2] + radius) &&
    !occupied.some(p => Math.hypot(x - p.x, z - p.z) < radius + p.radius);
  function batch(name: string, geometry: THREE.BufferGeometry, items: StaticInstance[], kind: TextureKind, size: number) {
    if (!items.length) { geometry.dispose(); return; }
    let mesh: THREE.Mesh;
    if (instanced) mesh = createInstancedBatch(name, geometry, items, .94);
    else {
      const painted = new PaintedMesh();
      items.forEach(item => painted.primitive(geometry, item.position, item.scale, item.color, item.yaw));
      geometry.dispose(); mesh = painted.mesh(name);
    }
    mesh.castShadow = true; mesh.receiveShadow = true;
    textureMesh(mesh, textures, kind, size);
    group.add(mesh);
  }
  const trees:Record<TreeSpecies,StaticInstance[]>={pine:[],oak:[],birch:[],poplar:[]};
  const scrub: StaticInstance[] = [];
  const granite: StaticInstance[] = [], slate: StaticInstance[] = [], sandstone: StaticInstance[] = [];
  const greens = ['#486b3e', '#60834a', '#729450', '#3d694b', '#758b49'];
  const choice = <T>(values: T[]) => values[Math.floor(random() * values.length)];
  const put = (items: StaticInstance[], x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, color: string) =>
    items.push({ position: [x, y, z], scale: [sx, sy, sz], yaw, color });
  function tree(x: number, z: number, type: number) {
    const species=treeSpecies[type], dimensions=treeDimensions[species];
    const h=dimensions.min+random()*(dimensions.max-dimensions.min),yaw=random()*Math.PI*2;
    const radius=h*dimensions.radius;
    if(!clear(x,z,radius))return;
    occupied.push({x,z,radius});
    const base=stuntMeadowSurface(x,z)-.13;
    put(trees[species],x,base,z,h*(.90+random()*.10),h,h*(.88+random()*.12),yaw,choice(['#f1f3df','#e3ebd5','#e7eedf','#f4f4e9','#dce5ce']));
  }
  // Alternate roadside groves and open views. Landmarks change between straights.
  for(let s=20;s<stuntLength;s+=23){
    yield 'A distribuir árvores';
    const p=stuntPointAt(s);
    for(const side of [-1,1]){
      if(random()<.22)continue;
      const d=(22+random()*15)*side;
      tree(p.x+p.nx*d,p.z+p.nz*d,Math.floor(s/175+random()*2)%4);
    }
  }
  for(let i=0;i<800&&occupied.length<202;i++){
    if(i%32===0)yield 'A distribuir árvores';
    const x=385+random()*530,z=-282+random()*564;
    tree(x,z,Math.floor(random()*4));
  }
  // A low rocky verge in several locations. Larger rocks sit well outside the racing line.
  function rock(x:number,z:number,r:number,type:number){
    if(!clear(x,z,r*1.35))return;
    occupied.push({x,z,radius:r*1.35});
    const y=stuntMeadowSurface(x,z), yaw=random()*Math.PI*2;
    if(type===0)put(granite,x,y+r*.25,z,r,r*.75,r*.79,yaw,choice(['#89918e','#a6a59b','#788682']));
    else if(type===1)put(slate,x,y+r*.45,z,r*.63,r*1.15,r*.65,yaw,choice(['#626c73','#798990','#737e80']));
    else put(sandstone,x,y+r*.15,z,r*1.25,r*.49,r*.83,yaw,choice(['#b9a489','#a38b73','#92826d']));
  }
  for(let s=32;s<stuntLength;s+=27){
    const p=stuntPointAt(s), side=random()<.5?-1:1;
    const d=(17.8+random()*8)*side;
    rock(p.x+p.nx*d,p.z+p.nz*d,1.1+random()*1.7,Math.floor(random()*3));
  }
  for(let i=0;i<180;i++){
    const x=385+random()*530,z=-282+random()*564;
    if(random()<.47) rock(x,z,.65+random()*2.2,Math.floor(random()*3));
    else if(clear(x,z,1.1)){
      const radius=.45+random()*.8;occupied.push({x,z,radius});
      put(scrub,x,stuntMeadowSurface(x,z)+radius*.25,z,radius,radius*.58,radius,random()*6.28,choice(greens));
    }
  }
  const updateTrees=yield* createTreeLODSteps(group,textures,instanced,trees,'summer',mobile);
  batch('Matos baixos',displaceBrush(new THREE.IcosahedronGeometry(1,0),.24,620),scrub,'foliage',1.2);
  batch('Blocos de granito',displaceBrush(new THREE.IcosahedronGeometry(1,1),.32,905),granite,'stone',1.6);
  batch('Lajes de xisto',displaceBrush(new THREE.DodecahedronGeometry(1,0),.26,918),slate,'stone',1.6);
  batch('Arenito erodido',displaceBrush(new THREE.IcosahedronGeometry(1,1),.38,967),sandstone,'stone',1.5);
  const updateVegetation=yield* addStuntVegetationSteps(group,textures,instanced,mountains,occupied,stuntMeadowSurface,mobile);
  return (position:THREE.Vector3,reduced:boolean,quality:AdaptiveLodTier=0)=>{updateTrees(position,reduced,quality);updateVegetation(position,reduced,quality);};
}

