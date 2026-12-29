/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three');
const cache=new Map();
function load(name){if(cache.has(name))return cache.get(name).exports;const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);return mod.exports;}
const {createCityLightPool,cityLightActivationRadius,cityLightReach}=load('city-light-pool');
const {cityLightSources,cityLength,cityPointAt}=load('city-course');
const {cityTerraceLights}=load('city-streets');
const {createMobileCityBatches}=load('mobile-city-batches');
const sources=[...cityLightSources,...cityTerraceLights],position=new THREE.Vector3();
assert(cityLightActivationRadius>=100&&cityLightReach>=60);
const probe=createCityLightPool(new THREE.Group(),[{x:0,y:7,z:0,color:'#fff',strength:135}],true);
probe.update(position.set(100,1,0),true);
assert(probe.points[0].intensity>0&&probe.points[0].intensity<135,'Preload the lamp well before its visible light radius');
probe.update(position.set(130,1,0),true);assert.equal(probe.points[0].intensity,0);
probe.update(position.set(0,1,0),true);assert.equal(probe.points[0].intensity,135,'Respawn reinitializes before the first frame');

function measure(fps,mobile){
  const pool=createCityLightPool(new THREE.Group(),sources,mobile);
  const old=Array.from({length:mobile?2:5},()=>new THREE.PointLight('#fff',0,35,2));
  let oldX=Infinity,oldZ=Infinity,prev=null,prevOld=null,lastIntensity=[],lastPositions=[],switches=0,newMax=0,oldMax=0,newSquared=0,oldSquared=0,n=0;
  // Direct irradiance at a fixed point ahead of the car. Account for the
  // smooth physical cutoff used by Three's punctual light shader.
  const irradiance=(lights,target)=>lights.reduce((sum,l)=>{
    const d=l.position.distanceTo(target),falloff=Math.max(0,1-(d/l.distance)**4)**2/Math.max(d*d,.01);
    return sum+l.intensity*falloff;
  },0);
  const target=new THREE.Vector3();
  for(let tick=0;tick<=Math.ceil(cityLength/30*fps);tick++){
    const d=tick*30/fps,p=cityPointAt(d),next=cityPointAt(d+18);
    position.set(p.x,1,p.z);target.set(next.x,.2,next.z);
    pool.update(position,mobile,1/fps);
    assert.equal(pool.points.length,mobile?2:5);
    const active=new Set();
    pool.points.forEach((l,i)=>{
      const key=l.position.toArray().join(',');
      assert(l.intensity>=0&&l.intensity<=135&&l.distance===cityLightReach);
      if(lastPositions[i]!==undefined&&key!==lastPositions[i]){
        switches++;assert.equal(l.intensity,0,'Reassignment must begin at zero');
        assert(lastIntensity[i]<135*.045,'Old lamp must have faded almost to zero before reallocation');
      }
      if(l.intensity>0){assert(!active.has(key),'A physical lamp must not be assigned twice');active.add(key);}
      lastPositions[i]=key;lastIntensity[i]=l.intensity;
    });
    if((p.x-oldX)**2+(p.z-oldZ)**2>(mobile?64:9)){
      oldX=p.x;oldZ=p.z;
      const nearest=sources.map(s=>({s,d:(s.x-p.x)**2+(s.z-p.z)**2})).sort((a,b)=>a.d/Math.sqrt(a.s.strength)-b.d/Math.sqrt(b.s.strength));
      old.forEach((l,i)=>{const a=nearest[i];l.position.set(a.s.x,a.s.y,a.s.z);l.intensity=a.d<35**2?a.s.strength:0;});
    }
    const a=irradiance(pool.points,target),b=irradiance(old,target);
    if(prev!==null){const da=Math.abs(a-prev),db=Math.abs(b-prevOld);newMax=Math.max(newMax,da);oldMax=Math.max(oldMax,db);newSquared+=da*da;oldSquared+=db*db;n++;}
    prev=a;prevOld=b;
  }
  const result={fps,mobile,switches,peakBefore:+oldMax.toFixed(5),peakAfter:+newMax.toFixed(5),rmsBefore:+Math.sqrt(oldSquared/n).toFixed(5),rmsAfter:+Math.sqrt(newSquared/n).toFixed(5)};
  assert(switches>20,'The complete route exercises pool reuse');
  assert(newMax<oldMax*.8,'Peak illumination jump should fall');
  console.log(result);
}
measure(60,true);measure(30,true);measure(60,false);
const g=new THREE.Group(),geometry=new THREE.BoxGeometry(),material=new THREE.MeshStandardMaterial(),matrix=new THREE.Matrix4();
const bright=new THREE.InstancedMesh(geometry,material,2),ordinary=new THREE.InstancedMesh(geometry,material,2);
for(const mesh of [bright,ordinary]){
  mesh.userData.citySector=true;mesh.setMatrixAt(0,matrix.makeTranslation(0,0,0));mesh.setMatrixAt(1,matrix.makeTranslation(400,0,0));g.add(mesh);
}
bright.userData.cityLuminous=true;
createMobileCityBatches(g)(position.set(0,0,0));
assert.equal(bright.count,2,'Distant glowing fixtures remain drawn');assert.equal(ordinary.count,1,'Ordinary geometry keeps its existing culling radius');
geometry.dispose();material.dispose();bright.dispose();ordinary.dispose();
console.log('PASS increased activation radius, stable lamp identities, zero-intensity reassignment, bounded pool and distant emissive visibility.');
