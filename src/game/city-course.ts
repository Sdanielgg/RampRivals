
// Renderer-independent urban circuit. All road geometry and colliders derive from these metres.
import { featureHeight, type Feature, type StuntPoint, type StuntTerrainTile } from './stunt-course';

export const cityCourse={id:'city',name:'Cidade Néon',width:18,laps:3,countdown:3,recoveryPenalty:0} as const;
export const cityOriginX=1800, cityGrid=140;
export const cityBounds={minX:cityOriginX-160,maxX:cityOriginX+580,minZ:-440,maxZ:440} as const;
export const cityHalfRoad=9,cityRadius=36,citySidewalkInset=10.4;
type Point={x:number;z:number};
const nodes:Point[]=[[0,280],[0,-280],[280,-280],[280,-140],[140,-140],[140,0],[420,0],[420,280]].map(([x,z])=>({x:x+cityOriginX,z}));
const unit=(a:Point,b:Point)=>{const d=Math.hypot(b.x-a.x,b.z-a.z);return {x:(b.x-a.x)/d,z:(b.z-a.z)/d};};
const add=(a:Point,b:Point,s:number)=>({x:a.x+b.x*s,z:a.z+b.z*s});
const directions=nodes.map((p,i)=>unit(p,nodes[(i+1)%nodes.length]));
const entries=nodes.map((p,i)=>add(p,directions[(i+nodes.length-1)%nodes.length],-cityRadius));
const exits=nodes.map((p,i)=>add(p,directions[i],cityRadius));
type Curve={corner:Point;out:Point;sign:number};
const segments:{start:number;length:number;a:Point;b:Point;direction:Point;arc?:Curve}[]=[];
// Euler-style curvature ramps at both ends, with constant curvature through
// the centre. The tangent AND curvature meet the straight road continuously.
const transition=.17,steps=160;
function turnAngle(t:number){
  const fraction=t<transition?t*t/(2*transition*(1-transition)):t>1-transition?1-(1-t)**2/(2*transition*(1-transition)):(t-transition/2)/(1-transition);
  return fraction*Math.PI/2;
}
const curveSamples=[{x:0,z:0}];
for(let i=0;i<steps;i++){
  const a=turnAngle((i+.5)/steps),p=curveSamples[i];curveSamples.push({x:p.x+Math.cos(a)/steps,z:p.z+Math.sin(a)/steps});
}
const curveScale=cityRadius/curveSamples[steps].x,curveLength=curveScale;
export const cityCurves:{corner:Point;start:number;length:number;sign:number;incoming:Point;out:Point}[]=[];
let length=0;
for(let i=0;i<nodes.length;i++){
  const n=(i+1)%nodes.length,a=exits[i],b=entries[n],direction=directions[i];
  const d=Math.hypot(b.x-a.x,b.z-a.z);
  segments.push({start:length,length:d,a,b,direction});length+=d;
  const out=directions[n],sign=Math.sign(direction.x*out.z-direction.z*out.x);
  cityCurves.push({corner:nodes[n],start:length,length:curveLength,sign,incoming:direction,out});
  segments.push({start:length,length:curveLength,a:b,b:exits[n],direction,arc:{corner:nodes[n],out,sign}});length+=curveLength;
}
export const cityLength=length;
export function cityPointAt(distance:number):StuntPoint{
  const d=((distance%cityLength)+cityLength)%cityLength,segment=segments.find(s=>d<s.start+s.length)!;
  const t=d-segment.start;
  if(segment.arc){
    const {out}=segment.arc,dir=segment.direction,u=t/segment.length,a=turnAngle(u),idx=Math.min(steps-1,Math.floor(u*steps)),f=u*steps-idx;
    const before=curveSamples[idx],after=curveSamples[idx+1],along=(before.x+(after.x-before.x)*f)*curveScale,lateral=(before.z+(after.z-before.z)*f)*curveScale;
    const dx=dir.x*Math.cos(a)+out.x*Math.sin(a),dz=dir.z*Math.cos(a)+out.z*Math.sin(a);
    return {x:segment.a.x+dir.x*along+out.x*lateral,z:segment.a.z+dir.z*along+out.z*lateral,dx,dz,nx:-dz,nz:dx};
  }
  const {a,direction:p}=segment;return {x:a.x+p.x*t,z:a.z+p.z*t,dx:p.x,dz:p.z,nx:-p.z,nz:p.x};
}
export const cityRoadSamples=Array.from({length:Math.ceil(cityLength)},(_,i)=>cityPointAt(i*cityLength/Math.ceil(cityLength)));
export function cityRouteDistance(x:number,z:number){
  let nearest=Infinity;
  for(const p of cityRoadSamples)nearest=Math.min(nearest,Math.hypot(x-p.x,z-p.z));
  return nearest;
}
function jump(name:string,i:number,along:number,approach:number,descent:number,height:number):Feature{
  const distance=segments[i*2].start+along;
  return {type:'jump',name,distance,approach,descent,height,origin:cityPointAt(distance)};
}
export const cityJumps=[
  jump('Salto da avenida',0,38,27,42,6.1),
  jump('Salto do mercado',0,178,28,44,6.5),
  jump('Salto do hotel',1,32,28,44,7.0),
  jump('Salto da galeria',5,32,28,44,6.6),
  jump('Salto do porto',7,24,28,44,7.2),
  jump('Salto final',7,164,29,44,6.7),
];
const smooth=(t:number)=>{const u=Math.max(0,Math.min(1,t));return u*u*(3-2*u);};
function rawHeight(x:number,z:number){
  let h=0;
  for(const f of cityJumps){
    const px=x-f.origin.x,pz=z-f.origin.z,lateral=Math.abs(px*f.origin.nx+pz*f.origin.nz);
    if(lateral>=14)continue;
    h=Math.max(h,featureHeight(f,px*f.origin.dx+pz*f.origin.dz)*(1-smooth((lateral-9.4)/4.6)));
  }
  return h;
}
export const cityTileSize=16;
const offset=.375,down=(x:number)=>Math.floor((x-offset)/cityTileSize)*cityTileSize+offset,up=(z:number)=>Math.ceil((z-offset)/cityTileSize)*cityTileSize+offset;
const key=(x:number,z:number)=>x+':'+z;
const tiles=new Map<string,StuntTerrainTile>();
for(const f of cityJumps){
  const end=add(f.origin,{x:f.origin.dx,z:f.origin.dz},f.approach+f.descent);
  const ex=Math.abs(f.origin.nx)*14,ez=Math.abs(f.origin.nz)*14;
  for(let x=down(Math.min(f.origin.x,end.x)-ex);x<up(Math.max(f.origin.x,end.x)+ex);x+=cityTileSize)
    for(let z=up(Math.max(f.origin.z,end.z)+ez);z>down(Math.min(f.origin.z,end.z)-ez);z-=cityTileSize){
      if(tiles.has(key(x,z)))continue;
      const heights=Array.from({length:cityTileSize+1},(_,i)=>Array.from({length:cityTileSize+1},(_,j)=>rawHeight(x+i,z-j)));
      if(heights.some(col=>col.some(h=>h>0)))tiles.set(key(x,z),{x,z,heights});
    }
}
export const cityTerrains=[...tiles.values()];
export function cityHeightAt(x:number,z:number){
  const tile=tiles.get(key(down(x),up(z)));if(!tile)return 0;
  const gx=x-tile.x,gz=tile.z-z,i=Math.min(cityTileSize-1,Math.floor(gx)),j=Math.min(cityTileSize-1,Math.floor(gz)),u=gx-i,v=gz-j;
  const a=tile.heights[i][j],b=tile.heights[i+1][j],c=tile.heights[i][j+1],d=tile.heights[i+1][j+1];
  return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
}
export function citySpawnFor(slot=0){
  const p=cityPointAt(6-Math.floor(slot/2)*7),lane=slot%2===0?-2.6:2.6;
  return {x:p.x+p.nx*lane,z:p.z+p.nz*lane,y:1.5,yaw:Math.atan2(-p.dx,-p.dz)};
}
export const citySpawn=citySpawnFor();
const cornerNames=['Mercado','Hotel','Galeria','Praça','Boulevard','Distrito Néon','Porto','Última curva'];
const checkpoints:{distance:number;name:string}[]=[];
for(let i=0;i<nodes.length;i++){
  const straight=segments[i*2],arc=segments[i*2+1];
  // Long launch zones have no mid-air respawn checkpoint.
  if(i===0)checkpoints.push({distance:straight.start+286,name:'Avenida central'});
  if(i===7)checkpoints.push({distance:straight.start+275,name:'Reta da marina'});
  checkpoints.push({distance:arc.start+arc.length*.55,name:cornerNames[i]});
}
checkpoints.push({distance:cityLength+18,name:'Meta'});
export const cityGates=checkpoints.map(({distance,name})=>({...cityPointAt(distance),name,distance,halfWidth:cityHalfRoad}));

// Intersections stay real cross streets. Only the unused racing exits receive
// physical barriers, matching the visible barriers in the city scene.
export const cityStreetX=Array.from({length:6},(_,i)=>cityOriginX+(i-1)*cityGrid);
export const cityStreetZ=Array.from({length:7},(_,i)=>(i-3)*cityGrid);
/** Each sidewalk polygon follows the new rounded inner curb exactly instead of overlapping the road. */
export const citySidewalks:Point[][]=[];
for(let ix=0;ix<cityStreetX.length-1;ix++)for(let iz=0;iz<cityStreetZ.length-1;iz++){
  const x0=cityStreetX[ix],x1=cityStreetX[ix+1],z0=cityStreetZ[iz],z1=cityStreetZ[iz+1],cx=(x0+x1)/2,cz=(z0+z1)/2;
  const corners=[{x:x0,z:z0},{x:x1,z:z0},{x:x1,z:z1},{x:x0,z:z1}];const polygon:Point[]=[];
  for(let i=0;i<4;i++){
    const c=corners[i],prev=corners[(i+3)%4],sx=Math.sign(cx-c.x),sz=Math.sign(cz-c.z);
    const curve=cityCurves.find(v=>v.corner.x===c.x&&v.corner.z===c.z&&(-v.incoming.x+v.out.x)===sx&&(-v.incoming.z+v.out.z)===sz);
    if(!curve){polygon.push({x:c.x+sx*citySidewalkInset,z:c.z+sz*citySidewalkInset});continue;}
    const edge=Array.from({length:49},(_,j)=>{const p=cityPointAt(curve.start+Math.min(curve.length-1e-8,j*curve.length/48));return {x:p.x+p.nx*curve.sign*citySidewalkInset,z:p.z+p.nz*curve.sign*citySidewalkInset};});
    const distance=(p:Point)=>prev.x===c.x?Math.abs(p.x-c.x-sx*citySidewalkInset):Math.abs(p.z-c.z-sz*citySidewalkInset);
    if(distance(edge[0])>distance(edge[edge.length-1]))edge.reverse();polygon.push(...edge);
  }
  citySidewalks.push(polygon);
}
const cardinals=[{x:0,z:-1},{x:1,z:0},{x:0,z:1},{x:-1,z:0}];
export type CityBarrier={x:number;z:number;y:number;yaw:number;length:number};
export const cityIntersections:{x:number;z:number;direction:Point;turn:boolean;closed:Point[]}[]=[];
export const cityBarriers:CityBarrier[]=[];
const junctions=new Map<string,{x:number;z:number;arms:Point[];direction:Point;turn:boolean}>();
for(let i=0;i<nodes.length;i++){
  const a=nodes[i],b=nodes[(i+1)%nodes.length],dir=directions[i],steps=Math.round(Math.hypot(b.x-a.x,b.z-a.z)/cityGrid);
  for(let step=0;step<steps;step++){
    const p=add(a,dir,step*cityGrid),prev=step===0?directions[(i+nodes.length-1)%nodes.length]:dir;
    junctions.set(key(p.x,p.z),{...p,arms:[{x:-prev.x,z:-prev.z},dir],direction:dir,turn:prev.x!==dir.x||prev.z!==dir.z});
  }
}
for(const j of junctions.values()){
  const closed=cardinals.filter(d=>!j.arms.some(a=>a.x===d.x&&a.z===d.z));
  cityIntersections.push({x:j.x,z:j.z,direction:j.direction,turn:j.turn,closed});
  for(const d of closed){
    const center=add(j,d,22);
    // Split each very visible barrier in three modules, all solid.
    for(const lane of [-6,0,6]){
      const x=center.x-d.z*lane,z=center.z+d.x*lane;
      cityBarriers.push({x,z,y:cityHeightAt(x,z)+.48,yaw:Math.atan2(-d.z,d.x),length:6.05});
    }
  }
}

export type CityBuilding={id:number;x:number;z:number;width:number;depth:number;height:number;style:number;colour:string;seed:number};
const palette=['#525c6b','#465364','#58616b','#374450','#75676a','#4a555e','#5b6275'];
function rng(seed:number){let state=seed>>>0;return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};}
const random=rng(29712);
export const cityBuildings:CityBuilding[]=[];
for(let ix=0;ix<cityStreetX.length-1;ix++)for(let iz=0;iz<cityStreetZ.length-1;iz++)for(let u=0;u<2;u++)for(let v=0;v<2;v++){
  const x=cityStreetX[ix]+(u?93:47)+(random()-.5)*3,z=cityStreetZ[iz]+(v?93:47)+(random()-.5)*3;
  const width=37+random()*6,depth=37+random()*6,style=Math.floor(random()*4);
  const height=Math.round((22+random()*48+(style===2?14:0))/3.5)*3.5;
  cityBuildings.push({id:cityBuildings.length,x,z,width,depth,height,style,colour:palette[Math.floor(random()*palette.length)],seed:Math.floor(random()*1e8)});
}
// Staggered streetlights, aligned with the pavement outside the race corridor.
export type CityLamp={x:number;z:number;y:number;color:string;strength:number};
export const cityStreetLamps:CityLamp[]=[];
for(const x of cityStreetX)for(let i=0;i<cityStreetZ.length-1;i++)for(let j=0;j<3;j++){
  const z=cityStreetZ[i]+25+j*44;
  for(const s of [-1,1])cityStreetLamps.push({x:x+s*12.7,z,y:6.9,color:'#ffc080',strength:135});
}
for(const z of cityStreetZ)for(let i=0;i<cityStreetX.length-1;i++)for(let j=0;j<3;j++){
  const x=cityStreetX[i]+25+j*44;
  for(const s of [-1,1])cityStreetLamps.push({x,z:z+s*12.7,y:6.9,color:'#a8dafa',strength:110});
}
// A few fixed signs per block, always on an outer facade facing a street.
export type CitySign={x:number;y:number;z:number;yaw:number;color:string;text:string;blade?:boolean};
const signNames=['HOTEL','NEON','METRO','CAFE','ARCADE','CINEMA','NOITE','MUSIC','PORTO','RAMPA','BAR','24H'];
const signColors=['#ff399f','#24d9ff','#a88aff','#ffc75e','#51e4c8'];
export const citySigns:CitySign[]=[];
for(const b of cityBuildings){
  if(b.id%2!==0&&b.id%5!==0)continue;
  const xMod=(b.x-cityOriginX+cityGrid*10)%cityGrid,zMod=(b.z+cityGrid*10)%cityGrid;
  const faceX=b.id%2===0,side=faceX?(xMod<70?-1:1):(zMod<70?-1:1);
  citySigns.push({x:b.x+(faceX?side*(b.width/2+.24):0),y:4.7,z:b.z+(faceX?0:side*(b.depth/2+.24)),yaw:faceX?side*Math.PI/2:side===1?0:Math.PI,color:signColors[b.id%signColors.length],text:signNames[b.id%signNames.length]});
}
// Blade signs project from the street-facing facade, readable along the
// avenue rather than only when looking directly at the building.
const bladeNames=['CAFE','ARCADE','METRO','HOTEL','BAR','NEON','CINEMA'];
for(const b of cityBuildings){
  const firstAvenue=Math.abs(b.x-cityOriginX)<65&&b.z>75&&b.z<255;
  if(!firstAvenue&&b.id%5!==0)continue;
  const xMod=(b.x-cityOriginX+cityGrid*10)%cityGrid,zMod=(b.z+cityGrid*10)%cityGrid;
  const axis=firstAvenue?0:b.id%2,side=axis===0?(xMod<70?-1:1):(zMod<70?-1:1);
  const x=b.x+(axis===0?side*(b.width/2+2.35):0),z=b.z+(axis===1?side*(b.depth/2+2.35):0);
  if(cityRouteDistance(x,z)<11.8)continue;
  citySigns.push({x,y:5.7,z,yaw:axis===0?0:Math.PI/2,color:signColors[(b.id+2)%signColors.length],text:bladeNames[b.id%bladeNames.length],blade:true});
}
export const cityLightSources:CityLamp[]=[...cityStreetLamps,...citySigns.map(s=>({x:s.x+Math.sin(s.yaw)*1.5,z:s.z+Math.cos(s.yaw)*1.5,y:s.y,color:s.color,strength:80}))];
