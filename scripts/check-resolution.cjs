/* global __dirname */
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),ts=require('typescript'),THREE=require('three');
const cache=new Map();
function load(name){
  if(cache.has(name))return cache.get(name).exports;
  const file=path.resolve(__dirname,'../src/game',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;cache.set(name,mod);
  mod.require=request=>request.startsWith('./')?load(request.slice(2)):Module.prototype.require.call(mod,request);
  mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);
  return mod.exports;
}
const {createResolutionScaler,renderDimensions,renderAdaptiveFrame}=load('dynamic-resolution');
const {createMotionBlur}=load('motion-blur');
const scaler=createResolutionScaler();
function feed(fps,seconds){for(let i=0;i<Math.round(fps*seconds);i++)scaler.sample(1/fps);}
feed(60,4);assert.equal(scaler.scale,1);
scaler.sample(.14);feed(60,2);assert.equal(scaler.scale,1,'Isolated hitch does not lower resolution');
feed(30,2);assert(scaler.scale<1&&scaler.scale>=.6,'Sustained low frame rate lowers resolution');
feed(24,12);assert.equal(scaler.scale,.6,'Resolution has a bounded floor');
scaler.pause();feed(60,1.2);assert.equal(scaler.scale,.6,'No immediate jump after pause');
scaler.sample(2);assert.equal(scaler.scale,.6,'Long background gaps ignored');
feed(60,20);assert.equal(scaler.scale,1,'Sustained fast frames restore native resolution');
feed(46,8);assert(scaler.scale<1);scaler.disable();feed(20,10);assert.equal(scaler.scale,1,'Copy failure disables scaling');
assert.deepEqual(renderDimensions(1280,720,.6),{width:768,height:432});
assert.deepEqual(renderDimensions(390,844,.8),{width:312,height:675});
assert.deepEqual(renderDimensions(1280,720,.1),{width:768,height:432});
assert.deepEqual(renderDimensions(1280,720,2),{width:1280,height:720});

// The native display never changes size. A scaled viewport/scissor applies
// to the actual scene only, then the final GPU copy covers the native viewport.
const full={width:1280,height:720};
let viewport=[],scissor=[],scissorTest=false,draws=[],presents=[],resizes=[],failures=0;
const renderer={setViewport(...v){viewport=v;},setScissor(...v){scissor=v;},setScissorTest(v){scissorTest=v;}};
const draw=()=>draws.push({viewport:[...viewport],scissor:[...scissor],scissorTest});
const resize=s=>resizes.push(s);
const present=upscale=>{assert.deepEqual(viewport,[0,0,1280,720]);assert(!scissorTest);presents.push(upscale);return true;};
const used=renderAdaptiveFrame(renderer,full,.7,resize,draw,present,()=>failures++);
assert.deepEqual(used,{width:896,height:504});assert.deepEqual(draws,[{viewport:[0,0,896,504],scissor:[0,0,896,504],scissorTest:true}]);assert.deepEqual(presents,[true]);assert.equal(failures,0);
draws=[];presents=[];resizes=[];
const fallback=renderAdaptiveFrame(renderer,full,.6,resize,draw,upscale=>{presents.push(upscale);assert(!scissorTest);return !upscale;},()=>failures++);
assert.deepEqual(fallback,full);assert.deepEqual(draws.map(d=>d.viewport),[[0,0,768,432],[0,0,1280,720]]);assert.deepEqual(presents,[true,false]);assert.equal(failures,1);assert.deepEqual(viewport,[0,0,1280,720]);assert(!scissorTest);
assert.throws(()=>renderAdaptiveFrame(renderer,full,.6,resize,()=>{throw Error('draw failure');},present,()=>{}));
assert.deepEqual(viewport,[0,0,1280,720]);assert(!scissorTest,'Viewport restored on exceptions');

// Both normal post-processing and reduced/no-grade mode reuse the same
// linear framebuffer copy, without resizing the UI or drawing buffer.
let copied=[],output=[],error=0;
const fake={autoClear:true,capabilities:{maxTextureSize:8192},getRenderTarget:()=>null,getContext:()=>({copyTexSubImage2D(){},getError:()=>error,NO_ERROR:0}),
  copyFramebufferToTexture(origin,texture){assert.deepEqual(origin.toArray(),[0,0]);copied.push([texture.image.width,texture.image.height]);assert.equal(texture.minFilter,THREE.LinearFilter);},
  render(scene){const m=scene.children[0].material;output.push({grade:m.uniforms.gradeEnabled.value,blur:m.uniforms.shutterStrength.value});}
};
const post=createMotionBlur(fake),camera=new THREE.PerspectiveCamera(54,16/9,.1,420),car=new THREE.Group();
camera.position.set(0,4,9);camera.lookAt(0,0,-4);camera.updateMatrixWorld(true);car.updateMatrixWorld(true);
assert(post.canPresentScaled(1280,720));
post.resize(896,504);assert(post.render(camera,car,0,1/60,false,true));assert.deepEqual(copied.at(-1),[896,504]);assert.equal(output.at(-1).grade,1);
post.setReduced(true);assert(post.render(camera,car,90,1/60,false,true));assert.deepEqual(output.at(-1),{grade:0,blur:0});
const count=copied.length;assert(post.render(camera,car,90,1/60,false,false));assert.equal(copied.length,count,'Native reduced mode needs no extra copy');
post.resize(768,432);error=1282;assert.equal(post.render(camera,car,0,1/60,false,true),false);assert(!post.canPresentScaled(1280,720));
post.dispose();
console.log('PASS dynamic resolution: hysteresis, slow/fast frames, pauses, native viewport, full-resolution HUD, reduced mode and failure recovery.');

const {createNativeFrameTarget}=load('native-frame-target');
const nativeScaler=createResolutionScaler(true);
assert.equal(nativeScaler.scale,.6,'Mobile begins at a safe render budget');
for(let i=0;i<20;i++)nativeScaler.sample(.32);
assert.equal(nativeScaler.scale,.6,'Very slow native frames stay at the lower resolution');
for(let i=0;i<1200;i++)nativeScaler.sample(1/60);
assert.equal(nativeScaler.scale,1,'Fast native frames can restore resolution');

let nativeTarget=null,worldDraws=[],nativePresents=[],nativeResizes=[],nativeGlow=[],nativeChecks=0,broken=false;
const fakeNative={
  capabilities:{maxTextureSize:8192},
  getContext:()=>({FRAMEBUFFER:1,FRAMEBUFFER_COMPLETE:2,checkFramebufferStatus(){nativeChecks++;return broken?0:2;}}),
  setRenderTarget(target){nativeTarget=target;},
  setViewport(){},setScissor(){},setScissorTest(){},
  render(scene){const mat=scene.children[0].material;assert(mat.uniforms.worldImage.value.isTexture);if(nativeTarget){nativeGlow.push([nativeTarget.width,nativeTarget.height]);assert(mat.uniforms.stepSize);return;}nativePresents.push(mat.uniforms.glowStrength.value);},
  copyFramebufferToTexture(){throw Error('Native path must never copy the default framebuffer');},
};
const nativeFrame=createNativeFrameTarget(fakeNative);
const phone={width:2556,height:1179};
const nativeDraw=()=>worldDraws.push(nativeTarget?[nativeTarget.width,nativeTarget.height,nativeTarget.samples]:null);
const nativeResize=s=>nativeResizes.push(s);
assert.deepEqual(nativeFrame.render(phone,.6,nativeResize,nativeDraw),{width:1534,height:707});
assert.deepEqual(worldDraws,[[1534,707,0]]);
assert.equal(nativeTarget,null);
assert.equal(nativePresents.length,1);
assert.equal(nativeChecks,1);
nativeFrame.render(phone,.6,nativeResize,nativeDraw);
assert.equal(nativeChecks,1,'No framebuffer status query each frame');
nativeFrame.setGlow(true);nativeFrame.render(phone,.6,nativeResize,nativeDraw);
assert.deepEqual(nativeGlow,[[256,118]]);assert.equal(worldDraws.length,3,'Image-based glow does not redraw the world');assert(nativePresents.at(-1)>0);
nativeFrame.setGlow(false);nativeFrame.render(phone,.6,nativeResize,nativeDraw);assert.equal(nativeGlow.length,1);assert.equal(nativePresents.at(-1),0);
broken=true;
assert.deepEqual(nativeFrame.render(phone,.7,nativeResize,nativeDraw),phone);
assert.equal(nativeFrame.enabled,false);
assert.equal(worldDraws.at(-1),null,'Framebuffer failure falls back to one full-resolution draw');
assert.equal(nativePresents.length,4);
assert.equal(nativeTarget,null);
nativeFrame.dispose();
console.log('PASS native render target: 2556x1179 -> 1534x707, zero framebuffer copies, no MSAA, one world draw, safe fallback.');