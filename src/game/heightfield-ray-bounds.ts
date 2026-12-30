import { AABB, Body, Heightfield, Quaternion, SAPBroadphase, Vec3, type World } from 'cannon-es';

const batches=new WeakMap<World,(aabb:AABB)=>()=>void>();
const noop=()=>{};
const closerChecks=new WeakMap<World,(from:Vec3,to:Vec3,maxDistance:number)=>boolean>();
/** Conservative rejection only: actual intersections still use Cannon's ray. */
export function terrainRayMayImprove(world:World,from:Vec3,to:Vec3,maxDistance:number){return closerChecks.get(world)?.(from,to,maxDistance)??true;}
/** Reuse the broadphase candidates across the tyre's rays. The caller must
 * supply a conservative union of all rays and finish synchronously. */
export function beginTerrainRayBatch(world:World,aabb:AABB){return batches.get(world)?.(aabb)??noop;}

/** Cannon 0.20 deliberately gives Heightfield an infinite world AABB. This
 * means all tiles are returned by every wheel ray's broadphase query, even
 * hundreds of metres away. Restrict only ray-query candidates to conservative
 * actual tile extents, leaving collision pairs, exact triangle intersections,
 * contact solving, sample rays, masks, and ordering unchanged.
 */
export function installHeightfieldRayBounds(world:World,filterContacts=false){
  const broadphase=world.broadphase,original=broadphase.aabbQuery.bind(broadphase);
  const originalPairs=broadphase.collisionPairs.bind(broadphase);
  const bounds=new WeakMap<Body,AABB>();
  const compoundBounds=new WeakMap<Body,AABB[]>();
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
  function compoundMayOverlap(body:Body,box:AABB){
    if(!filterContacts||body.type!==Body.STATIC||body.shapes.length<2)return true;
    let boxes=compoundBounds.get(body);
    if(!boxes){
      boxes=body.shapes.map((shape,i)=>{
        const local=new AABB();
        body.quaternion.mult(body.shapeOrientations[i],q);
        body.quaternion.vmult(body.shapeOffsets[i],offset);offset.vadd(body.position,offset);
        shape.calculateWorldAABB(offset,q,local.lowerBound,local.upperBound);
        local.lowerBound.x-=.0001;local.lowerBound.y-=.0001;local.lowerBound.z-=.0001;
        local.upperBound.x+=.0001;local.upperBound.y+=.0001;local.upperBound.z+=.0001;
        return local;
      });
      compoundBounds.set(body,boxes);
    }
    for(const bounds of boxes)if(bounds.overlaps(box))return true;
    return false;
  }
  function possiblePair(a:Body,b:Body){
    const boxA=finiteBounds(a),boxB=finiteBounds(b);
    if(!boxA&&!boxB&&(!filterContacts||(a.shapes.length<2||a.type!==Body.STATIC)&&(b.shapes.length<2||b.type!==Body.STATIC)))return true;
    if(!boxA&&a.aabbNeedsUpdate)a.updateAABB();
    if(!boxB&&b.aabbNeedsUpdate)b.updateAABB();
    return (boxA??a.aabb).overlaps(boxB??b.aabb)&&compoundMayOverlap(a,boxB??b.aabb)&&compoundMayOverlap(b,boxA??a.aabb);
  }
  // New courses carry hundreds of finite static heightfields. Cannon's
  // unbounded heightfield sphere sends unnecessary tiles into narrowphase.
  // Keep the original pair order, masks and actual contact solver; discard
  // only pairs whose conservative world AABBs cannot possibly touch.
  if(filterContacts)broadphase.collisionPairs=(queryWorld,pairsA,pairsB)=>{
    const start=pairsA.length;
    // Solo worlds have one non-static body. The stock sweep visits every
    // static-static combination before rejecting it. Preserve its sorted
    // order and early break, but visit only pairs involving that one body.
    if(broadphase instanceof SAPBroadphase&&queryWorld===world){
      if(broadphase.dirty){broadphase.sortList();broadphase.dirty=false;}
      const bodies=broadphase.axisList;
      let dynamic=-1,multiple=false;
      for(let i=0;i<bodies.length;i++)if((bodies[i].type&Body.STATIC)===0){
        if(dynamic!==-1){multiple=true;break;}dynamic=i;
      }
      if(!multiple){
        if(dynamic<0)return;
        const car=bodies[dynamic];
        for(let i=0;i<dynamic;i++){
          const a=bodies[i];
          if(broadphase.needBroadphaseCollision(a,car)&&SAPBroadphase.checkBounds(a,car,broadphase.axisIndex)&&possiblePair(a,car))broadphase.intersectionTest(a,car,pairsA,pairsB);
        }
        for(let i=dynamic+1;i<bodies.length;i++){
          const b=bodies[i];
          if(!broadphase.needBroadphaseCollision(car,b))continue;
          if(!SAPBroadphase.checkBounds(car,b,broadphase.axisIndex))break;
          if(possiblePair(car,b))broadphase.intersectionTest(car,b,pairsA,pairsB);
        }
        return;
      }
    }
    originalPairs(queryWorld,pairsA,pairsB);
    let next=start;
    for(let i=start;i<pairsA.length;i++){
      const a=pairsA[i],b=pairsB[i];
      if(!possiblePair(a,b))continue;
      pairsA[next]=a;pairsB[next]=b;next++;
    }
    pairsA.length=next;pairsB.length=next;
  };
  let active:Body[]|null=null;
  const cached:Body[]=[];
  const query:typeof broadphase.aabbQuery=function(queryWorld,aabb,result=[]){
    if(active&&queryWorld===world){
      // Each individual ray still gets exactly the bodies whose AABBs overlap
      // it, in the same order as the original broadphase's union result.
      for(const body of active){const box=finiteBounds(body)??body.aabb;if(box.overlaps(aabb)&&compoundMayOverlap(body,aabb))result.push(body);}
      return result;
    }
    const start=result.length;
    const candidates=original(queryWorld,aabb,result);
    let next=start;
    for(let i=start;i<candidates.length;i++){
      const body=candidates[i],box=finiteBounds(body);
      if((!box||box.overlaps(aabb))&&compoundMayOverlap(body,aabb))candidates[next++]=body;
    }
    candidates.length=next;
    return candidates;
  };
  broadphase.aabbQuery=query;
  const shortBounds=new AABB();
  const eps=.0001;
  // Near-vertical tyre rays on these maps share fixed, axis-aligned 2 m
  // heightfield cells. A later tread sample can only win if it intersects
  // something before the best suspension length found so far. Test a
  // conservative maximum of the actual triangles over that short rectangle.
  // Non-terrain shapes (bridge, rails, rocks) always fall back to Cannon.
  if(filterContacts)closerChecks.set(world,(from,to,maxDistance)=>{
    if(!active||!Number.isFinite(maxDistance))return true;
    if(maxDistance<0)return false;
    const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z;
    const rayLength=Math.sqrt(dx*dx+dy*dy+dz*dz);
    if(rayLength<eps)return true;
    const t=Math.min(1,(maxDistance+eps)/rayLength);
    const x=from.x+dx*t,y=from.y+dy*t,z=from.z+dz*t;
    const minX=Math.min(from.x,x)-eps,maxX=Math.max(from.x,x)+eps;
    const minY=Math.min(from.y,y)-eps,maxY=Math.max(from.y,y)+eps;
    const minZ=Math.min(from.z,z)-eps,maxZ=Math.max(from.z,z)+eps;
    shortBounds.lowerBound.set(minX,minY,minZ);shortBounds.upperBound.set(maxX,maxY,maxZ);
    for(const body of active){
      if(!body.collisionResponse)continue;
      const bound=finiteBounds(body)??body.aabb;
      if(!bound.overlaps(shortBounds)||!compoundMayOverlap(body,shortBounds))continue;
      const h=body.shapes[0],q=body.quaternion,off=body.shapeOffsets[0],rotation=body.shapeOrientations[0];
      if(!(h instanceof Heightfield)||body.shapes.length!==1||
        Math.abs(q.x+Math.SQRT1_2)>1e-8||Math.abs(q.w-Math.SQRT1_2)>1e-8||Math.abs(q.y)+Math.abs(q.z)>1e-8||
        off.lengthSquared()>1e-12||Math.abs(rotation.w-1)>1e-8||Math.abs(rotation.x)+Math.abs(rotation.y)+Math.abs(rotation.z)>1e-8)return true;
      // The rectangular intersection lies within these cells. Its maximum
      // is at a corner or a crossing with the Cannon triangle diagonal.
      const e=h.elementSize,a=Math.max(0,(minX-body.position.x)/e),b=Math.min(h.data.length-1,(maxX-body.position.x)/e);
      const c=Math.max(0,(body.position.z-maxZ)/e),d=Math.min(h.data[0].length-1,(body.position.z-minZ)/e);
      if(a>b||c>d)continue;
      const ix0=Math.min(h.data.length-2,Math.floor(a)),ix1=Math.min(h.data.length-2,Math.floor(b));
      const iz0=Math.min(h.data[0].length-2,Math.floor(c)),iz1=Math.min(h.data[0].length-2,Math.floor(d));
      const limit=minY-body.position.y;
      for(let i=ix0;i<=ix1;i++)for(let j=iz0;j<=iz1;j++){
        const h00=h.data[i][j],h10=h.data[i+1][j],h01=h.data[i][j+1],h11=h.data[i+1][j+1];
        if(Math.max(h00,h10,h01,h11)<limit)continue;
        const loX=Math.max(0,a-i),hiX=Math.min(1,b-i),loZ=Math.max(0,c-j),hiZ=Math.min(1,d-j);
        const sample=(u:number,v:number)=>u+v<=1?h00+(h10-h00)*u+(h01-h00)*v:h11+(h01-h11)*(1-u)+(h10-h11)*(1-v);
        if(Math.max(sample(loX,loZ),sample(loX,hiZ),sample(hiX,loZ),sample(hiX,hiZ))>=limit)return true;
        const lo=Math.max(loX,1-hiZ),hi=Math.min(hiX,1-loZ);
        if(lo<=hi&&Math.max(h01+(h10-h01)*lo,h01+(h10-h01)*hi)>=limit)return true;
      }
    }
    return false;
  });
  batches.set(world,aabb=>{
    if(broadphase.aabbQuery!==query||active)return noop;
    cached.length=0;query(world,aabb,cached);active=cached;
    return ()=>{active=null;cached.length=0;};
  });
  return ()=>{active=null;batches.delete(world);closerChecks.delete(world);broadphase.aabbQuery=original;if(filterContacts)broadphase.collisionPairs=originalPairs;};
}
