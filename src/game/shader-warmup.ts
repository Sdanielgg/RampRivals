import * as THREE from 'three';

type Drawable=THREE.Object3D & {geometry:THREE.BufferGeometry;material:THREE.Material|THREE.Material[]};
type Mapper=(object:Drawable)=>THREE.Material|THREE.Material[]|undefined;

/** Compile on the renderer's real cache, not on cloned materials or a second
 * GL context. This includes hidden LODs and particles without drawing them.
 * A shader variant depends on both its material and its geometry/object flags. */
export function shaderObjects(roots:readonly THREE.Object3D[]){
  const result:Drawable[]=[];
  for(const root of roots)root.traverse(o=>{
    const mesh=o as Partial<Drawable>;
    if(mesh.geometry&&mesh.material)result.push(o as Drawable);
  });
  return result;
}
function variant(o:Drawable){
  const g=o.geometry,attributes=g.attributes,morph=g.morphAttributes;
  const instance=o as THREE.InstancedMesh;
  return [o.type,instance.isInstancedMesh?1:0,instance.instanceColor?1:0,instance.morphTexture?1:0,
    attributes.tangent?1:0,attributes.color?.itemSize??0,attributes.uv?1:0,
    morph.position?.length??0,morph.normal?.length??0,morph.color?.length??0].join(':');
}
export function withShaderTarget<T>(renderer:THREE.WebGLRenderer,target:THREE.WebGLRenderTarget|null,callback:()=>T):T{
  const previous=renderer.getRenderTarget();
  try{renderer.setRenderTarget(target);return callback();}
  finally{renderer.setRenderTarget(previous);}
}

/** Three r162's compile() traverses objects for materials but does not draw
 * them. A non-owning traversal view keeps original parents, visibility,
 * transforms and materials intact, including when a load is cancelled. */
export function* compileShaderSteps(renderer:THREE.WebGLRenderer,camera:THREE.Camera,
  targetScene:THREE.Scene,objects:readonly Drawable[],target:THREE.WebGLRenderTarget|null,
  stage='A compilar shaders',map?:Mapper){
  const seen=new Map<THREE.Material,Set<string>>();
  const batch:Drawable[]=[];
  const view=new THREE.Group();
  view.traverse=callback=>{for(const object of batch)callback(object);};
  function flush(){
    if(!batch.length)return;
    withShaderTarget(renderer,target,()=>renderer.compile(view,camera,targetScene));
    batch.length=0;
  }
  for(const object of objects){
    const material=map?map(object):object.material;
    if(!material)continue;
    const key=variant(object);
    for(const m of Array.isArray(material)?material:[material]){
      let keys=seen.get(m);if(!keys){keys=new Set();seen.set(m,keys);}
      if(keys.has(key))continue;keys.add(key);
      // Compile using the actual material and original object's shader
      // flags. A shallow view is needed only for a multi-material or mask.
      const drawable=material===object.material&&!Array.isArray(material)?object:Object.assign(Object.create(object),{material:m});
      batch.push(drawable);
      if(batch.length>=12){yield stage;flush();}
    }
  }
  if(batch.length){yield stage;flush();}
}
const linked=new WeakSet<object>();
export function shaderWarmupStats(renderer:THREE.WebGLRenderer){
  const programs=renderer.info.programs??[];
  return {programs:programs.length,linked:programs.filter(p=>linked.has(p)).length};
}
/** compile() submits GL programs. On devices without parallel shader
 * compilation the driver may otherwise defer the link/introspection until
 * the first draw. Resolve the real cached program's uniforms in loading. */
export function* linkShaderSteps(renderer:THREE.WebGLRenderer){
  for(const program of renderer.info.programs??[]){
    if(linked.has(program))continue;
    yield 'A finalizar shaders';
    program.getUniforms();
    linked.add(program);
  }
}
