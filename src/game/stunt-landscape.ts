import * as THREE from 'three';
import { stuntSamples, stuntPointAt, stuntLength, clearOfStuntRoute } from './stunt-course';
import { PaintedMesh, seededRandom } from './visual-theme';
import { displaceBrush, displacementNoise } from './noise-displacement';
import { createInstancedBatch, type StaticInstance } from './gpu-instancing';
import { textureMesh, type ProceduralTextures, type TextureKind } from './procedural-textures';

export const stuntGroundGrid = { size: 1120, divisions: 112, centerX: 650 } as const;

function distanceFromCourse(x: number, z: number) {
  let nearest = Infinity;
  for (const p of stuntSamples) nearest = Math.min(nearest, (x - p.x) ** 2 + (z - p.z) ** 2);
  return Math.sqrt(nearest);
}

/** Coherent vertex displacement in meadow areas; zero within the playable corridor. */
export function stuntMeadowHeight(x: number, z: number) {
  const envelope = THREE.MathUtils.smoothstep(distanceFromCourse(x, z), 32, 70);
  const hills = .5 + .5 * displacementNoise(x * .033, 0, z * .033, 419);
  const detail = .5 + .5 * displacementNoise(x * .12, 0, z * .12, 503);
  return -.025 + envelope * (hills * 2.2 + detail * .55);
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
export function addStuntLandscape(group: THREE.Group, textures: ProceduralTextures, instanced: boolean, mountains: Mountain[]) {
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
  const trunks: StaticInstance[] = [], birches: StaticInstance[] = [], conifers: StaticInstance[] = [];
  const broadleaf: StaticInstance[] = [], poplars: StaticInstance[] = [], scrub: StaticInstance[] = [];
  const granite: StaticInstance[] = [], slate: StaticInstance[] = [], sandstone: StaticInstance[] = [];
  const greens = ['#486b3e', '#60834a', '#729450', '#3d694b', '#758b49'];
  const choice = <T>(values: T[]) => values[Math.floor(random() * values.length)];
  const put = (items: StaticInstance[], x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, color: string) =>
    items.push({ position: [x, y, z], scale: [sx, sy, sz], yaw, color });
  function tree(x: number, z: number, type: number) {
    const h = 4.2 + random() * 4.9, yaw = random() * Math.PI * 2;
    const radius = type === 1 ? h * .38 : h * .27;
    if (!clear(x, z, radius)) return;
    occupied.push({ x, z, radius });
    const base = stuntMeadowSurface(x, z) - .13;
    if (type === 0) {
      put(trunks,x,base+h*.33,z,h*.045,h*.66,h*.045,yaw,'#67503a');
      for (let j=0;j<3;j++) {
        const r=h*(.31-j*.065);
        put(conifers,x,base+h*(.43+j*.19),z,r,h*.52,r,yaw+j*.23,choice(['#3a5b43','#466c49','#57794c']));
      }
    } else if (type === 1) {
      put(trunks,x,base+h*.33,z,h*.066,h*.66,h*.066,yaw,'#72543c');
      put(broadleaf,x,base+h*.72,z,h*.27,h*.29,h*.27,yaw,choice(greens));
      for(let j=0;j<3;j++){
        const a=yaw+j*Math.PI*2/3;
        put(broadleaf,x+Math.cos(a)*h*.18,base+h*(.60+random()*.13),z+Math.sin(a)*h*.17,h*.21,h*.22,h*.21,a,choice(greens));
      }
    } else if (type === 2) {
      put(birches,x,base+h*.43,z,h*.037,h*.86,h*.037,yaw,'#c9c3aa');
      for(let j=0;j<3;j++) put(broadleaf,x+Math.cos(yaw+j*2)*h*.075,base+h*(.62+j*.13),z+Math.sin(yaw+j*2)*h*.075,h*.15,h*.19,h*.15,yaw+j,choice(['#8caa5d','#71984b','#a1b56c']));
      // Dark rings break up the pale procedural birch bark.
      for(let j=1;j<=4;j++) put(trunks,x,base+h*j*.115,z,h*.039,h*.022,h*.039,yaw,'#4e4b40');
    } else {
      put(trunks,x,base+h*.27,z,h*.036,h*.54,h*.036,yaw,'#66533c');
      put(poplars,x,base+h*.69,z,h*.14,h*.43,h*.14,yaw,choice(['#587e45','#77954e','#819f52']));
    }
  }
  // Alternate roadside groves and open views. Landmarks change between straights.
  for(let s=20;s<stuntLength;s+=23){
    const p=stuntPointAt(s);
    for(const side of [-1,1]){
      if(random()<.22)continue;
      const d=(19+random()*14)*side;
      tree(p.x+p.nx*d,p.z+p.nz*d,Math.floor(s/175+random()*2)%4);
    }
  }
  for(let i=0;i<800&&occupied.length<202;i++){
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
  batch('Troncos e ramos',new THREE.CylinderGeometry(.72,1,1,6),trunks,'dirt',1.4);
  batch('Troncos de bétula',new THREE.CylinderGeometry(.72,1,1,7),birches,'concrete',1.1);
  batch('Pinheiros da serra',displaceBrush(new THREE.ConeGeometry(1,1,8,2),.12,102),conifers,'foliage',1.7);
  batch('Carvalhos e bétulas',displaceBrush(new THREE.IcosahedronGeometry(1,1),.29,317),broadleaf,'foliage',1.5);
  batch('Choupos',displaceBrush(new THREE.IcosahedronGeometry(1,1),.17,408),poplars,'foliage',1.5);
  batch('Matos baixos',displaceBrush(new THREE.IcosahedronGeometry(1,0),.24,620),scrub,'foliage',1.2);
  batch('Blocos de granito',displaceBrush(new THREE.IcosahedronGeometry(1,1),.32,905),granite,'stone',1.6);
  batch('Lajes de xisto',displaceBrush(new THREE.DodecahedronGeometry(1,0),.26,918),slate,'stone',1.6);
  batch('Arenito erodido',displaceBrush(new THREE.IcosahedronGeometry(1,1),.38,967),sandstone,'stone',1.5);
}

