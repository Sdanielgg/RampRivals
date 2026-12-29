import * as THREE from 'three';

// Only the main camera (and its depth/emissive pass) excludes this layer.
// The reflection camera keeps it enabled; physics/network state is never touched.
export const occludedSceneryLayer=29;
const columns=64,rows=36,maximumOccluders=64,depthMargin=.75;
type Point={x:number;y:number;z:number};
type ScreenPoint={x:number;y:number};
type Occluder={box:THREE.Box3;component:THREE.Box3;owner:THREE.Object3D;physical:boolean};
type Candidate={mesh:THREE.Mesh;box:THREE.Box3;tight?:THREE.Box3;version?:number;count?:number};
type Projection={points:ScreenPoint[];left:number;right:number;top:number;bottom:number;near:number;far:number};

function clip(points:Point[],axis:'x'|'z',limit:number,greater:boolean){
  const output:Point[]=[];
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    const inside=(p:Point)=>greater?p[axis]>=limit:p[axis]<=limit;
    if(inside(a))output.push(a);
    if(inside(a)!==inside(b)){
      const t=(limit-a[axis])/(b[axis]-a[axis]);
      output.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
    }
  }
  return output;
}
function polygonArea(points:Point[]){
  let area=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a.x*b.z-b.x*a.z;}
  return Math.abs(area)*.5;
}

/** Build only prisms lying entirely BELOW the actual triangle surface.
 * Heightfield triangles partition the ground without overlaps. Areas and
 * minimum heights are computed by clipping each exact triangle to a cell.
 * A partially covered cell must never become an occluder. Independent peaks
 * are processed separately so their overlapping footprints cannot fill holes.
 */
export function terrainOccluders(mesh:THREE.Mesh,owner:THREE.Object3D,size:number,chunkIndices=0,physical=false){
  mesh.updateWorldMatrix(true,false);
  const position=mesh.geometry.getAttribute('position'),index=mesh.geometry.index;
  const count=index?.count??position.count;
  const chunk=chunkIndices>0?chunkIndices:count;
  const result:Occluder[]=[];
  const point=new THREE.Vector3();
  for(let start=0;start<count;start+=chunk){
    const component=new THREE.Box3();
    const cells=new Map<string,{x:number;z:number;area:number;height:number}>();
    for(let i=start;i+2<Math.min(start+chunk,count);i+=3){
      const tri:Point[]=[];
      for(let j=0;j<3;j++){
        point.fromBufferAttribute(position,index?index.getX(i+j):i+j).applyMatrix4(mesh.matrixWorld);
        component.expandByPoint(point);tri.push({x:point.x,y:point.y,z:point.z});
      }
      if(Math.max(...tri.map(v=>v.y))<2.8)continue;
      const x0=Math.floor(Math.min(...tri.map(v=>v.x))/size),x1=Math.floor(Math.max(...tri.map(v=>v.x))/size);
      const z0=Math.floor(Math.min(...tri.map(v=>v.z))/size),z1=Math.floor(Math.max(...tri.map(v=>v.z))/size);
      for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
        let clipped=clip(tri,'x',x*size,true);clipped=clip(clipped,'x',(x+1)*size,false);
        clipped=clip(clipped,'z',z*size,true);clipped=clip(clipped,'z',(z+1)*size,false);
        if(clipped.length<3)continue;
        const area=polygonArea(clipped);if(area<.00001)continue;
        const id=x+':'+z,entry=cells.get(id)??{x,z,area:0,height:Infinity};
        entry.area+=area;entry.height=Math.min(entry.height,...clipped.map(v=>v.y));cells.set(id,entry);
      }
    }
    const full=new Map<string,number>(),area=size*size;
    for(const [id,cell] of cells){
      if(Math.abs(cell.area-area)>area*.00001||cell.height<3)continue;
      full.set(id,cell.height-.35);
      // A tiny inset protects against precision/edge errors.
      const box=new THREE.Box3(new THREE.Vector3(cell.x*size+.15,.05,cell.z*size+.15),new THREE.Vector3((cell.x+1)*size-.15,cell.height-.35,(cell.z+1)*size-.15));
      result.push({box,component,owner,physical});
    }
    // Merge adjacent verified cells at the lowest of their exact heights.
    // These wider proxies cover screen tiles across internal cell boundaries.
    for(const [id,h] of full){
      const [x,z]=id.split(':').map(Number);
      if(x%2!==0||z%2!==0)continue;
      const other=[full.get((x+1)+':'+z),full.get(x+':'+(z+1)),full.get((x+1)+':'+(z+1))];
      if(other.some(v=>v===undefined))continue;
      const top=Math.min(h,...other as number[]);
      result.push({box:new THREE.Box3(new THREE.Vector3(x*size+.15,.05,z*size+.15),new THREE.Vector3((x+2)*size-.15,top,(z+2)*size-.15)),component,owner,physical});
    }
  }
  return result;
}

function isVisible(object:THREE.Object3D){
  for(let node:THREE.Object3D|null=object;node;node=node.parent)if(!node.visible)return false;
  return true;
}
export function collectOcclusionCandidates(root:THREE.Object3D){
  const result:Candidate[]=[];root.updateWorldMatrix(true,true);
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh)||object.userData.spatialSector===undefined||object.layers.mask!==1) return;
    if(object.userData.cityScenery!==true&&object.userData.plantKind===undefined&&object.userData.treeLOD===undefined&&
      !['Pinheiros low-poly','Troncos instanciados','Copas instanciadas','Vegetação rasteira','Matos baixos','Blocos de granito','Lajes de xisto','Arenito erodido','Bosques do horizonte','Rochedos distantes'].some(name=>object.name.startsWith(name+' / ')||object.name.startsWith(name+' ')))return;
    if(object instanceof THREE.InstancedMesh){if(!object.boundingBox)object.computeBoundingBox();}
    else if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();
    const bounds=object instanceof THREE.InstancedMesh?object.boundingBox:object.geometry.boundingBox;
    if(bounds&&!bounds.isEmpty())result.push({mesh:object,box:bounds.clone().applyMatrix4(object.matrixWorld)});
  });
  return result;
}

function cross(a:ScreenPoint,b:ScreenPoint,c:ScreenPoint){return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);}
function hull(points:ScreenPoint[]){
  const sorted=points.slice().sort((a,b)=>a.x-b.x||a.y-b.y);
  const lower:ScreenPoint[]=[],upper:ScreenPoint[]=[];
  for(const p of sorted){while(lower.length>=2&&cross(lower[lower.length-2],lower[lower.length-1],p)<=0)lower.pop();lower.push(p);}
  for(let i=sorted.length-1;i>=0;i--){const p=sorted[i];while(upper.length>=2&&cross(upper[upper.length-2],upper[upper.length-1],p)<=0)upper.pop();upper.push(p);}
  lower.pop();upper.pop();return lower.concat(upper);
}
function insideHull(poly:ScreenPoint[],x:number,y:number){
  for(let i=0;i<poly.length;i++)if(cross(poly[i],poly[(i+1)%poly.length],{x,y})<.0001)return false;
  return true;
}

/** A conservative screen-space depth grid: each covered tile must be fully
 * inside a convex occluder projection. Use the farthest occluder depth and
 * the nearest candidate depth, never a noisy point-sample heuristic.
 */
export function createOcclusionCulling(occluders:Occluder[],candidates:Candidate[]){
  const depth=new Float32Array(columns*rows),vp=new THREE.Matrix4(),frustum=new THREE.Frustum();
  const viewPoint=new THREE.Vector3(),clipPoint=new THREE.Vector3(),eye=new THREE.Vector3();
  const hidden:THREE.Mesh[]=[];
  const lastEye=new THREE.Vector3(Infinity,0,Infinity),lastRotation=new THREE.Quaternion(),rotation=new THREE.Quaternion();
  let lastCheck=-Infinity,lastHidden=0;
  const instanceMatrix=new THREE.Matrix4(),instanceBox=new THREE.Box3();
  function activeBounds(candidate:Candidate){
    const mesh=candidate.mesh;
    if(!(mesh instanceof THREE.InstancedMesh)||mesh.count===mesh.instanceMatrix.count)return candidate.box;
    if(candidate.version===mesh.instanceMatrix.version&&candidate.count===mesh.count&&candidate.tight)return candidate.tight;
    candidate.version=mesh.instanceMatrix.version;candidate.count=mesh.count;
    const tight=candidate.tight??new THREE.Box3();tight.makeEmpty();
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,instanceMatrix);instanceBox.copy(mesh.geometry.boundingBox!).applyMatrix4(instanceMatrix);tight.union(instanceBox);
    }
    tight.applyMatrix4(mesh.matrixWorld);candidate.tight=tight;return tight;
  }
  function restore(){for(const mesh of hidden)mesh.layers.set(0);hidden.length=0;}
  function project(box:THREE.Box3,camera:THREE.PerspectiveCamera):Projection|null{
    const points:ScreenPoint[]=[];let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity,near=Infinity,far=0;
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
      viewPoint.set(x,y,z).applyMatrix4(camera.matrixWorldInverse);
      const d=-viewPoint.z;if(d<=camera.near+.15)return null;
      clipPoint.set(x,y,z).applyMatrix4(vp);
      const px=(clipPoint.x*.5+.5)*columns,py=(.5-clipPoint.y*.5)*rows;
      if(!Number.isFinite(px)||!Number.isFinite(py))return null;
      points.push({x:px,y:py});left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py);near=Math.min(near,d);far=Math.max(far,d);
    }
    if(right<=0||left>=columns||bottom<=0||top>=rows)return null;
    return {points,left,right,top,bottom,near,far};
  }
  function apply(camera:THREE.PerspectiveCamera){
    restore();camera.updateMatrixWorld(true);eye.setFromMatrixPosition(camera.matrixWorld);
    if(eye.y<=.1)return {sectors:0,triangles:0,occluders:0};
    // Open stretches are common in this game. When a check hid nothing, it
    // is safe to defer the next one until movement/rotation or 120 ms pass.
    // Never reuse an earlier hidden decision: each actual omission is current.
    camera.getWorldQuaternion(rotation);const now=Date.now();
    if(lastHidden===0&&now-lastCheck<120&&lastEye.distanceToSquared(eye)<25&&lastRotation.angleTo(rotation)<.10)return {sectors:0,triangles:0,occluders:0};
    lastCheck=now;lastEye.copy(eye);lastRotation.copy(rotation);depth.fill(Infinity);
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(vp);
    const projected:{p:Projection;area:number}[]=[];
    for(const o of occluders){
      if(!isVisible(o.owner)||!frustum.intersectsBox(o.box))continue;
      // A player can drive inside decorative mountains. In that case the
      // solid-volume assumption is invalid, so that component fails open.
      if(!o.physical&&eye.x>=o.component.min.x&&eye.x<=o.component.max.x&&eye.z>=o.component.min.z&&eye.z<=o.component.max.z&&eye.y<=o.component.max.y+.5)continue;
      if(o.box.containsPoint(eye))continue;
      const p=project(o.box,camera);if(!p||p.far>=camera.far-.5)continue;
      const area=(Math.min(columns,p.right)-Math.max(0,p.left))*(Math.min(rows,p.bottom)-Math.max(0,p.top));
      if(area>=1)projected.push({p,area});
    }
    projected.sort((a,b)=>b.area/(1+b.p.near/180)-a.area/(1+a.p.near/180));
    let hasCoverage=false;
    for(const {p} of projected.slice(0,maximumOccluders)){
      const poly=hull(p.points);if(poly.length<3)continue;
      const x0=Math.max(0,Math.ceil(p.left)),x1=Math.min(columns-1,Math.floor(p.right)-1);
      const y0=Math.max(0,Math.ceil(p.top)),y1=Math.min(rows-1,Math.floor(p.bottom)-1);
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        if(insideHull(poly,x,y)&&insideHull(poly,x+1,y)&&insideHull(poly,x,y+1)&&insideHull(poly,x+1,y+1)){
          const i=y*columns+x;depth[i]=Math.min(depth[i],p.far);hasCoverage=true;
        }
      }
    }
    if(!hasCoverage){lastHidden=0;return {sectors:0,triangles:0,occluders:0};}
    let triangles=0;
    for(const candidate of candidates){
      const {mesh,box}=candidate;
      if(mesh.castShadow||!isVisible(mesh)||(mesh instanceof THREE.InstancedMesh&&mesh.count===0)||!frustum.intersectsBox(box))continue;
      const p=project(activeBounds(candidate),camera);if(!p)continue;
      const x0=Math.max(0,Math.floor(p.left-.05)),x1=Math.min(columns-1,Math.floor(p.right+.05));
      const y0=Math.max(0,Math.floor(p.top-.05)),y1=Math.min(rows-1,Math.floor(p.bottom+.05));
      if(x0>x1||y0>y1)continue;
      let covered=true;
      for(let y=y0;y<=y1&&covered;y++)for(let x=x0;x<=x1;x++)if(!(depth[y*columns+x]+depthMargin<p.near)){covered=false;break;}
      if(covered){
        mesh.layers.set(occludedSceneryLayer);hidden.push(mesh);
        triangles+=(mesh.geometry.index?.count??mesh.geometry.getAttribute('position').count)/3*(mesh instanceof THREE.InstancedMesh?mesh.count:1);
      }
    }
    lastHidden=hidden.length;
    return {sectors:hidden.length,triangles,occluders:Math.min(projected.length,maximumOccluders)};
  }
  return {apply,restore,occluderCount:occluders.length,candidateCount:candidates.length};
}
export function stuntOccluders(root:THREE.Object3D){
  const result:Occluder[]=[];
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return;
    if(object.userData.peak!==undefined){
      result.push(...terrainOccluders(object,object,object.userData.peak<6?16:56));
    }else if(object.name==='Terreno de salto'){
      result.push(...terrainOccluders(object,root,8,0,true));

    }
  });
  return result;
}
