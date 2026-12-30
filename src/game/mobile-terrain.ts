/**
 * Static, edge-locked terrain simplification for phone scenery.
 * Keep the original heightfield grid in the entire playable corridor.
 * Outside it, replace a patch by a centre fan only when all original grid
 * samples agree within the error budget. Every perimeter sample is retained,
 * so adjacent patches (and the fine/coarse terrain seam) cannot open cracks.
 * This affects visual triangles only, never Cannon heights or collision.
 */
export function appendMobileTerrain(
  divisions:number, height:(i:number,j:number)=>number,
  canSimplify:(i:number,j:number,size:number)=>number,
  vertex:(i:number,j:number)=>number, indices:number[],
  patchSize=8,
){
  const vertices=new Int32Array((divisions+1)**2);vertices.fill(-1);
  function point(i:number,j:number){
    const key=i*(divisions+1)+j;
    let v=vertices[key];
    if(v<0){v=vertex(i,j);vertices[key]=v;}
    return v;
  }
  function exact(i:number,j:number,size:number){
    for(let x=i;x<i+size;x++)for(let z=j;z<j+size;z++){
      const a=point(x,z),b=point(x+1,z),c=point(x,z+1),d=point(x+1,z+1);
      indices.push(a,b,c,b,d,c);
    }
  }
  function fan(i:number,j:number,size:number,tolerance:number){
    if(tolerance<=0||size<4)return false;
    const h=size/2,cx=i+h,cz=j+h,center=height(cx,cz);
    // Compare the radial linear interpolation of the exact perimeter.
    for(let x=i+1;x<i+size;x++)for(let z=j+1;z<j+size;z++){
      const dx=x-cx,dz=z-cz,span=Math.max(Math.abs(dx),Math.abs(dz));
      if(!span)continue;
      const t=span/h,ex=cx+dx/t,ez=cz+dz/t;
      const ix=Math.floor(ex),iz=Math.floor(ez);
      let edge:number;
      if(Math.abs(dx)>=Math.abs(dz)){
        const column=dx<0?i:i+size;
        edge=height(column,iz)+(height(column,Math.min(j+size,iz+1))-height(column,iz))*(ez-iz);
      }else{
        const row=dz<0?j:j+size;
        edge=height(ix,row)+(height(Math.min(i+size,ix+1),row)-height(ix,row))*(ex-ix);
      }
      if(Math.abs(height(x,z)-(center+(edge-center)*t))>tolerance)return false;
    }
    const rim:number[]=[];
    for(let k=0;k<size;k++)rim.push(point(i+k,j));
    for(let k=0;k<size;k++)rim.push(point(i+size,j+k));
    for(let k=0;k<size;k++)rim.push(point(i+size-k,j+size));
    for(let k=0;k<size;k++)rim.push(point(i,j+size-k));
    const middle=point(cx,cz);
    rim.forEach((v,k)=>indices.push(middle,v,rim[(k+1)%rim.length]));
    return true;
  }
  function patch(i:number,j:number,size:number){
    const tolerance=canSimplify(i,j,size);
    if(fan(i,j,size,tolerance))return;
    if(tolerance>0&&size>=8&&size%2===0){
      const half=size/2;
      patch(i,j,half);patch(i+half,j,half);patch(i,j+half,half);patch(i+half,j+half,half);
    }else exact(i,j,size);
  }
  for(let i=0;i<divisions;i+=patchSize)for(let j=0;j<divisions;j+=patchSize){
    const size=Math.min(patchSize,divisions-i,divisions-j);
    // The map's current 24- and 4-division tiles divide evenly.
    patch(i,j,size);
  }
}
