import * as THREE from 'three';
import { stuntCourse, stuntLength, stuntFeatures, stuntGates, stuntHeightAt, stuntPointAt, stuntRails, stuntRoadSamples, stuntTerrains, stuntTileSize, clearOfStuntRoute } from './stunt-course';
import { PaintedMesh, RallyLook } from './visual-theme';
import { addDisplacedMountain, displacementNoise } from './noise-displacement';
import { createInstancedBatch, type StaticInstance } from './gpu-instancing';
import { textureMesh, applySurfaceMaps, projectUV, type ProceduralTextures } from './procedural-textures';
import { glowSprite, setGlowActive } from './emissive';
import { markBakedReceiver } from './baked-lighting';
import { blockLabel } from './block-label';
import { batchModel } from './trail-models';
import { addStuntLandscape, stuntGroundGrid, stuntMeadowHeight } from './stunt-landscape';
import { stuntDirtAt, stuntPuddles, puddleCenter, puddleEdge, puddleSides } from './stunt-surfaces';

export function createStuntScene(textures: ProceduralTextures, instanced: boolean) {
  const group = new THREE.Group(); group.name = stuntCourse.name; group.visible = false;
  const terrain = new THREE.Group(); terrain.name = 'Montes e rampas físicas'; group.add(terrain);
  // Dedicated ground tiles for the new world area. Tiny vertical separation keeps the
  // road above the terrain even with mobile depth buffers and low camera angles.
  const { size, divisions, centerX } = stuntGroundGrid;
  const floorGeometry = new THREE.PlaneGeometry(size, size, divisions, divisions);
  floorGeometry.rotateX(-Math.PI / 2); floorGeometry.translate(centerX, 0, 0);
  const floorVertices = floorGeometry.getAttribute('position');
  const floorColors: number[] = [];
  const green = new THREE.Color('#738961'), ochre = new THREE.Color('#99986d');
  for(let i=0;i<floorVertices.count;i++){
    const x=floorVertices.getX(i),z=floorVertices.getZ(i);
    const height = stuntMeadowHeight(x,z);
    floorVertices.setY(i,height);
    const color=green.clone().lerp(ochre,THREE.MathUtils.clamp(.43 + displacementNoise(x*.047,0,z*.047,89)*.48 + height*.08,0,1));
    floorColors.push(color.r,color.g,color.b);
  }
  floorGeometry.setAttribute('color',new THREE.Float32BufferAttribute(floorColors,3));
  floorGeometry.computeVertexNormals(); floorGeometry.computeBoundingSphere();
  const floor=new THREE.Mesh(floorGeometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:5}));
  floor.name='Terreno base dos Cumes';floor.renderOrder=-10;floor.receiveShadow=true;markBakedReceiver(floor);textureMesh(floor,textures,'grass',5.4,'ground');group.add(floor);
  const soil = new THREE.Color('#9c8862'), moss = new THREE.Color(RallyLook.ground);
  const vertexColour = new THREE.Color();
  // Exact heightfield mesh triangles, identical to the Cannon tile collision data.
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  for (const tile of stuntTerrains) {
    const base = positions.length / 3;
    for (let x = 0; x <= stuntTileSize; x++) for (let z = 0; z <= stuntTileSize; z++) {
      const px = tile.x + x, pz = tile.z - z, height = tile.heights[x][z];
      positions.push(px, height + .003, pz);
      vertexColour.copy(moss).lerp(soil, Math.min(.7, height / 15));
      colors.push(vertexColour.r, vertexColour.g, vertexColour.b);
      if (x < stuntTileSize && z < stuntTileSize) {
        const a = base + x * (stuntTileSize + 1) + z, b = a + stuntTileSize + 1;
        indices.push(a,b,a+1,b,b+1,a+1);
      }
    }
  }
  const rampGeometry = new THREE.BufferGeometry(); rampGeometry.setIndex(indices);
  rampGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  rampGeometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); rampGeometry.computeVertexNormals();
  const hills = new THREE.Mesh(rampGeometry,new THREE.MeshStandardMaterial({ vertexColors:true, roughness:1, side:THREE.DoubleSide }));
  hills.name='Terreno de salto'; hills.receiveShadow=true; markBakedReceiver(hills); textureMesh(hills,textures,'dirt',4,'ground'); terrain.add(hills);

  function ribbon(name: string, low: number, high: number, surface: 'asphalt'|'dirt'|'concrete', baseColor: string, lift: number, columns: number, mixed = false, asphaltOnly = false) {
    const verts: number[] = [], shades: number[] = [], tris: number[] = [];
    const color = new THREE.Color(baseColor), gravel = new THREE.Color('#a78b63');
    const geometry = new THREE.BufferGeometry();
    let runStart=0, previousMaterial=-1;
    for(let i=0;i<=stuntRoadSamples.length;i++){
      const p=stuntRoadSamples[i%stuntRoadSamples.length];
      const distance = i * stuntLength / stuntRoadSamples.length;
      const dirt = stuntDirtAt(distance);
      const materialIndex = mixed && stuntDirtAt(distance + .5) ? 1 : 0;
      if(mixed && i<stuntRoadSamples.length && materialIndex!==previousMaterial){
        if(previousMaterial>=0)geometry.addGroup(runStart,tris.length-runStart,previousMaterial);
        runStart=tris.length;previousMaterial=materialIndex;
      }
      for(let j=0;j<=columns;j++){
        const lateral=low+(high-low)*j/columns;
        const x=p.x+p.nx*lateral,z=p.z+p.nz*lateral;
        // Centimetric geometric roughness on dirt; preserved collision/launch profiles.
        const relief=mixed&&dirt ? displacementNoise(x*.66,0,z*.66,37)*.012 : 0;
        verts.push(x,stuntHeightAt(x,z)+lift+relief,z);
        const wheelTrack = mixed&&dirt ? 1-.17*Math.exp(-((Math.abs(lateral)-3.4)**2)/2.8) : 1;
        vertexColour.copy(mixed&&dirt?gravel:color).multiplyScalar(wheelTrack*(.96+.035*Math.sin(i*.113+j*.76)));
        shades.push(vertexColour.r,vertexColour.g,vertexColour.b);
        if(i<stuntRoadSamples.length&&j<columns&&!(asphaltOnly&&stuntDirtAt(distance+.5))){const a=i*(columns+1)+j,b=a+columns+1;tris.push(a,a+1,b,a+1,b+1,b);}
      }
    }
    if(mixed&&previousMaterial>=0)geometry.addGroup(runStart,tris.length-runStart,previousMaterial);
    geometry.setIndex(tris);
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(shades,3)); geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,side:THREE.DoubleSide});
    const dirtMaterial = mixed ? material.clone() : null;
    const mesh=new THREE.Mesh(geometry,dirtMaterial?[material,dirtMaterial]:material);
    mesh.name=name; mesh.receiveShadow=true; markBakedReceiver(mesh);
    if(dirtMaterial){projectUV(geometry,3.2,'ground');applySurfaceMaps(material,textures,'asphalt');applySurfaceMaps(dirtMaterial,textures,'dirt');}
    else textureMesh(mesh,textures,surface,surface==='asphalt'?3.2:2.4,'ground');
    group.add(mesh);
    return mesh;
  }
  ribbon('Berma exterior esquerda',-14,-10,'dirt','#b49a72',.029,4);
  ribbon('Berma exterior direita',10,14,'dirt','#b49a72',.029,4);
  ribbon('Pista dos Cumes',-10,10,'asphalt',RallyLook.asphalt,.045,20,true);
  ribbon('Linha branca esquerda',-10,-9.76,'concrete','#f0eadb',.061,1,false,true);
  ribbon('Linha branca direita',9.76,10,'concrete','#f0eadb',.061,1,false,true);

  // Wet ground and the opaque water base remain visible even in reduced graphics.
  const wetPoints: number[] = [], wetColors: number[] = [], wetTriangles: number[] = [];
  for(const puddle of stuntPuddles){
    const center=puddleCenter(puddle), base=wetPoints.length/3;
    const edgeColor=new THREE.Color(stuntDirtAt(puddle.distance)?'#93764e':'#303b42');
    const waterColor=new THREE.Color(stuntDirtAt(puddle.distance)?'#4f5144':'#3e555a');
    function wetVertex(x:number,z:number,y:number,color:THREE.Color){
      wetPoints.push(x,y,z);wetColors.push(color.r,color.g,color.b);
    }
    wetVertex(center.x,center.z,.077,waterColor);
    for(let i=0;i<puddleSides;i++){
      const p=puddleEdge(puddle,i,.94);wetVertex(p.x,p.z,.077,waterColor);
    }
    for(let i=0;i<puddleSides;i++){
      const p=puddleEdge(puddle,i,1.14);wetVertex(p.x,p.z,.061,edgeColor);
    }
    for(let i=0;i<puddleSides;i++){
      const j=(i+1)%puddleSides,a=base+1+i,b=base+1+j,c=a+puddleSides,d=b+puddleSides;
      wetTriangles.push(base,a,b,a,c,d,a,d,b);
    }
  }
  const wetGeometry=new THREE.BufferGeometry();
  wetGeometry.setAttribute('position',new THREE.Float32BufferAttribute(wetPoints,3));
  wetGeometry.setAttribute('color',new THREE.Float32BufferAttribute(wetColors,3));
  wetGeometry.setIndex(wetTriangles);wetGeometry.computeVertexNormals();
  const wetGround=new THREE.Mesh(wetGeometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.2,metalness:.18,side:THREE.DoubleSide}));
  wetGround.name='Poças de chuva e margens húmidas';wetGround.receiveShadow=true;markBakedReceiver(wetGround);group.add(wetGround);

  const barriers: StaticInstance[] = stuntRails.map((r,i)=>({position:[r.x,stuntHeightAt(r.x,r.z)+.4,r.z],scale:[.4,.8,r.length],yaw:r.yaw,color:Math.floor(i/6)%2?RallyLook.ivory:RallyLook.rust}));
  function repeated(name:string,geometry:THREE.BufferGeometry,items:StaticInstance[],kind:'concrete'|'foliage'|'dirt'){
    let mesh: THREE.Mesh;
    if(instanced) mesh=createInstancedBatch(name,geometry,items,.94);
    else {const batch=new PaintedMesh();items.forEach(item=>batch.primitive(geometry,item.position,item.scale,item.color,item.yaw));geometry.dispose();mesh=batch.mesh(name);}
    mesh.castShadow=true;mesh.receiveShadow=true;textureMesh(mesh,textures,kind,kind==='concrete'?1.5:1.6);group.add(mesh);return mesh;
  }
  repeated('Barreiras da Rota dos Cumes',new THREE.BoxGeometry(1,1,1),barriers,'concrete');

  // Yellow stripes and chevrons on the run-ups telegraph the physical ramps.
  const warning=new PaintedMesh();
  function paintQuad(distance:number,from:number,to:number,depth:number,colour:string){
    const a=stuntPointAt(distance), b=stuntPointAt(distance+depth);
    const point=(p:typeof a,l:number):[number,number,number]=>{const x=p.x+p.nx*l,z=p.z+p.nz*l;return [x,stuntHeightAt(x,z)+.075,z];};
    const p0=point(a,from),p1=point(a,to),p2=point(b,from),p3=point(b,to);
    warning.triangle(p0,p1,p2,colour);warning.triangle(p1,p3,p2,colour);
  }
  for(const f of stuntFeatures) if(f.type==='jump'){
    for(let i=0;i<3;i++)paintQuad(f.distance-10+i*3,-9.6,9.6,.6,i%2?RallyLook.ivory:RallyLook.amber);
    for(let i=0;i<3;i++){paintQuad(f.distance+4+i*6,-9.6,-7.0,.8,RallyLook.amber);paintQuad(f.distance+4+i*6,7.0,9.6,.8,RallyLook.amber);}
  }
  for(let row=0;row<3;row++)for(let col=0;col<20;col++) paintQuad(18+row*.65,-10+col,-9+col,.65,(row+col)%2?RallyLook.steel:RallyLook.ivory);
  const markings=warning.mesh('Marcações de salto e partida'); markings.material.side=THREE.DoubleSide; markings.receiveShadow=true;markBakedReceiver(markings);group.add(markings);

  // The new map has its own silhouette and forestry; no scenery lies over the driving corridor.
  const mountains=new PaintedMesh();
  const mountainCenters=[[365,-180,50,37],[345,40,65,46],[365,265,50,31],[520,-312,54,34],[700,-320,68,46],
    [865,-300,47,38],[945,-170,59,42],[950,55,64,47],[927,290,50,35],[680,325,67,48],[475,325,48,35],
    [610,-65,56,29],[702,83,56,36]];
  mountainCenters.forEach(([x,z,r,h],i)=>{if(clearOfStuntRoute(x,z,r+17))addDisplacedMountain(mountains,x,z,r,h,131+i*29);});
  const mountainsMesh=mountains.mesh('Serra dos Cumes');mountainsMesh.castShadow=true;mountainsMesh.receiveShadow=true;textureMesh(mountainsMesh,textures,'stone',12);group.add(mountainsMesh);
  addStuntLandscape(group,textures,instanced,mountainCenters);
  // A branded gantry on flat ground; checkpoint side lights leave the jumps unobstructed.
  const finish=stuntPointAt(18);
  const gantry=new THREE.Group();gantry.position.set(finish.x,0,finish.z);gantry.rotation.y=Math.atan2(-finish.dx,-finish.dz);group.add(gantry);
  const dark=new THREE.MeshStandardMaterial({color:RallyLook.dark,roughness:.75});
  const box=(parent:THREE.Group,w:number,h:number,d:number,x:number,y:number,z:number,mat:THREE.Material)=>{const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;};
  for(const side of [-1,1])box(gantry,.42,6,.5,side*11,3,0,dark);
  box(gantry,22.7,1.1,.5,0,6,0,dark);
  const label=blockLabel('ROTA DOS CUMES',.17);label.position.set(0,6,.29);gantry.add(label);batchModel(gantry);

  const gateMaterials=stuntGates.map((gate)=>{
    const g=new THREE.Group();g.position.set(gate.x,stuntHeightAt(gate.x,gate.z),gate.z);g.rotation.y=Math.atan2(gate.dx,gate.dz);group.add(g);
    const material=new THREE.MeshStandardMaterial({color:'#647071',roughness:.8,emissive:'#000'});
    for(const side of [-1,1]){box(g,.26,3.8,.26,side*10.4,1.9,0,material);box(g,.65,.35,.55,side*10.4,3.65,0,material);}
    batchModel(g);return material;
  });
  const halos=[-1,1].map(()=>{const halo=glowSprite(textures,RallyLook.amber,1.6,1.6,.55);setGlowActive(halo,false,textures);group.add(halo);return halo;});
  let previous=-1;
  return {group,update(passed:number){
    if(previous===passed)return;previous=passed;
    const current=passed%stuntGates.length,finished=passed>=stuntCourse.laps*stuntGates.length;
    gateMaterials.forEach((material,index)=>{material.color.set(!finished&&index===current?RallyLook.amber:'#647071');material.emissive.set(!finished&&index===current?RallyLook.amber:'#000');material.emissiveIntensity=!finished&&index===current?1.7:0;});
    const gate=stuntGates[current];halos.forEach((halo,i)=>{setGlowActive(halo,!finished,textures);const side=i===0?-1:1;halo.position.set(gate.x+gate.nx*10.4*side,stuntHeightAt(gate.x,gate.z)+3.65,gate.z+gate.nz*10.4*side);});
  }};
}
