import { Body, Box, Heightfield, Quaternion, Vec3, type Material, type World } from 'cannon-es';
import { cityBarriers,cityBuildings,cityTerrains } from './city-course';
import { cityStreetColliders } from './city-streets';

export function addCityCollisions(world:World,material:Material){
  for(const tile of cityTerrains){
    const body=new Body({mass:0,material,position:new Vec3(tile.x,0,tile.z)});
    const height=new Heightfield(tile.heights,{elementSize:1});height.material=material;body.addShape(height);
    body.quaternion.setFromEuler(-Math.PI/2,0,0);world.addBody(body);
  }
  // One bounded compound per block; exact base-building footprints and no invisible route walls.
  for(let i=0;i<cityBuildings.length;i+=4){
    const batch=cityBuildings.slice(i,i+4),origin=batch[0];
    const body=new Body({mass:0,material,position:new Vec3(origin.x,0,origin.z)});
    for(const b of batch){const shape=new Box(new Vec3(b.width/2,b.height/2,b.depth/2));shape.material=material;body.addShape(shape,new Vec3(b.x-origin.x,b.height/2,b.z-origin.z));}
    world.addBody(body);
  }
  // Pedestrian fixtures have simplified solid volumes, grouped by block.
  const cells=new Map<string,typeof cityStreetColliders>();
  for(const c of cityStreetColliders){const key=Math.floor(c.x/140)+':'+Math.floor(c.z/140),batch=cells.get(key)??[];batch.push(c);cells.set(key,batch);}
  for(const batch of cells.values()){
    const origin=batch[0],body=new Body({mass:0,material,position:new Vec3(origin.x,0,origin.z)});
    for(const c of batch){const shape=new Box(new Vec3(c.width/2,c.height/2,c.depth/2));shape.material=material;const q=new Quaternion();q.setFromEuler(0,c.yaw,0);body.addShape(shape,new Vec3(c.x-origin.x,c.y,c.z-origin.z),q);}
    world.addBody(body);
  }
  for(let i=0;i<cityBarriers.length;i+=3){
    const batch=cityBarriers.slice(i,i+3),origin=batch[0],body=new Body({mass:0,material,position:new Vec3(origin.x,0,origin.z)});
    for(const b of batch){const shape=new Box(new Vec3(.22,.48,b.length/2));shape.material=material;const q=new Quaternion();q.setFromEuler(0,b.yaw,0);body.addShape(shape,new Vec3(b.x-origin.x,b.y,b.z-origin.z),q);}
    world.addBody(body);
  }
}
