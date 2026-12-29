import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { occludedSceneryLayer } from './occlusion-culling';
import { postProfiles, type PostProcessingTier } from './adaptive-post-processing';
import { seededRandom } from './visual-theme';
import type { ProceduralTextures } from './procedural-textures';
import { stuntPuddles, puddleCenter, puddleEdge, puddleSides, stuntWaterLevel } from './stunt-surfaces';
import { cityBounds } from './city-course';
import { valleyCenterX,valleyRiverCenter,valleyRiverHalfWidth,valleyWaterLevel } from './valley-course';
import { createCityReflectionSurface,cityReflectionHeight } from './city-reflection';

export const reflectionZones = [
  { x: 0, z: 0, range: 34 },
  { x: 70, z: 3, range: 22 },
] as const;
export const reflectionSize = { width: 384, height: 256 } as const;

const puddleZones = stuntPuddles.map(puddle => ({ ...puddleCenter(puddle), range: 48 }));
export function reflectionNear(x: number, z: number, stunt: boolean|'city'|'valley' = false) {
  if(stunt==='valley')return Math.abs(x-valleyCenterX)<300&&Math.abs(z)<470;
  if(stunt==='city')return x>=cityBounds.minX-10&&x<=cityBounds.maxX+10&&z>=cityBounds.minZ-10&&z<=cityBounds.maxZ+10;
  return (stunt ? puddleZones : reflectionZones).some(zone => Math.hypot(x - zone.x, z - zone.z) < zone.range);
}

/** Two coplanar patches in one geometry, so there is only one reflection pass. */
function reflectionGeometry() {
  const positions: number[] = [];
  const strength: number[] = [];
  const indices: number[] = [];
  const add = (x: number, z: number, alpha: number) => {
    const index = positions.length / 3;
    // The local XY surface is rotated onto the world XZ plane.
    positions.push(x, -z, 0); strength.push(alpha); return index;
  };
  // Polished concrete, with a fade at the edges of the existing parking pad.
  const sides = 6;
  for (let x = 0; x <= sides; x++) for (let z = 0; z <= sides; z++) {
    const fade = Math.min(1, x, z, sides - x, sides - z);
    add(-19 + x * 38 / sides, -19 + z * 38 / sides, fade * .78);
    if (x < sides && z < sides) {
      const a = x * (sides + 1) + z; const b = a + sides + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  // A shallow wet patch near the start grid, entirely cosmetic, no loss of grip.
  const random = seededRandom(1276);
  const centre = add(70, 3, 1);
  const steps = 28;
  const inner: number[] = []; const outer: number[] = [];
  for (let i = 0; i < steps; i++) {
    const angle = -i * Math.PI * 2 / steps;
    const radius = .88 + random() * .16;
    const dx = Math.cos(angle) * 5.2 * radius;
    const dz = Math.sin(angle) * 5.4 * radius;
    inner.push(add(70 + dx * .78, 3 + dz * .78, .95));
    outer.push(add(70 + dx, 3 + dz, 0));
  }
  for (let i = 0; i < steps; i++) {
    const j = (i + 1) % steps;
    indices.push(centre, inner[i], inner[j], inner[i], outer[i], outer[j], inner[i], outer[j], inner[j]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('reflectStrength', new THREE.Float32BufferAttribute(strength, 1));
  geometry.setIndex(indices); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  return geometry;
}

/** All puddles share a single horizontal mirror and a single GPU render target. */
function stuntReflectionGeometry() {
  const positions: number[] = [], strength: number[] = [], indices: number[] = [];
  function add(x: number, z: number, alpha: number) {
    const index = positions.length / 3;
    positions.push(x, -z, 0); strength.push(alpha); return index;
  }
  for(const puddle of stuntPuddles){
    const p=puddleCenter(puddle), center=add(p.x,p.z,.95);
    const inner:number[]=[],outer:number[]=[];
    for(let i=0;i<puddleSides;i++){
      const a=puddleEdge(puddle,i,.95),b=puddleEdge(puddle,i,1);
      inner.push(add(a.x,a.z,.98));outer.push(add(b.x,b.z,0));
    }
    for(let i=0;i<puddleSides;i++){
      const j=(i+1)%puddleSides;
      indices.push(center,inner[i],inner[j],inner[i],outer[i],outer[j],inner[i],outer[j],inner[j]);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('reflectStrength',new THREE.Float32BufferAttribute(strength,1));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  return geometry;
}

function valleyReflectionGeometry(){
  const positions:number[]=[],strength:number[]=[],indices:number[]=[],rows=120,cols=6;
  for(let i=0;i<=rows;i++){
    const z=-960+i*1920/rows,center=valleyRiverCenter(z),width=valleyRiverHalfWidth(z)+2.5;
    for(let j=0;j<=cols;j++){
      const lateral=j/cols*2-1;positions.push(center+width*lateral,-z,0);strength.push(1-Math.pow(Math.abs(lateral),5));
      if(i<rows&&j<cols){const a=i*(cols+1)+j,b=a+cols+1;indices.push(a,b,a+1,a+1,b,b+1);}
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('reflectStrength',new THREE.Float32BufferAttribute(strength,1));geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingSphere();return geo;
}

const shader = {
  name: 'RampRivalsPlanarReflection',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    waterNormal: { value: null },
    waterRoughness: { value: null },
    waterOffset: { value: new THREE.Vector2() },
    waterMode: { value: 0 }, riverMode:{value:0},
    cityWetMask:{value:null},
    cityBounds:{value:new THREE.Vector4(cityBounds.minX,cityBounds.minZ,cityBounds.maxX-cityBounds.minX,cityBounds.maxZ-cityBounds.minZ)},
    reflectionTexel:{value:new THREE.Vector2(1/reflectionSize.width,1/reflectionSize.height)},
    ...THREE.UniformsLib.fog,
  },
  vertexShader: `
    uniform mat4 textureMatrix;
    attribute float reflectStrength;
    varying vec4 vUv;
    varying vec3 vWorldPosition;
    varying float vStrength;
    #include <common>
     #include <logdepthbuf_pars_vertex>
    #include <fog_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
      vStrength = reflectStrength;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <logdepthbuf_vertex>
      #include <fog_vertex>
    }
  `,
  fragmentShader: `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform sampler2D waterNormal;
    uniform sampler2D waterRoughness;
    uniform vec2 waterOffset;
    uniform float waterMode;
    uniform float riverMode;
    uniform sampler2D cityWetMask;
    uniform vec4 cityBounds;
    uniform vec2 reflectionTexel;
    varying vec4 vUv;
    varying vec3 vWorldPosition;
    varying float vStrength;
     #include <logdepthbuf_pars_fragment>
    #include <fog_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec3 eye = normalize(cameraPosition - vWorldPosition);
      float fresnel = pow(1.0 - clamp(eye.y, 0.0, 1.0), 2.0);
      float alpha;
      vec3 reflectionColor;
      if(waterMode>1.5){
        vec2 wetUv=(vWorldPosition.xz-cityBounds.xy)/cityBounds.zw;
        float wet=texture2D(cityWetMask,clamp(wetUv,0.0,1.0)).r;
        if(wet<0.015)discard;
        vec2 surfaceUv=vWorldPosition.xz/4.8;
        vec2 ripple=(texture2D(waterNormal,surfaceUv+waterOffset).xy*2.0-1.0)*0.45;
        float rough=texture2D(waterRoughness,surfaceUv).g;
        vec2 rawProj=vUv.xy/max(vUv.w,0.0001);
        float border=smoothstep(0.0,0.045,min(min(rawProj.x,rawProj.y),min(1.0-rawProj.x,1.0-rawProj.y)));
        vec2 proj=clamp(rawProj+ripple*0.018,vec2(0.002),vec2(0.998));
        vec2 blur=reflectionTexel*vec2(1.3,2.4)*(0.65+rough*0.85);
        reflectionColor=texture2D(tDiffuse,proj).rgb*0.44;
        reflectionColor+=(texture2D(tDiffuse,proj+vec2(blur.x,0.0)).rgb+texture2D(tDiffuse,proj-vec2(blur.x,0.0)).rgb)*0.14;
        reflectionColor+=(texture2D(tDiffuse,proj+vec2(0.0,blur.y)).rgb+texture2D(tDiffuse,proj-vec2(0.0,blur.y)).rgb)*0.14;
        float nv=clamp(dot(eye,normalize(vec3(ripple.x,1.0,ripple.y))),0.0,1.0);
        float waterFresnel=0.0204+0.9796*pow(1.0-nv,5.0);
        alpha=(0.20+0.68*waterFresnel)*wet*border*mix(0.75,1.0,rough);
        if(alpha<0.008)discard;
      } else if (waterMode > 0.5) {
        vec2 p = vWorldPosition.xz;
        vec2 surfaceUv = p / 3.2 + vec2(0.22 * sin(p.y * 0.19 + p.x * 0.037), 0.22 * sin(p.x * 0.17 - p.y * 0.041));
        vec2 ripple = (texture2D(waterNormal, surfaceUv + waterOffset).xy * 2.0 - 1.0) * 0.75;
        vec3 n = normalize(vec3(ripple.x, 1.0, ripple.y));
        // Water has an index of refraction around 1.333: F0 = 0.0204.
        float nv = clamp(dot(eye, n), 0.0, 1.0);
        float waterFresnel = 0.0204 + 0.9796 * pow(1.0 - nv, 5.0);
        vec2 proj = clamp(vUv.xy / vUv.w + ripple * 0.014, vec2(0.002), vec2(0.998));
        // The same roughness map controls a small, bounded blur of the mirror.
        // Five taps only on water pixels keep the existing single reflection pass.
        float microRoughness = texture2D(waterRoughness, surfaceUv).g * 0.15;
        vec2 blur = reflectionTexel * (0.45 + microRoughness * 11.0);
        reflectionColor = texture2D(tDiffuse, proj).rgb * 0.46;
        reflectionColor += texture2D(tDiffuse, proj + vec2(blur.x, 0.0)).rgb * 0.135;
        reflectionColor += texture2D(tDiffuse, proj - vec2(blur.x, 0.0)).rgb * 0.135;
        reflectionColor += texture2D(tDiffuse, proj + vec2(0.0, blur.y)).rgb * 0.135;
        reflectionColor += texture2D(tDiffuse, proj - vec2(0.0, blur.y)).rgb * 0.135;
        vec2 rawUv=vUv.xy/max(vUv.w,0.0001);
        float border=smoothstep(0.0,0.055,min(min(rawUv.x,rawUv.y),min(1.0-rawUv.x,1.0-rawUv.y)));
        alpha = (0.10 + 0.90 * waterFresnel) * vStrength * mix(1.0,border,riverMode);
      } else {
        vec3 reflected=texture2DProj(tDiffuse,vUv).rgb;
        alpha=(0.32+0.46*fresnel)*vStrength;
        reflectionColor=mix(reflected,reflected*color,0.18);
      }
      gl_FragColor = vec4(reflectionColor, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `,
};

export function createPlanarReflection(textures?: ProceduralTextures) {
  const geometry = reflectionGeometry();
  const puddleGeometry = stuntReflectionGeometry();
  let riverGeometry:THREE.BufferGeometry|undefined;
  let stuntActive:boolean|'city'|'valley' = false;
  let citySurface:ReturnType<typeof createCityReflectionSurface>|undefined;
  const reflector = new Reflector(geometry, {
    color: '#c4d6db', textureWidth: reflectionSize.width, textureHeight: reflectionSize.height,
    clipBias: .002, multisample: 0, shader,
  });
  // A sector hidden from the main view may still be visible in a mirror.
  reflector.camera.layers.enable(occludedSceneryLayer);
  const material = reflector.material as THREE.ShaderMaterial;
  const waterMaps = textures?.getWaterMaps();
  material.uniforms.waterNormal.value = waterMaps?.normal ?? null;
  material.uniforms.waterRoughness.value = waterMaps?.roughness ?? null;
  material.fog = true;
  const target = reflector.getRenderTarget();
  // r162 Reflector defaults to half-float/MSAA; RGBA8 without MSAA is safer for native Expo GL.
  target.texture.type = THREE.UnsignedByteType;
  target.samples = 0; target.texture.generateMipmaps = false;
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter;
  material.transparent = true; material.depthWrite = false; material.side = THREE.FrontSide;
  material.polygonOffset = true; material.polygonOffsetFactor = -1; material.polygonOffsetUnits = -1;
  reflector.name = 'Reflexos planares / pavimento';
  reflector.rotation.x = -Math.PI / 2; reflector.position.y = .017;
  reflector.renderOrder = 2;
  reflector.visible = false;

  let enabled = true; let supported = true; let near = false;
  let lastRender = -Infinity; let checked = false;
  let quality:PostProcessingTier=0;
  const renderMirror = reflector.onBeforeRender;
  reflector.onBeforeRender = function (renderer, scene, camera, geo, mat, group) {
    if (!enabled || !supported || !near) return;
    const now = Date.now();
    // At most 30 reflection renders per second, only while a reflective patch is nearby.
    const interval=stuntActive==='city'||stuntActive==='valley'?[46,64,82][quality]:32;
    if (now - lastRender < interval) return;
    const currentTarget = renderer.getRenderTarget();
    const currentXr = renderer.xr.enabled;
    const currentShadowUpdate = renderer.shadowMap.autoUpdate;
    const hiddenRain:THREE.Object3D[]=[];
    try {
      if (!checked) {
        checked = true;
        const gl = renderer.getContext();
        renderer.setRenderTarget(target);
        if (typeof gl.checkFramebufferStatus === 'function' && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          supported = false;
        }
        renderer.setRenderTarget(currentTarget);
      }
      if (!supported) { reflector.visible = false; return; }
      lastRender = now;
      // Rain already appears in the main view; the mirror does not render a
      // second particle batch from an inverted camera under the street.
      if(stuntActive==='city')scene.traverseVisible(o=>{if(o.userData.isRainParticle){hiddenRain.push(o);o.visible=false;}});
      renderMirror.call(reflector, renderer, scene, camera, geo, mat, group);
    } catch {
      // A device without a compatible framebuffer still has the original playable surface.
      supported = false;
      renderer.xr.enabled = currentXr;
      renderer.shadowMap.autoUpdate = currentShadowUpdate;
      renderer.setRenderTarget(currentTarget);
      reflector.visible = false;
    } finally {hiddenRain.forEach(o=>{o.visible=true;});}
  };
  function updateVisibility() { reflector.visible = enabled && supported && near; }
  return {
    mesh: reflector,
    update(position: THREE.Vector3, stunt: boolean|'city'|'valley' = false, dt = 1/60) {
      if(stunt!==stuntActive){
        stuntActive=stunt;
        material.uniforms.riverMode.value=stunt==='valley'?1:0;
        if(stunt==='valley'){
          riverGeometry??=valleyReflectionGeometry();reflector.geometry=riverGeometry;reflector.position.y=valleyWaterLevel;material.uniforms.waterMode.value=waterMaps?1:0;
        }else if(stunt==='city'){
          citySurface??=createCityReflectionSurface();reflector.geometry=citySurface.geometry;
          reflector.position.y=cityReflectionHeight;material.uniforms.cityWetMask.value=citySurface.mask;
          material.uniforms.waterMode.value=2;
        }else{
          reflector.geometry=stunt?puddleGeometry:geometry;reflector.position.y=stunt?stuntWaterLevel:.017;
          material.uniforms.waterMode.value=stunt&&waterMaps?1:0;
        }
        lastRender=-Infinity;
      }
      if(stunt && waterMaps && enabled){
        const offset=waterMaps.normal.offset;
        offset.set((offset.x+dt*.013)%1,(offset.y+dt*.009)%1);
        material.uniforms.waterOffset.value.copy(offset);
      }
      near=reflectionNear(position.x,position.z,stunt);updateVisibility();
    },
    setQuality(tier:PostProcessingTier){
      quality=tier;const p=postProfiles[tier];
      if(target.width===p.reflectionWidth&&target.height===p.reflectionHeight)return;
      target.setSize(p.reflectionWidth,p.reflectionHeight);material.uniforms.reflectionTexel.value.set(1/p.reflectionWidth,1/p.reflectionHeight);checked=false;lastRender=-Infinity;
    },
    setReduced(reduced: boolean) { enabled = !reduced; lastRender = -Infinity; updateVisibility(); },
    dispose() { reflector.dispose(); geometry.dispose(); puddleGeometry.dispose(); citySurface?.dispose(); riverGeometry?.dispose(); },
  };
}

