// The same lunar topology drives the rendered course and the physical surface.
import { displacementNoise } from './noise-displacement';
import { seededRandom } from './visual-theme';
import type { StuntPoint } from './stunt-course';

export const moonCourse={id:'moon',name:'Circuito Lunar',width:24,laps:3,countdown:3,recoveryPenalty:0} as const;
export const moonCenterZ=-1800,moonGravity=5.2,moonSunOffset=[-36,31,34] as const;
export const moonBakeBounds={minX:-510,maxX:510,minZ:moonCenterZ-570,maxZ:moonCenterZ+570} as const;
type Point={x:number;z:number};
const nodes=[[-310,240],[-315,-260],[-45,-410],[280,-270],[310,220],[55,390]].map(([x,z])=>({x,z:z+moonCenterZ}));
const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const unit=(a:Point,b:Point)=>{const d=Math.hypot(b.x-a.x,b.z-a.z);return {x:(b.x-a.x)/d,z:(b.z-a.z)/d};};
const directions=nodes.map((p,i)=>unit(p,nodes[(i+1)%nodes.length]));
const offset=65;
const entries=nodes.map((p,i)=>{const d=directions[(i+nodes.length-1)%nodes.length];return {x:p.x-d.x*offset,z:p.z-d.z*offset};});
const exits=nodes.map((p,i)=>{const d=directions[i];return {x:p.x+d.x*offset,z:p.z+d.z*offset};});
const route:{x:number;z:number;s:number}[]=[],straights:{start:number;length:number}[]=[];
let length=0;
function add(x:number,z:number){
 const prev=route[route.length-1];if(prev)length+=Math.hypot(x-prev.x,z-prev.z);route.push({x,z,s:length});
}
for(let i=0;i<nodes.length;i++){
 const j=(i+1)%nodes.length,a=exits[i],b=entries[j],d=Math.hypot(b.x-a.x,b.z-a.z);
 straights.push({start:length,length:d});
 const steps=Math.ceil(d);
 for(let k=0;k<steps;k++){const t=k/steps;add(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t);}
 const curve=nodes[j],end=exits[j],count=130;
 for(let k=0;k<count;k++){const t=k/count,u=1-t;add(u*u*b.x+2*u*t*curve.x+t*t*end.x,u*u*b.z+2*u*t*curve.z+t*t*end.z);}
}
add(route[0].x,route[0].z);
export const moonLength=length;
export function moonPointAt(distance:number):StuntPoint{
 const d=((distance%length)+length)%length;let lo=0,hi=route.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(route[mid].s<=d)lo=mid;else hi=mid;}
 const a=route[lo],b=route[hi],t=(d-a.s)/(b.s-a.s),dir=unit(a,b);
 return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,dx:dir.x,dz:dir.z,nx:-dir.z,nz:dir.x};
}
export const moonRoadSamples=Array.from({length:Math.ceil(moonLength)},(_,i)=>moonPointAt(i*moonLength/Math.ceil(moonLength)));
const gridSize=40,routeGrid=new Map<string,number[]>();
for(let i=0;i<route.length-1;i++){const a=route[i],key=Math.floor(a.x/gridSize)+':'+Math.floor(a.z/gridSize);const list=routeGrid.get(key)??[];list.push(i);routeGrid.set(key,list);}
export function moonNearest(x:number,z:number){
 const ix=Math.floor(x/gridSize),iz=Math.floor(z/gridSize);let nearest=Infinity,s=0;
 for(let a=ix-2;a<=ix+2;a++)for(let b=iz-2;b<=iz+2;b++){
  const list=routeGrid.get(a+':'+b);if(!list)continue;
  for(const i of list){const p=route[i],q=route[i+1],dx=q.x-p.x,dz=q.z-p.z,t=Math.max(0,Math.min(1,((x-p.x)*dx+(z-p.z)*dz)/(dx*dx+dz*dz))),dist=(x-p.x-dx*t)**2+(z-p.z-dz*t)**2;
   if(dist<nearest){nearest=dist;s=p.s+t*(q.s-p.s);}
  }
 }
 return {distance:Math.sqrt(nearest),s};
}
const jump=(i:number,at:number,height:number)=>({distance:straights[i].start+at,approach:36,descent:66,height});
export const moonJumps=[jump(0,78,4.6),jump(2,26,3.8),jump(3,62,4.5)];
export function moonRoadHeight(s:number){
 let h=24+.8*Math.sin(s/moonLength*4*Math.PI);
 for(const j of moonJumps){const d=s-j.distance;if(d<0||d>j.approach+j.descent)continue;
  if(d<=j.approach){const t=d/j.approach;h+=j.height*(.2*t+.8*t*t);}
  else h+=j.height*(1-smooth(0,j.descent,d-j.approach));
 }
 return h;
}

type Crater={x:number;z:number;radius:number;depth:number;rim:number;seed:number};
const rng=seededRandom(511908);
export const moonCraters:Crater[]=[
 {x:-24,z:moonCenterZ+15,radius:178,depth:17,rim:8,seed:1},
 {x:-165,z:moonCenterZ-190,radius:102,depth:12,rim:5,seed:2},
 {x:182,z:moonCenterZ+115,radius:105,depth:13,rim:6,seed:3},
 {x:-420,z:moonCenterZ-220,radius:155,depth:17,rim:9,seed:4},
 {x:435,z:moonCenterZ-115,radius:128,depth:15,rim:8,seed:5},
 {x:110,z:moonCenterZ-560,radius:180,depth:17,rim:10,seed:6},
 {x:-110,z:moonCenterZ+545,radius:140,depth:14,rim:9,seed:7},
];
for(let i=0;i<110;i++){
 const x=(rng()-.5)*2230,z=moonCenterZ+(rng()-.5)*2290,r=12+rng()**1.8*103;
 if(moonNearest(x,z).distance<r*.62+14)continue;
 moonCraters.push({x,z,radius:r,depth:Math.min(13,r*.18),rim:Math.min(8,r*.09),seed:10+i});
}
const craterGrid=new Map<string,Crater[]>(),craterCell=128;
for(const c of moonCraters){
 const r=c.radius*1.4;
 for(let i=Math.floor((c.x-r)/craterCell);i<=Math.floor((c.x+r)/craterCell);i++)for(let j=Math.floor((c.z-r)/craterCell);j<=Math.floor((c.z+r)/craterCell);j++){
  const k=i+':'+j,list=craterGrid.get(k)??[];list.push(c);craterGrid.set(k,list);
 }
}
export function moonNaturalHeight(x:number,z:number){
 const list=craterGrid.get(Math.floor(x/craterCell)+':'+Math.floor(z/craterCell))??[];
 let floor=0,rim=0;
 for(const c of list){
  const dx=x-c.x,dz=z-c.z,r=Math.hypot(dx,dz);
  if(r>c.radius*1.39)continue;
  const a=Math.atan2(dz,dx),scale=1+.09*Math.sin(a*3+c.seed)+.045*Math.sin(a*7+c.seed*.7),d=r/(c.radius*scale);
  floor=Math.max(floor,c.depth*(1-smooth(.39,.92,d)));
  rim=Math.max(rim,c.rim*Math.exp(-((d-.98)**2)/.022)*(1+.11*Math.sin(a*5+c.seed)));
 }
 const far=smooth(420,830,Math.hypot(x,z-moonCenterZ));
 const relief=far*(35+30*displacementNoise(x*.006,0,z*.006,179));
 return Math.max(.4,25+displacementNoise(x*.025,0,z*.025,71)*2.1+displacementNoise(x*.08,0,z*.08,191)*.65+relief-floor+rim);
}
export function rawMoonHeight(x:number,z:number){
 const natural=moonNaturalHeight(x,z),p=moonNearest(x,z);
 if(p.distance>42)return natural;
 // Natural crater-shaped raised rim on both sides, with an irregular crest
 // and a smooth blend to the surrounding terrain. No artificial wall.
 const base=moonRoadHeight(p.s);
 const h=4.3+1.15*Math.sin(p.s*.031)+.75*Math.sin(p.s*.086+1.6)+.40*displacementNoise(x*.22,0,z*.22,813);
 const crest=19+.85*Math.sin(p.s*.019+1.1);
 const ridge=h*Math.sin(Math.PI*smooth(11.9,crest,p.distance)*.5);
 const blend=1-smooth(crest+1,41,p.distance);
 return Math.max(.4,natural+(base+ridge-natural)*blend);
}
export const moonTileSize=48,moonCellSize=2,moonTileDivisions=24;
type Tile={x:number;z:number;heights:number[][]};
const tiles=new Map<string,Tile>();let initialized=false;
const floorX=(x:number)=>Math.floor(x/moonTileSize)*moonTileSize;
const ceilZ=(z:number)=>moonCenterZ+Math.ceil((z-moonCenterZ)/moonTileSize)*moonTileSize;
const key=(x:number,z:number)=>x+':'+z;
export function getMoonTiles(){
 if(initialized)return [...tiles.values()];initialized=true;
 for(let x=-480;x<480;x+=moonTileSize)for(let z=moonCenterZ+528;z>moonCenterZ-576;z-=moonTileSize){
  if(moonNearest(x+24,z-24).distance>104)continue;
  const heights=Array.from({length:25},(_,i)=>Array.from({length:25},(_,j)=>rawMoonHeight(x+i*moonCellSize,z-j*moonCellSize)));
  tiles.set(key(x,z),{x,z,heights});
 }
 return [...tiles.values()];
}
export function moonTileAt(x:number,z:number){if(!initialized)getMoonTiles();return tiles.get(key(floorX(x),ceilZ(z)));}
export function moonHeightAt(x:number,z:number){
 const tile=moonTileAt(x,z);if(!tile)return rawMoonHeight(x,z);
 const gx=(x-tile.x)/moonCellSize,gz=(tile.z-z)/moonCellSize,i=Math.min(23,Math.floor(gx)),j=Math.min(23,Math.floor(gz)),u=gx-i,v=gz-j;
 const a=tile.heights[i][j],b=tile.heights[i+1][j],c=tile.heights[i][j+1],d=tile.heights[i+1][j+1];
 return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
}
export function moonLost(x:number,y:number,z:number){return y<1||moonNearest(x,z).distance>49;}

export const moonGates=[
 ...straights.flatMap((s,i)=>i===straights.length-1?[{distance:s.start+s.length*.48,name:'Montes Apeninos'},{distance:s.start+s.length+20,name:'Última curva'}]:[{distance:s.start+s.length+20,name:['Mar da Tranquilidade','Cratera de Tycho','Planície lunar','Mar das Chuvas','Cráter Copérnico'][i]}]),
 {distance:moonLength+18,name:'Meta'}
].map(({distance,name})=>({...moonPointAt(distance),distance,name,halfWidth:moonCourse.width/2}));
const start=moonPointAt(6);
export const moonSpawn={x:start.x-start.nx*2.6,z:start.z-start.nz*2.6,y:moonRoadHeight(6)+1.5,yaw:Math.atan2(-start.dx,-start.dz)};

// An icosphere subdivision gives 80 convex triangular faces. The vertices
// are shared between the visible boulders and Cannon's convex hulls.
type V=[number,number,number];
const phi=(1+Math.sqrt(5))/2;
const norm=(p:V):V=>{const d=Math.hypot(...p);return [p[0]/d,p[1]/d,p[2]/d];};
export const moonRockVertices:V[]=[[-1,phi,0],[1,phi,0],[-1,-phi,0],[1,-phi,0],[0,-1,phi],[0,1,phi],[0,-1,-phi],[0,1,-phi],[phi,0,-1],[phi,0,1],[-phi,0,-1],[-phi,0,1]].map(p=>norm(p as V));
const icoFaces=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
const midpointMap=new Map<string,number>();
function midpoint(a:number,b:number){const k=Math.min(a,b)+':'+Math.max(a,b);let id=midpointMap.get(k);if(id!==undefined)return id;const p=moonRockVertices[a],q=moonRockVertices[b];id=moonRockVertices.length;moonRockVertices.push(norm([p[0]+q[0],p[1]+q[1],p[2]+q[2]]));midpointMap.set(k,id);return id;}
export const moonRockFaces:number[][]=[];
for(const [a,b,c] of icoFaces){const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a);moonRockFaces.push([a,ab,ca],[b,bc,ab],[c,ca,bc],[ab,bc,ca]);}
export type MoonRock={x:number;y:number;z:number;rx:number;ry:number;rz:number;yaw:number;shade:number;hazard:boolean;collider:boolean};
let rocks:MoonRock[]|null=null;
export function getMoonRocks(){
 if(rocks)return rocks;
 const list:MoonRock[]=[],random=seededRandom(691872);
 function addRock(x:number,z:number,rx:number,ry:number,rz:number,hazard:boolean,collider:boolean){
  if(list.some(r=>Math.hypot(x-r.x,z-r.z)<Math.max(rx,rz)+Math.max(r.rx,r.rz)+1.1))return;
  const y=moonHeightAt(x,z)+ry*.66;list.push({x,y,z,rx,ry,rz,yaw:random()*Math.PI*2,shade:random(),hazard,collider});
 }
 // Stagger the obstacles from side to side. The racing line stays wide enough
 // for every vehicle and no boulder sits on a jump lip or its landing area.
 for(let i=0;i<straights.length;i++){
  const s=straights[i];
  for(const at of (s.length<150?[s.length*.5]:[s.length*.37,s.length*.73])){
   const d=s.start+at;if(d<45||d>moonLength-40||moonJumps.some(j=>d>j.distance-18&&d<j.distance+j.approach+j.descent+45))continue;
   const p=moonPointAt(d),side=(i+Math.round(at))%2===0?1:-1,lateral=side*(9.75+random()*.70);
   addRock(p.x+p.nx*lateral,p.z+p.nz*lateral,2.4+random()*.8,2.4+random()*1.4,2.7+random()*.9,true,true);
  }
 }
 for(let s=12;s<moonLength;s+=23){
  const p=moonPointAt(s),side=random()<.5?-1:1,d=(18.0+random()*17)*side;
  addRock(p.x+p.nx*d,p.z+p.nz*d,1.3+random()*3.5,1.4+random()*4,1.4+random()*3,false,true);
 }
 for(let i=0;i<380;i++){
  const x=(random()-.5)*1740,z=moonCenterZ+(random()-.5)*1830;
  if(moonNearest(x,z).distance<37)continue;
  const size=1+random()**2*9;addRock(x,z,size,size*(.58+random()*.40),size*(.6+random()*.35),false,false);
 }
 rocks=list;return list;
}
