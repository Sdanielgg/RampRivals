// Valley Dourado: metre-based layout, road elevations and bridge pieces shared
// by Cannon and Three. Nothing in this module depends on the renderer.
import { displacementNoise } from './noise-displacement';
import type { StuntPoint } from './stunt-course';

export const valleyCourse={id:'valley',name:'Vale Dourado',width:18,laps:3,countdown:3,recoveryPenalty:0} as const;
export const valleyCenterX=-1800, valleyWaterLevel=2.2, valleyBridgeZ=-340, valleyReturnZ=340;
export const valleySunOffset=[-8,20,-90] as const;
export const valleyBakeBounds={minX:valleyCenterX-360,maxX:valleyCenterX+360,minZ:-530,maxZ:530} as const;
export const valleyBounds={minX:valleyCenterX-430,maxX:valleyCenterX+430,minZ:-465,maxZ:465} as const;
const nodes=[[-180,230],[-205,120],[-158,10],[-195,-98],[-164,-208],[-172,-282],[-140,-340],[-126,-340],[126,-340],[140,-340],[173,-282],[184,-205],[150,-96],[195,10],[163,124],[201,227],[170,285],[140,340],[126,340],[-126,340],[-140,340],[-170,285]].map(([x,z])=>({x:x+valleyCenterX,z}));
type Point={x:number;z:number};
const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const unit=(a:Point,b:Point)=>{const d=Math.hypot(b.x-a.x,b.z-a.z);return {x:(b.x-a.x)/d,z:(b.z-a.z)/d};};
const tangents=nodes.map((p,i)=>{
 const a=unit(nodes[(i+nodes.length-1)%nodes.length],p),b=unit(p,nodes[(i+1)%nodes.length]);
 return unit({x:0,z:0},{x:a.x+b.x,z:a.z+b.z});
});
const route:{x:number;z:number;s:number}[]=[],nodeDistances:number[]=[];
let length=0;
for(let i=0;i<nodes.length;i++){
 const j=(i+1)%nodes.length,a=nodes[i],b=nodes[j],u=tangents[i],v=tangents[j];
 const d=Math.hypot(b.x-a.x,b.z-a.z),steps=Math.ceil(d);
 nodeDistances.push(length);
 for(let k=0;k<steps;k++){
  const t=k/steps,t2=t*t,t3=t2*t;
  const x=(2*t3-3*t2+1)*a.x+(t3-2*t2+t)*d*u.x+(-2*t3+3*t2)*b.x+(t3-t2)*d*v.x;
  const z=(2*t3-3*t2+1)*a.z+(t3-2*t2+t)*d*u.z+(-2*t3+3*t2)*b.z+(t3-t2)*d*v.z;
  const prev=route[route.length-1];if(prev)length+=Math.hypot(x-prev.x,z-prev.z);
  route.push({x,z,s:length});
 }
}
length+=Math.hypot(route[0].x-route[route.length-1].x,route[0].z-route[route.length-1].z);
route.push({...route[0],s:length});
export const valleyLength=length;
export function valleyPointAt(distance:number):StuntPoint{
 const d=((distance%length)+length)%length;
 let lo=0,hi=route.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(route[mid].s<=d)lo=mid;else hi=mid;}
 const a=route[lo],b=route[hi],t=(d-a.s)/(b.s-a.s);
 const dir=unit(a,b);
 return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,dx:dir.x,dz:dir.z,nx:-dir.z,nz:dir.x};
}
export const valleyRoadSamples=Array.from({length:Math.ceil(valleyLength)},(_,i)=>valleyPointAt(i*valleyLength/Math.ceil(valleyLength)));
const cell=32,grid=new Map<string,number[]>();
for(let i=0;i<route.length-1;i++){
 const a=route[i],key=Math.floor(a.x/cell)+':'+Math.floor(a.z/cell);
 const list=grid.get(key)??[];list.push(i);grid.set(key,list);
}
// Search the short, spatially indexed road pieces, not the entire lap.
export function valleyNearest(x:number,z:number){
 const ix=Math.floor(x/cell),iz=Math.floor(z/cell);let nearest=Infinity,s=0;
 for(let a=ix-3;a<=ix+3;a++)for(let b=iz-3;b<=iz+3;b++){
  const list=grid.get(a+':'+b);if(!list)continue;
  for(const i of list){const p=route[i],q=route[i+1],dx=q.x-p.x,dz=q.z-p.z,t=Math.max(0,Math.min(1,((x-p.x)*dx+(z-p.z)*dz)/(dx*dx+dz*dz)));
   const d=(x-p.x-t*dx)**2+(z-p.z-t*dz)**2;if(d<nearest){nearest=d;s=p.s+t*(q.s-p.s);}
  }
 }
 return {distance:Math.sqrt(nearest),s};
}
const featureAt=(node:number,offset:number,height:number)=>({distance:nodeDistances[node]+offset,approach:32,descent:48,height});
export const valleyJumps=[featureAt(1,18,4.7),featureAt(12,18,5.1),featureAt(14,15,4.5)];
export function valleyRoadHeight(distance:number){
 let height=30;
 for(const f of valleyJumps){const d=distance-f.distance;
  if(d<0||d>f.approach+f.descent)continue;
  if(d<=f.approach){const t=d/f.approach;height+=f.height*(.2*t+.8*t*t);}
  else height+=f.height*(1-smooth(0,f.descent,d-f.approach));
 }
 return height;
}
// A soft meander along the valley floor, with exposed gravel banks.
export function valleyRiverCenter(z:number){return valleyCenterX+8*Math.sin(z*.008)+5*Math.sin(z*.019);}
export function valleyRiverHalfWidth(z:number){return 35+5*Math.sin(z*.009+.8)+3*Math.cos(z*.024);}
export function valleyIsWater(x:number,z:number){return Math.abs(x-valleyRiverCenter(z))<valleyRiverHalfWidth(z)&&Math.abs(z)<970;}
export function valleyNaturalHeight(x:number,z:number){
 const dx=x-valleyCenterX,r=Math.abs(x-valleyRiverCenter(z)),edge=valleyRiverHalfWidth(z);
 const bank=smooth(edge-4,150,r)*29.6;
 const mass=smooth(122,380,Math.abs(dx));
 const ridges=88+44*displacementNoise(x*.008,0,z*.008,190)+30*displacementNoise(x*.017,0,z*.017,502);
 const foothills=mass*(ridges+24*smooth(360,650,Math.abs(dx)));
 const detail=smooth(edge+5,150,r)*displacementNoise(x*.067,0,z*.067,873)*2.1;
 // Keep the bed below the visible water and mountains rising behind both roads.
 return Math.max(.05,.12+bank+foothills+detail);
}
function rawTerrain(x:number,z:number){
 let natural=valleyNaturalHeight(x,z);const dx=Math.abs(x-valleyCenterX);
 if(dx<44)return natural;
 const near=valleyNearest(x,z);if(!Number.isFinite(near.distance))return natural;
 const road=valleyPointAt(near.s),roadX=Math.abs(road.x-valleyCenterX),roadY=valleyRoadHeight(near.s);
 // Keep the river-facing side of the terrace downhill all the way to the
 // bank; no decorative ridge cuts off the view over the guard rail.
 if(roadX>140&&dx<roadX-10&&Math.abs(z)<315){
  const edge=valleyRiverHalfWidth(z);
  const fraction=Math.max(0,Math.min(1,(dx-edge)/(roadX-edge-13)));
  natural=Math.min(natural,3+(roadY-3)*fraction);
 }
 if(near.distance>46)return natural;
 const blend=(1-smooth(12.5,43,near.distance))*smooth(108,124,dx);
 return natural+(roadY-natural)*blend;
}
export const valleyTileSize=48,valleyCellSize=2,valleyTileDivisions=valleyTileSize/valleyCellSize;
export type ValleyTile={x:number;z:number;heights:number[][]};
const tiles=new Map<string,ValleyTile>();let initialized=false;
const floorX=(x:number)=>valleyCenterX+Math.floor((x-valleyCenterX)/valleyTileSize)*valleyTileSize;
const ceilZ=(z:number)=>Math.ceil(z/valleyTileSize)*valleyTileSize;
const tileKey=(x:number,z:number)=>x+':'+z;
export function getValleyTiles(){
 if(initialized)return [...tiles.values()];initialized=true;
 for(let x=valleyCenterX-432;x<valleyCenterX+432;x+=valleyTileSize)for(let z=480;z>-480;z-=valleyTileSize){
  const centerX=x+24,centerZ=z-24,near=valleyNearest(centerX,centerZ).distance;
  if(near>102&&!(Math.abs(centerX-valleyCenterX)<75&&Math.abs(centerZ)<440))continue;
  const heights=Array.from({length:valleyTileDivisions+1},(_,i)=>Array.from({length:valleyTileDivisions+1},(_,j)=>rawTerrain(x+i*valleyCellSize,z-j*valleyCellSize)));
  tiles.set(tileKey(x,z),{x,z,heights});
 }
 return [...tiles.values()];
}
export function valleyTileAt(x:number,z:number){if(!initialized)getValleyTiles();return tiles.get(tileKey(floorX(x),ceilZ(z)));}
export function valleyGroundHeight(x:number,z:number){
 const tile=valleyTileAt(x,z);if(!tile)return rawTerrain(x,z);
 const gx=(x-tile.x)/valleyCellSize,gz=(tile.z-z)/valleyCellSize;
 const i=Math.min(valleyTileDivisions-1,Math.floor(gx)),j=Math.min(valleyTileDivisions-1,Math.floor(gz)),u=gx-i,v=gz-j;
 const a=tile.heights[i][j],b=tile.heights[i+1][j],c=tile.heights[i][j+1],d=tile.heights[i+1][j+1];
 return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
}
export const valleyDeckWidth=19.8,valleyBridgeHalf=126,valleyGapHalf=12;
export type DeckPiece={x0:number;x1:number;y0:number;y1:number;z:number};
export const valleyDecks:DeckPiece[]=[];
function deck(z:number,points:[number,number][]){
 for(let i=0;i+1<points.length;i++){const [x0,y0]=points[i],[x1,y1]=points[i+1];valleyDecks.push({x0:x0+valleyCenterX,x1:x1+valleyCenterX,y0,y1,z});}
}
deck(valleyBridgeZ,[[-126,30],[-60,30],[-46,30],[-36,30.9],[-26,33],[-12,37.4]]);
deck(valleyBridgeZ,[[12,31],[36,30],[126,30]]);
deck(valleyReturnZ,[[-126,30],[-58,30],[-35,31],[0,32],[35,31],[58,30],[126,30]]);
export function valleyDeckAt(x:number,z:number){
 for(const p of valleyDecks)if(Math.abs(z-p.z)<=valleyDeckWidth/2&&x>=p.x0&&x<=p.x1)return p.y0+(p.y1-p.y0)*(x-p.x0)/(p.x1-p.x0);
 return null;
}
export function valleyHeightAt(x:number,z:number){return valleyDeckAt(x,z)??valleyGroundHeight(x,z);}
export function valleyBridgeZone(x:number,z:number){return Math.abs(x-valleyCenterX)<=valleyBridgeHalf&&Math.min(Math.abs(z-valleyBridgeZ),Math.abs(z-valleyReturnZ))<12;}
export function valleyGap(x:number,z:number){return Math.abs(x-valleyCenterX)<valleyGapHalf&&Math.abs(z-valleyBridgeZ)<valleyDeckWidth/2;}
export function valleyLost(x:number,y:number,z:number){
 if(y<valleyWaterLevel+.65)return true;
 return x<valleyBounds.minX||x>valleyBounds.maxX||z<valleyBounds.minZ||z>valleyBounds.maxZ||valleyNearest(x,z).distance>44;
}
const gateEntries:[number,string][]=[
 [nodeDistances[1]+12,'Miradouro poente'],[nodeDistances[3]+30,'Bosque de cobre'],[nodeDistances[7]-36,'Acesso à ponte aberta'],
 [nodeDistances[8]+33,'Margem nascente'],[nodeDistances[11]+32,'Encosta nascente'],[nodeDistances[13]+38,'Jardim de outono'],
 [nodeDistances[16]+22,'Acesso à ponte de pedra'],[nodeDistances[19]+32,'Regresso a poente'],[valleyLength+18,'Meta']
];
export const valleyGates=gateEntries.map(([distance,name])=>({...valleyPointAt(distance),distance,name,halfWidth:valleyCourse.width/2}));
export function valleySpawnFor(slot=0){
 const p=valleyPointAt(6-Math.floor(slot/2)*7),lane=slot%2===0?-2.6:2.6,x=p.x+p.nx*lane,z=p.z+p.nz*lane;
 return {x,z,y:valleyGroundHeight(x,z)+1.5,yaw:Math.atan2(-p.dx,-p.dz)};
}
// Spawn height is known from the level road; lazy terrain remains lazy for online.
const start=valleyPointAt(6);
export const valleySpawn={x:start.x-start.nx*2.6,z:start.z-start.nz*2.6,y:31.5,yaw:Math.atan2(-start.dx,-start.dz)};
export type ValleyRail={ax:number;ay:number;az:number;bx:number;by:number;bz:number};
export function getValleyRails(){
 const rails:ValleyRail[]=[];
 const count=Math.ceil(valleyLength/6);
 for(let i=0;i<count;i++){
  const a=valleyPointAt(i*valleyLength/count),b=valleyPointAt((i+1)*valleyLength/count);
  // Bridge rails are generated from exact slab endpoints, not sampled across the gap.
  if(valleyBridgeZone((a.x+b.x)/2,(a.z+b.z)/2))continue;
  const side=Math.sign((valleyCenterX-a.x)*a.nx)||1;
  const ax=a.x+a.nx*side*9.65,az=a.z+a.nz*side*9.65,bx=b.x+b.nx*side*9.65,bz=b.z+b.nz*side*9.65;
  rails.push({ax,ay:valleyGroundHeight(ax,az),az,bx,by:valleyGroundHeight(bx,bz),bz});
 }
 for(const p of valleyDecks)for(const side of [-1,1]){
  const z=p.z+side*9.65;rails.push({ax:p.x0,ay:p.y0,az:z,bx:p.x1,by:p.y1,bz:z});
 }
 return rails;
}
