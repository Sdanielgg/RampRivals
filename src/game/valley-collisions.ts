import { Body,Box,Heightfield,Quaternion,Vec3,type Material,type World } from 'cannon-es';
import { getValleyTiles,getValleyRails,valleyCellSize,valleyDecks,valleyDeckWidth,valleyCenterX,valleyBridgeZ,valleyReturnZ,valleyGroundHeight } from './valley-course';

export function addValleyCollisions(world:World,material:Material){
 for(const tile of getValleyTiles()){
  const body=new Body({mass:0,material,position:new Vec3(tile.x,0,tile.z)});
  const shape=new Heightfield(tile.heights,{elementSize:valleyCellSize});shape.material=material;body.addShape(shape);body.quaternion.setFromEuler(-Math.PI/2,0,0);world.addBody(body);
 }
 // Independent physical slabs, never a hidden collider across the open span.
 for(const p of valleyDecks){
  const angle=Math.atan2(p.y1-p.y0,p.x1-p.x0),half=.55;
  const center=new Vec3((p.x0+p.x1)/2+Math.sin(angle)*half,(p.y0+p.y1)/2-Math.cos(angle)*half,p.z);
  const body=new Body({mass:0,material,position:center});
  const shape=new Box(new Vec3(Math.hypot(p.x1-p.x0,p.y1-p.y0)/2,half,valleyDeckWidth/2));shape.material=material;
  body.addShape(shape);body.quaternion.setFromAxisAngle(new Vec3(0,0,1),angle);world.addBody(body);
 }
 const rails=getValleyRails();
 for(let i=0;i<rails.length;i+=16){
  const records=rails.slice(i,i+16),origin=records[0];const body=new Body({mass:0,material,position:new Vec3(origin.ax,0,origin.az)});
  for(const r of records){
   const vector=new Vec3(r.bx-r.ax,r.by-r.ay,r.bz-r.az),len=vector.length(),rotation=new Quaternion();rotation.setFromVectors(new Vec3(1,0,0),vector.unit());
   const shape=new Box(new Vec3(len/2,.40,.19));shape.material=material;
   body.addShape(shape,new Vec3((r.ax+r.bx)/2-origin.ax,(r.ay+r.by)/2+.43,(r.az+r.bz)/2-origin.az),rotation);
  }
  world.addBody(body);
 }
 // Large piers are real solids, but cannot bridge the open driving gap.
 for(const z of [valleyBridgeZ,valleyReturnZ])for(const offset of [-68,68]){
  const x=valleyCenterX+offset,bottom=valleyGroundHeight(x,z),height=29-bottom;
  const body=new Body({mass:0,material,position:new Vec3(x,bottom+height/2,z)});
  body.addShape(new Box(new Vec3(3.2,height/2,7.7)));world.addBody(body);
 }
}
