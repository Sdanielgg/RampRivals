
import { cityBuildings,cityHeightAt,cityIntersections,cityRouteDistance,citySidewalks,cityStreetX,cityStreetZ,cityOriginX,cityGrid } from './city-course';
import type { TreeSpecies } from './tree-geometry';

type Point={x:number;z:number};
export type CityTree=Point&{species:TreeSpecies;height:number;yaw:number;seed:number};
export type CityTerrace=Point&{yaw:number;colour:string;tables:number};
export type CityBin=Point&{yaw:number;kind:'round'|'wheelie';colour:string};
export type CitySignal=Point&{yaw:number;green:boolean};
export type CityStreetCollider=Point&{width:number;depth:number;height:number;y:number;yaw:number};
export const cityPavementHeight=.10;
function random(seed:number){let state=seed>>>0;return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};}
const rnd=random(291204);
function inside(p:Point,polygon:Point[]){
  let found=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j];if((a.z>p.z)!==(b.z>p.z)&&p.x<(b.x-a.x)*(p.z-a.z)/(b.z-a.z)+a.x)found=!found;
  }return found;
}
export function cityOnSidewalk(x:number,z:number){return citySidewalks.some(poly=>inside({x,z},poly));}
function buildingDistance(x:number,z:number){
  let d=Infinity;for(const b of cityBuildings)d=Math.min(d,Math.hypot(Math.max(0,Math.abs(b.x-x)-b.width/2),Math.max(0,Math.abs(b.z-z)-b.depth/2)));return d;
}
function safe(x:number,z:number,radius:number,maxRoute=120){
  if(cityHeightAt(x,z)>.06||buildingDistance(x,z)<radius+.25)return false;
  const route=cityRouteDistance(x,z);if(route<10.5+radius||route>maxRoute)return false;
  return [[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius]].every(([dx,dz])=>cityOnSidewalk(x+dx,z+dz));
}
function near(items:Point[],x:number,z:number,d:number){return items.some(p=>(p.x-x)**2+(p.z-z)**2<d*d);}
export const cityTrees:CityTree[]=[];
const species:TreeSpecies[]=['oak','oak','birch','poplar'];
function plant(x:number,z:number){
  if(!safe(x,z,1.3)||cityRouteDistance(x,z)<14.4||near(cityTrees,x,z,12))return;
  const type=species[Math.floor(rnd()*species.length)],height=type==='oak'?8.8+rnd()*3:type==='birch'?9.5+rnd()*3:10+rnd()*2.2;
  cityTrees.push({x,z,species:type,height,yaw:rnd()*Math.PI*2,seed:Math.floor(rnd()*1e8)});
}
// Staggered lines of autumnal street trees, clear of the actual curved runway.
for(const x of cityStreetX)for(let i=0;i<cityStreetZ.length-1;i++)for(const dz of [47,95])for(const s of [-1,1])plant(x+s*16.1,cityStreetZ[i]+dz);
for(const z of cityStreetZ)for(let i=0;i<cityStreetX.length-1;i++)for(const dx of [47,95])for(const s of [-1,1])plant(cityStreetX[i]+dx,z+s*16.1);

export const citySignals:CitySignal[]=[];
const arms=[{x:1,z:0},{x:-1,z:0},{x:0,z:1},{x:0,z:-1}];
for(const j of cityIntersections)for(const d of arms){
  for(const distance of [21,29,36]){
    const x=j.x+d.x*distance-d.z*13.4,z=j.z+d.z*distance+d.x*13.4;
    if(!safe(x,z,.65,95)||near(cityTrees,x,z,2.1)||near(citySignals,x,z,4))continue;
    citySignals.push({x,z,yaw:Math.atan2(d.x,d.z),green:!j.closed.some(a=>a.x===d.x&&a.z===d.z)});break;
  }
}
export const cityTerraces:CityTerrace[]=[];
// Two welcoming terraces near the finish gantry, in the widened pavement.
for(const s of [-1,1]){
  const x=cityOriginX+s*20.8,z=212;
  if(safe(x,z,3.2,95)&&!near(cityTrees,x,z,4.4)&&!near(citySignals,x,z,4))cityTerraces.push({x,z,yaw:0,colour:s<0?'#ab4942':'#dfbb75',tables:2});
}
const fabrics=['#a63e44','#365d86','#e5b35b','#50766d','#ddd2b8'];
for(const b of cityBuildings){
  // The starting avenue always has cafés; the rest of the city is staggered.
  const first=Math.abs(b.x-cityOriginX)<63&&b.z>120&&b.z<255;
  if(!first&&b.id%3!==0)continue;
  const xMod=(b.x-cityOriginX+cityGrid*10)%cityGrid,zMod=(b.z+cityGrid*10)%cityGrid;
  const axis=first?0:b.id%2,side=axis===0?(xMod<70?-1:1):(zMod<70?-1:1);
  const xFace=b.x+(axis===0?side*b.width/2:0),zFace=b.z+(axis===1?side*b.depth/2:0);
  for(const shift of [0,7,-7,11,-11]){
    const x=xFace+(axis===0?side*3.8:shift),z=zFace+(axis===1?side*3.8:shift);
    if(!safe(x,z,3.2,95)||near(cityTrees,x,z,4.4)||near(citySignals,x,z,4)||near(cityTerraces,x,z,9))continue;
    cityTerraces.push({x,z,yaw:axis===0?0:Math.PI/2,colour:fabrics[b.id%fabrics.length],tables:2});break;
  }
}
export const cityBins:CityBin[]=[];
const binColours=['#456a52','#315b77','#6c777b','#8b704b'];
function bin(x:number,z:number,yaw:number,kind:CityBin['kind']){
  if(!safe(x,z,.7,95)||near(cityTrees,x,z,1.8)||near(citySignals,x,z,1.5)||near(cityTerraces,x,z,4.5)||near(cityBins,x,z,2.2))return;
  cityBins.push({x,z,yaw,kind,colour:binColours[Math.floor(rnd()*binColours.length)]});
}
for(const t of cityTrees)bin(t.x+Math.cos(t.yaw)*3.2,t.z+Math.sin(t.yaw)*3.2,t.yaw,'round');
for(const t of cityTerraces)bin(t.x+Math.sin(t.yaw)*5.5,t.z+Math.cos(t.yaw)*5.5,t.yaw,'wheelie');
// Warm canopy lamps brighten the seating areas; these are sampled by the
// existing bounded light pool and by the artificial baked-light atlas.
export const cityTerraceLights=cityTerraces.flatMap(t=>[-1.6,1.6].map(shift=>({x:t.x+Math.sin(t.yaw)*shift,z:t.z+Math.cos(t.yaw)*shift,y:cityPavementHeight+2.53,color:'#ffca85',strength:43})));
export const cityStreetColliders:CityStreetCollider[]=[];
for(const t of cityTrees){
  cityStreetColliders.push({x:t.x,z:t.z,width:1.75,depth:1.75,height:.25,y:cityPavementHeight+.125,yaw:0});
  cityStreetColliders.push({x:t.x,z:t.z,width:.55,depth:.55,height:3.3,y:cityPavementHeight+1.65,yaw:0});
}
for(const b of cityBins)cityStreetColliders.push({x:b.x,z:b.z,width:b.kind==='round'?.55:.72,depth:b.kind==='round'?.55:.68,height:.94,y:cityPavementHeight+.47,yaw:b.yaw});
for(const s of citySignals)cityStreetColliders.push({x:s.x,z:s.z,width:.20,depth:.20,height:4.8,y:cityPavementHeight+2.4,yaw:0});
for(const t of cityTerraces)for(const shift of [-1.6,1.6]){
  cityStreetColliders.push({x:t.x+Math.sin(t.yaw)*shift,z:t.z+Math.cos(t.yaw)*shift,width:1.08,depth:1.08,height:.79,y:cityPavementHeight+.395,yaw:t.yaw});
}
