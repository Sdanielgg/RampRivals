/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three');
const modules=new Map();
function load(name){if(modules.has(name))return modules.get(name).exports;const f=path.resolve(__dirname,'../src/game',name+'.ts'),m=new Module(f,module);m.filename=f;m.paths=module.paths;modules.set(name,m);m.require=r=>r.startsWith('./')?load(r.slice(2)):Module.prototype.require.call(m,r);m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);return m.exports;}
const {createRouteNearest}=load('route-nearest');
const route=[];let s=0;
for(let i=0;i<=400;i++){const t=i*2*Math.PI/400,x=150*Math.cos(t)-32,z=170*Math.sin(t)-40;if(i)s+=Math.hypot(x-route[i-1].x,z-route[i-1].z);route.push({x,z,s});}
for(const [size,radius] of [[32,3],[40,2]]){
 const fast=createRouteNearest(route,size,radius),grid=new Map();
 for(let i=0;i<route.length-1;i++){const p=route[i],k=Math.floor(p.x/size)+':'+Math.floor(p.z/size);const a=grid.get(k)??[];a.push(i);grid.set(k,a);}
 function original(x,z){const ix=Math.floor(x/size),iz=Math.floor(z/size);let nearest=Infinity,s=0;
  for(let a=ix-radius;a<=ix+radius;a++)for(let b=iz-radius;b<=iz+radius;b++)for(const i of grid.get(a+':'+b)??[]){
   const p=route[i],q=route[i+1],dx=q.x-p.x,dz=q.z-p.z,t=Math.max(0,Math.min(1,((x-p.x)*dx+(z-p.z)*dz)/(dx*dx+dz*dz))),d=(x-p.x-t*dx)**2+(z-p.z-t*dz)**2;
   if(d<nearest){nearest=d;s=p.s+t*(q.s-p.s);}
  }return {distance:Math.sqrt(nearest),s};
 }
 for(let x=-380;x<=300;x+=3.5)for(let z=-330;z<=300;z+=7.25)assert.deepEqual(fast(x,z),original(x,z));
}
const p=load('procedural-textures');
for(const kind of p.textureKinds){const color=p.texturePixels(kind);assert.deepEqual(p.roughnessPixels(kind,color),p.roughnessPixels(kind));assert.deepEqual(p.normalPixels(kind,color),p.normalPixels(kind));}
const {cachedCourseTerrain,courseTerrainCacheBytes}=load('course-terrain-cache');
let builds=0;
function build(){builds++;return {close:[new THREE.BoxGeometry(1,2,3)],far:[new THREE.PlaneGeometry(10,10)]};}
const first=cachedCourseTerrain('test',true,build),second=cachedCourseTerrain('test',true,build);
assert.equal(builds,1);assert.deepEqual(first.close[0].attributes.position.array,second.close[0].attributes.position.array);
assert.notEqual(first.close[0].attributes.position.array,second.close[0].attributes.position.array);
first.close[0].attributes.position.setX(0,9);first.close[0].dispose();
const third=cachedCourseTerrain('test',true,build);assert.deepEqual(third.close[0].attributes.position.array,second.close[0].attributes.position.array);
cachedCourseTerrain('test',false,build);assert.equal(builds,2);assert(courseTerrainCacheBytes()<=16*1024*1024);
console.log('PASS exact nearest points, identical material pixels, independent bounded geometry cache.');
