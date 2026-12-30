import * as THREE from 'three';
import { renderDimensions } from './dynamic-resolution';
import { withShaderTarget } from './shader-warmup';

type Size={width:number;height:number};

/** Expo's native default framebuffer can be unsuitable for copyTexSubImage2D
 * (including iOS multisampling/resolve issues). Render the world directly into
 * a lower-resolution, single-sample color/depth target. Present its texture in
 * one inexpensive bilinear pass. No framebuffer copy or synchronous readback.
 * The native HUD is outside this target and remains at screen resolution.
 */
export function createNativeFrameTarget(renderer:THREE.WebGLRenderer){
  const target=new THREE.WebGLRenderTarget(1,1,{
    type:THREE.UnsignedByteType,depthBuffer:true,stencilBuffer:false,
    minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false,
  });
  target.samples=0;target.texture.name='Mobile world color';
  const glowTarget=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false});
  const geometry=new THREE.PlaneGeometry(2,2);
  const glowMaterial=new THREE.ShaderMaterial({
    uniforms:{worldImage:{value:target.texture},stepSize:{value:new THREE.Vector2()}},
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
    fragmentShader:`uniform sampler2D worldImage;uniform vec2 stepSize;varying vec2 vUv;
      vec3 bright(vec2 uv){vec3 c=texture2D(worldImage,clamp(uv,vec2(0.0),vec2(1.0))).rgb;return c*smoothstep(.57,.97,max(c.r,max(c.g,c.b)));}
      void main(){vec3 c=bright(vUv)*.24;
        c+=(bright(vUv+vec2(stepSize.x,0.0))+bright(vUv-vec2(stepSize.x,0.0))+bright(vUv+vec2(0.0,stepSize.y))+bright(vUv-vec2(0.0,stepSize.y)))*.13;
        c+=(bright(vUv+stepSize)+bright(vUv-stepSize)+bright(vUv+vec2(stepSize.x,-stepSize.y))+bright(vUv+vec2(-stepSize.x,stepSize.y)))*.06;
        gl_FragColor=vec4(c,1.0);}`,
    depthTest:false,depthWrite:false,toneMapped:false,
  });
  const material=new THREE.ShaderMaterial({
    uniforms:{worldImage:{value:target.texture},glowImage:{value:glowTarget.texture},glowStrength:{value:0}},
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
    // Three renders offscreen in linear light. Apply display tone mapping and
    // color-space conversion only when drawing to the actual screen.
    fragmentShader:`uniform sampler2D worldImage;uniform sampler2D glowImage;uniform float glowStrength;
      varying vec2 vUv;
      void main(){
        vec3 c=texture2D(worldImage,vUv).rgb;
        if(glowStrength>0.0)c+=texture2D(glowImage,vUv).rgb*glowStrength;
        gl_FragColor=vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    toneMapped:true,depthTest:false,depthWrite:false,
  });
  const scene=new THREE.Scene(),camera=new THREE.Camera();
  const quad=new THREE.Mesh(geometry,material);quad.frustumCulled=false;scene.add(quad);
  let enabled=true,checked=false,glow=false,glowSupported=true,glowChecked=false;
  function screen(full:Size){
    renderer.setRenderTarget(null);
    renderer.setViewport(0,0,full.width,full.height);
    renderer.setScissor(0,0,full.width,full.height);
    renderer.setScissorTest(false);
  }
  function bind(size:Size){
    if(target.width!==size.width||target.height!==size.height){
      target.setSize(size.width,size.height);checked=false;
    }
    try{
      renderer.setRenderTarget(target);
      if(!checked){
        const gl=renderer.getContext();
        if(typeof gl.checkFramebufferStatus==='function'&&gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){enabled=false;return false;}
        checked=true;
      }
      return true;
    }catch{enabled=false;return false;}
  }
  function prepareGlow(size:Size){
    material.uniforms.glowStrength.value=0;
    if(!glow||!glowSupported)return;
    const ratio=Math.min(1,256/Math.max(size.width,size.height)),w=Math.max(1,Math.round(size.width*ratio)),h=Math.max(1,Math.round(size.height*ratio));
    if(glowTarget.width!==w||glowTarget.height!==h){glowTarget.setSize(w,h);glowChecked=false;}
    try{
      renderer.setRenderTarget(glowTarget);
      if(!glowChecked){const gl=renderer.getContext();if(typeof gl.checkFramebufferStatus==='function'&&gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){glowSupported=false;return;}glowChecked=true;}
      glowMaterial.uniforms.stepSize.value.set(1.5/w,1.5/h);
      quad.material=glowMaterial;renderer.render(scene,camera);material.uniforms.glowStrength.value=.47;
    }catch{glowSupported=false;}finally{quad.material=material;}
  }
  return {
    get enabled(){return enabled;},
    get shaderTarget(){return enabled?target:null;},
    *precompileSteps(){
      if(!enabled)return;
      try{
        if(glow&&glowSupported){yield 'A preparar bloom';quad.material=glowMaterial;withShaderTarget(renderer,glowTarget,()=>renderer.compile(scene,camera));}
        yield 'A preparar apresentação';quad.material=material;withShaderTarget(renderer,null,()=>renderer.compile(scene,camera));
      }finally{quad.material=material;}
    },
    setGlow(value:boolean){glow=value;},
    render(full:Size,scale:number,resize:(size:Size)=>void,draw:()=>void){
      const size=renderDimensions(full.width,full.height,scale);
      if(enabled&&size.width<=renderer.capabilities.maxTextureSize&&size.height<=renderer.capabilities.maxTextureSize){
        try{
          if(bind(size)){
            resize(size);
            draw();
            prepareGlow(size);
            screen(full);
            renderer.render(scene,camera);
            return size;
          }
        }finally{screen(full);}
      }else enabled=false;
      // Preserve playability if native render targets fail. Unlike the copy
      // fallback, no extra world draw is needed when allocation is incomplete.
      enabled=false;screen(full);resize(full);draw();return full;
    },
    dispose(){target.dispose();glowTarget.dispose();geometry.dispose();material.dispose();glowMaterial.dispose();},
  };
}
