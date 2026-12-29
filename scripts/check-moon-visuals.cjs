/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three');
const cache=new Map();
function load(name){if(cache.has(name))return cache.get(name).exports;const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);return mod.exports;}
const {createMoonScene,moonRockGeometry}=load('moon-scene'),{createProceduralTextures}=load('procedural-textures'),{createStuntParticles}=load('stunt-particles');
const {moonLength,moonHeightAt,moonPointAt,moonGates,moonBakeBounds,moonSunOffset,getMoonRocks,moonRockFaces}=load('moon-course');
const {createMoonSkyMaps,earthPixels,moonEarthDirection,moonEarthRadius}=load('moon-sky'),{createSky,applySkyProfile}=load('sky'),{createAtmosphereNoise}=load('atmosphere-noise');
const {courseWeather}=load('course-weather'),{collectStaticCasters,createBakedLighting,applyBakedLighting}=load('baked-lighting');
const textures=createProceduralTextures(true),weather=courseWeather('moon',false);
assert.equal(weather.fogDensity,0);assert.equal(weather.mistScale,0);assert(moonEarthRadius>.1&&moonEarthDirection.y>.08);
const earth=earthPixels(128,64);let ocean=0,land=0,ice=0;
for(let i=0;i<earth.length;i+=4){if(earth[i+2]>earth[i]+40)ocean++;if(earth[i+1]>earth[i+2]+15||earth[i]>earth[i+2]+30)land++;if(earth[i]>205&&earth[i+1]>210&&earth[i+2]>220)ice++;}
assert(ocean>1000&&land>500&&ice>200);const maps=createMoonSkyMaps();assert(maps.starMap.image.data.some((p,i)=>i%4===0&&p>180));maps.dispose();
const atmosphere=createAtmosphereNoise(),sky=createSky(atmosphere);applySkyProfile(sky,'moon',null,false);assert.equal(sky.material.uniforms.moonMode.value,1);assert(sky.material.uniforms.moonEarth.value.isTexture);assert(sky.material.fragmentShader.includes('earthRadius'));applySkyProfile(sky,'stunt',null,false);assert.equal(sky.material.uniforms.moonMode.value,0);sky.material.dispose();sky.geometry.dispose();atmosphere.dispose();
const high=moonRockGeometry(false),low=moonRockGeometry(true);assert.equal(low.attributes.position.count/3,moonRockFaces.length);assert(high.attributes.position.count>low.attributes.position.count);high.dispose();low.dispose();
const dust=createStuntParticles(),p=moonPointAt(30),wheel={isInContact:true,raycastResult:{hasHit:true,hitPointWorld:{x:p.x,y:moonHeightAt(p.x,p.z),z:p.z},hitNormalWorld:{x:0,y:1,z:0}},chassisConnectionPointLocal:{x:.96,y:0,z:0}};
for(let i=0;i<30;i++)dust.update(1/60,[wheel,wheel,wheel,wheel],{x:0,y:0,z:-20},{x:1,y:0,z:0},true,false,true);
assert(dust.counts().dust>0&&dust.counts().dirt>0&&dust.counts().water===0);
const color=dust.points.geometry.attributes.particleColor.array;assert(Math.abs(color[0]-color[1])<.08,'Regolith particles are neutral grey');dust.dispose();
function analyze(mobile){
 const time=performance.now(),scene=createMoonScene(textures,true,mobile);scene.group.visible=true;scene.update(0);
 const surfaceKinds=new Set();let count=0,frozen=0,rockCount=0,markCount=0;scene.group.traverse(o=>{if(o.isMesh){count++;if(o.userData.courseSurface){surfaceKinds.add(o.userData.courseSurface);assert.equal(o.material.map,scene.surfaceMaps.atlas.texture);assert(o.geometry.attributes.uv);}if(!o.matrixAutoUpdate&&!o.matrixWorldAutoUpdate)frozen++;if(o.userData.moonRock)rockCount+=o.count??1;if(o.name==='Marcações no pó lunar')markCount++;assert(o.geometry.attributes.position.count>0);}});
 assert.deepEqual([...surfaceKinds].sort(),['lunarBasalt','regolith','wornPaint']);assert.equal(rockCount,getMoonRocks().length);assert(markCount>5);if(mobile)assert.equal(frozen,count);
 const baked=createBakedLighting(collectStaticCasters(scene.group),'moon',moonBakeBounds,moonSunOffset);applyBakedLighting(scene.group,baked);
 const camera=new THREE.PerspectiveCamera(68,2556/1179,.1,weather.far),samples=[];
 for(let i=0;i<16;i++){
  const p=moonPointAt(10+i*moonLength/16),next=moonPointAt(28+i*moonLength/16);
  camera.position.set(p.x-p.dx*9.2,moonHeightAt(p.x,p.z)+4.2,p.z-p.dz*9.2);camera.lookAt(next.x,moonHeightAt(next.x,next.z)+1.4,next.z);camera.updateMatrixWorld(true);
  scene.group.updateMatrixWorld(true);const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  let draws=0,triangles=0,visibleRocks=0;scene.group.traverseVisible(o=>{if(o.isMesh&&(!o.frustumCulled||frustum.intersectsObject(o))){draws++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1);if(o.userData.moonRock)visibleRocks+=o.count??1;}});
  samples.push({draws,triangles,visibleRocks});
 }
 const avg=k=>Math.round(samples.reduce((v,s)=>v+s[k],0)/samples.length);
 const result={count,frozen,rockCount,markCount,draws:avg('draws'),triangles:avg('triangles'),peak:Math.max(...samples.map(s=>s.triangles)),ms:Math.round(performance.now()-time)};
 const halos=scene.group.children.filter(o=>o.isSprite);scene.update(1);assert(halos.length===2&&Math.hypot(halos[0].position.x-moonGates[1].x,halos[0].position.z-moonGates[1].z)<13);
 console.log(mobile?'Mobile lunar scene':'Desktop lunar scene',result);
 const geo=new Set(),mats=new Set();scene.group.traverse(o=>{if(o.isMesh){geo.add(o.geometry);if(o.isInstancedMesh)o.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])mats.add(m);}else if(o.isSprite)mats.add(o.material);});geo.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());baked.dispose();scene.surfaceMaps.dispose();return result;
}
const a=analyze(false),b=analyze(true);assert(b.draws<a.draws&&b.triangles<a.triangles);textures.dispose();console.log('PASS procedural stars, Earth, crater geometry, exact boulder hull detail, road markings, dust and mobile batches. Not a physical phone FPS test.');
