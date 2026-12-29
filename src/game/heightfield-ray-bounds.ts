import { AABB, Body, Heightfield, Quaternion, Vec3, type World } from 'cannon-es';

const batches=new WeakMap<World,(aabb:AABB)=>()=>void>();
const noop=()=>{};
/** Reuse the broadphase candidates across the tyre's rays. The caller must
 * supply a conservative union of all rays and finish synchronously. */
export function beginTerrainRayBatch(world:World,aabb:AABB){return batches.get(world)?.(aabb)??noop;}

/** Cannon 0.20 deliberately gives Heightfield an infinite world AABB. This
 * means all tiles are returned by every wheel ray's broadphase query, even
 * hundreds of metres away. Restrict only ray-query candidates to conservative
 * actual tile extents, leaving collision pairs, exact triangle intersections,
 * contact solving, sample rays, masks, and ordering unchanged.
 */
export function installHeightfieldRayBounds(world:World){
  const broadphase=world.broadphase,original=broadphase.aabbQuery.bind(broadphase);
  const bounds=new WeakMap<Body,AABB>();
  const q=new Quaternion(),offset=new Vec3(),point=new Vec3();
  function finiteBounds(body:Body){
    if(body.type!==Body.STATIC||body.shapes.length!==1||!(body.shapes[0] instanceof Heightfield))return null;
    const cached=bounds.get(body);if(cached)return cached;
    const shape=body.shapes[0];
    if(shape.minValue===null||shape.maxValue===null)return null;
    const x=(shape.data.length-1)*shape.elementSize,y=(shape.data[0].length-1)*shape.elementSize;
    // Cannon builds each triangle as a convex pillar; its bottom is
    // h-abs(h)-1, h >= minValue. Include the whole pillar, not just the surface.
    const bottom=Math.min(-1,2*shape.minValue-1),top=shape.maxValue;
    body.quaternion.mult(body.shapeOrientations[0],q);
    body.quaternion.vmult(body.shapeOffsets[0],offset);offset.vadd(body.position,offset);
    const box=new AABB();
    box.lowerBound.set(Infinity,Infinity,Infinity);box.upperBound.set(-Infinity,-Infinity,-Infinity);
    for(const i of [0,x])for(const j of [0,y])for(const k of [bottom,top]){
      point.set(i,j,k);q.vmult(point,point);point.vadd(offset,point);
      box.lowerBound.x=Math.min(box.lowerBound.x,point.x);
      box.lowerBound.y=Math.min(box.lowerBound.y,point.y);
      box.lowerBound.z=Math.min(box.lowerBound.z,point.z);
      box.upperBound.x=Math.max(box.upperBound.x,point.x);
      box.upperBound.y=Math.max(box.upperBound.y,point.y);
      box.upperBound.z=Math.max(box.upperBound.z,point.z);
    }
    const epsilon=.0001;
    box.lowerBound.x-=epsilon;box.lowerBound.y-=epsilon;box.lowerBound.z-=epsilon;
    box.upperBound.x+=epsilon;box.upperBound.y+=epsilon;box.upperBound.z+=epsilon;
    bounds.set(body,box);return box;
  }
  let active:Body[]|null=null;
  const cached:Body[]=[];
  const query:typeof broadphase.aabbQuery=function(queryWorld,aabb,result=[]){
    if(active&&queryWorld===world){
      // Each individual ray still gets exactly the bodies whose AABBs overlap
      // it, in the same order as the original broadphase's union result.
      for(const body of active){const box=finiteBounds(body)??body.aabb;if(box.overlaps(aabb))result.push(body);}
      return result;
    }
    const start=result.length;
    const candidates=original(queryWorld,aabb,result);
    let next=start;
    for(let i=start;i<candidates.length;i++){
      const body=candidates[i],box=finiteBounds(body);
      if(!box||box.overlaps(aabb))candidates[next++]=body;
    }
    candidates.length=next;
    return candidates;
  };
  broadphase.aabbQuery=query;
  batches.set(world,aabb=>{
    if(broadphase.aabbQuery!==query||active)return noop;
    cached.length=0;query(world,aabb,cached);active=cached;
    return ()=>{active=null;cached.length=0;};
  });
  return ()=>{active=null;batches.delete(world);broadphase.aabbQuery=original;};
}
