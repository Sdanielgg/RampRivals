import { Body,ConvexPolyhedron,Heightfield,Vec3,type World,type Material } from 'cannon-es';
import { getMoonTiles,getMoonRocks,moonCellSize,moonRockFaces,moonRockVertices } from './moon-course';
export function addMoonCollisions(world:World,material:Material){
 for(const t of getMoonTiles()){
  const body=new Body({mass:0,material,position:new Vec3(t.x,0,t.z)});
  const h=new Heightfield(t.heights,{elementSize:moonCellSize});h.material=material;body.addShape(h);body.quaternion.setFromEuler(-Math.PI/2,0,0);world.addBody(body);
 }
 for(const r of getMoonRocks()){
  if(!r.collider)continue;
  const body=new Body({mass:0,material,position:new Vec3(r.x,r.y,r.z)});
  const shape=new ConvexPolyhedron({vertices:moonRockVertices.map(v=>new Vec3(v[0]*r.rx,v[1]*r.ry,v[2]*r.rz)),faces:moonRockFaces.map(f=>[...f])});
  shape.material=material;body.addShape(shape);body.quaternion.setFromEuler(0,r.yaw,0);world.addBody(body);
 }
}
