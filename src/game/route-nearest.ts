/** Exact nearest-point search over the same ordered grid window as before.
 * Prepare the neighboring occupied cells once instead of looking up 25–49
 * string keys for every terrain vertex. Conservative cell bounds reject
 * distant segments without changing tie order or floating point results.
 */
type RoutePoint={x:number;z:number;s:number};
type Segment={x:number;z:number;s:number;dx:number;dz:number;ds:number;length2:number};
type Bucket={minX:number;maxX:number;minZ:number;maxZ:number;segments:Segment[]};
export function createRouteNearest(route:readonly RoutePoint[],cellSize:number,radius:number){
 const rows=new Map<number,Map<number,Bucket>>();
 let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(let i=0;i<route.length-1;i++){
  const p=route[i],q=route[i+1],ix=Math.floor(p.x/cellSize),iz=Math.floor(p.z/cellSize);
  minX=Math.min(minX,ix);maxX=Math.max(maxX,ix);minZ=Math.min(minZ,iz);maxZ=Math.max(maxZ,iz);
  let row=rows.get(ix);if(!row){row=new Map();rows.set(ix,row);}
  let bucket=row.get(iz);if(!bucket){bucket={minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity,segments:[]};row.set(iz,bucket);}
  const dx=q.x-p.x,dz=q.z-p.z;
  bucket.segments.push({x:p.x,z:p.z,s:p.s,dx,dz,ds:q.s-p.s,length2:dx*dx+dz*dz});
  bucket.minX=Math.min(bucket.minX,p.x,q.x);bucket.maxX=Math.max(bucket.maxX,p.x,q.x);
  bucket.minZ=Math.min(bucket.minZ,p.z,q.z);bucket.maxZ=Math.max(bucket.maxZ,p.z,q.z);
 }
 minX-=radius;maxX+=radius;minZ-=radius;maxZ+=radius;
 const stride=maxZ-minZ+1,windows:Bucket[][]=[];
 for(let ix=minX;ix<=maxX;ix++)for(let iz=minZ;iz<=maxZ;iz++){
  const list:Bucket[]=[];
  for(let a=ix-radius;a<=ix+radius;a++)for(let b=iz-radius;b<=iz+radius;b++){
   const bucket=rows.get(a)?.get(b);if(bucket)list.push(bucket);
  }
  windows.push(list);
 }
 return (x:number,z:number)=>{
  const ix=Math.floor(x/cellSize),iz=Math.floor(z/cellSize);
  if(ix<minX||ix>maxX||iz<minZ||iz>maxZ||!Number.isFinite(ix+iz))return {distance:Infinity,s:0};
  let nearest=Infinity,s=0;
  for(const bucket of windows[(ix-minX)*stride+iz-minZ]){
   const bx=Math.max(0,bucket.minX-x,x-bucket.maxX),bz=Math.max(0,bucket.minZ-z,z-bucket.maxZ);
   if(bx*bx+bz*bz>nearest+1e-8)continue;
   for(const p of bucket.segments){
    const dx=x-p.x,dz=z-p.z,t=Math.max(0,Math.min(1,(dx*p.dx+dz*p.dz)/p.length2));
    const distance=(dx-t*p.dx)**2+(dz-t*p.dz)**2;
    if(distance<nearest){nearest=distance;s=p.s+t*p.ds;}
   }
  }
  return {distance:Math.sqrt(nearest),s};
 };
}
