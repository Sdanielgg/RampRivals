import * as THREE from 'three';
import { cityBounds } from './city-course';
import { seededRandom } from './visual-theme';

export const rainCapacity=7200;
export const rainReducedCapacity=2400;

// Four static vertices per drop, with deterministic seeds. The shader handles
// falling, wind, recycling and billboard orientation; no per-drop CPU updates.
// Uint16 indices also work on the native WebGL1-compatible path.
export function createCityRain(streetLightMap:THREE.Texture){
  const random=seededRandom(291229),positions=new Float32Array(rainCapacity*12),
    seeds=new Float32Array(rainCapacity*16),indices=new Uint16Array(rainCapacity*6);
  for(let i=0;i<rainCapacity;i++){
    const seed=[random(),random(),random(),random()];
    for(let j=0;j<4;j++){
      positions.set([j%2?1:-1,j<2?0:1,0],(i*4+j)*3);
      seeds.set(seed,(i*4+j)*4);
    }
    const b=i*4;indices.set([b,b+1,b+2,b+2,b+1,b+3],i*6);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('rainSeed',new THREE.BufferAttribute(seeds,4));
  geometry.setIndex(new THREE.BufferAttribute(indices,1));

  const material=new THREE.ShaderMaterial({
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      rainTime:{value:0},streetLightMap:{value:streetLightMap},
      cityMin:{value:new THREE.Vector2(cityBounds.minX,cityBounds.minZ)},
      citySize:{value:new THREE.Vector2(cityBounds.maxX-cityBounds.minX,cityBounds.maxZ-cityBounds.minZ)},
    },
    transparent:true,depthTest:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    fog:true,blending:THREE.NormalBlending,
    vertexShader:`
      attribute vec4 rainSeed;
      uniform float rainTime;
      uniform vec2 cityMin,citySize;
      varying vec2 vRainUV,vLightUV;
      varying float vRainAlpha,vRainHeight;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        const float span=116.0;
        const float ceiling=38.0;
        // A world-anchored repeating volume is wrapped around the actual camera.
        // Moving the camera does not drag the droplets along with the car.
        float speed=mix(13.0,20.0,rainSeed.w);
        vec2 wind=vec2(2.1,0.65);
        vec2 relative=mod(rainSeed.xy*span+wind*rainTime-cameraPosition.xz+span*0.5,span)-span*0.5;
        float phase=fract(rainSeed.z-rainTime*speed/ceiling);
        vec3 world=vec3(cameraPosition.x+relative.x,phase*ceiling,cameraPosition.z+relative.y);
        vec4 mvPosition=viewMatrix*vec4(world,1.0);
        vec3 fall=normalize(mat3(viewMatrix)*vec3(wind.x,-speed,wind.y));
        vec2 right=vec2(-fall.y,fall.x)/max(length(fall.xy),0.001);
        float streakLength=mix(0.55,1.25,rainSeed.w);
        float halfWidth=mix(0.016,0.036,rainSeed.w);
        mvPosition.xyz-=fall*streakLength*position.y;
        mvPosition.xy+=right*position.x*halfWidth;
        gl_Position=projectionMatrix*mvPosition;
        vRainUV=position.xy;
        vLightUV=(world.xz-cityMin)/citySize;
        vRainHeight=world.y;
        float edge=1.0-smoothstep(span*0.40,span*0.49,max(abs(relative.x),abs(relative.y)));
        float vertical=smoothstep(0.0,0.8,world.y)*(1.0-smoothstep(35.0,38.0,world.y));
        float nearFade=smoothstep(1.7,4.0,length(world-cameraPosition));
        vRainAlpha=edge*vertical*nearFade*mix(0.28,0.59,rainSeed.w);
        #include <fog_vertex>
      }`,
    fragmentShader:`
      uniform sampler2D streetLightMap;
      varying vec2 vRainUV,vLightUV;
      varying float vRainAlpha,vRainHeight;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        float core=1.0-smoothstep(0.10,1.0,abs(vRainUV.x));
        float tail=smoothstep(0.0,0.12,vRainUV.y)*(1.0-smoothstep(0.22,1.0,vRainUV.y));
        float alpha=vRainAlpha*core*tail;
        if(alpha<0.008)discard;
        // Reuse the city's baked neon and streetlight pools, not another light pass.
        vec3 nearby=texture2D(streetLightMap,clamp(vLightUV,0.0,1.0)).rgb;
        float lampFalloff=1.0-smoothstep(5.0,18.0,vRainHeight);
        vec3 color=vec3(0.17,0.24,0.36)+nearby*lampFalloff*1.65;
        gl_FragColor=vec4(color,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Cidade Neon / GPU rain';mesh.frustumCulled=false;mesh.renderOrder=4;
  mesh.castShadow=false;mesh.receiveShadow=false;mesh.userData.isRainParticle=true;
  let capacity=rainCapacity;
  function advance(dt:number,reduced:boolean,tier=0){
    material.uniforms.rainTime.value+=Math.max(0,Math.min(dt,.10));
    const requested=reduced?rainReducedCapacity:tier>=2?4000:tier===1?5400:rainCapacity;
    if(requested!==capacity){capacity=requested;geometry.setDrawRange(0,capacity*6);}
  }
  geometry.setDrawRange(0,rainCapacity*6);
  return {mesh,advance,get count(){return capacity;}};
}
