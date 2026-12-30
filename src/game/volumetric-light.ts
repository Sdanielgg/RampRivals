import * as THREE from 'three';
import { withShaderTarget } from './shader-warmup';
import { bakeBounds, bakedCasterHeight, type BakeBounds } from './baked-lighting';
import { sunOffset } from './visual-theme';
import type { AtmosphereNoise } from './atmosphere-noise';
import { ambientOcclusionShader } from './ambient-occlusion';
import { postProfiles, type PostProcessingTier } from './adaptive-post-processing';

export const volumetricSettings = { maxSize: 384, distance: 96, steps: 28, strength: .26 } as const;

export function volumetricSize(width: number, height: number,tier:PostProcessingTier=0) {
  const scale = Math.min(1, postProfiles[tier].volumeMax / Math.max(1, width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const vertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Alpha in the existing bloom mask stores square-root encoded view depth.
// March only as far as the visible surface, reconstructing actual world positions.
const scattering = `
  uniform sampler2D sceneMask;
  uniform sampler2D sunAtlas;
  uniform sampler2D noiseMap;
  uniform float mistScale;
  uniform float mistBaseHeight;
  uniform float cityMistEnabled;
  uniform sampler2D cityMistLights;
  uniform int raySteps;
  uniform vec2 wind;
  uniform mat4 inverseProjection;
  uniform mat4 cameraWorld;
  uniform vec4 atlasBounds;
  uniform vec3 lightDirection;
  varying vec2 vUv;
  const float distanceLimit = ${volumetricSettings.distance.toFixed(1)};
  const int steps = ${volumetricSettings.steps};

  ${ambientOcclusionShader}

  float sunlight(vec3 p) {
    // All points on a light ray share its projected ground coordinates.
    vec2 projected = p.xz - lightDirection.xz * (p.y / lightDirection.y);
    vec2 uv = (projected - atlasBounds.xy) / atlasBounds.zw;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 1.0;
    vec4 baked = texture2D(sunAtlas, uv);
    float casterTop = baked.b * ${bakedCasterHeight.toFixed(1)};
    float shadow = (1.0 - smoothstep(casterTop - 0.7, casterTop + 0.7, p.y))
      * smoothstep(0.1, 0.9, casterTop);
    return 1.0 - shadow * 0.94;
  }

  void main() {
    float depth = texture2D(sceneMask, vUv).a;
    vec4 clipRay = inverseProjection * vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
    vec3 rayView = normalize(clipRay.xyz);
    vec3 rayWorld = normalize((cameraWorld * vec4(rayView, 0.0)).xyz);
    vec3 origin = cameraWorld[3].xyz;
    float end = min(distanceLimit, depth * depth * distanceLimit / max(-rayView.z, 0.01));
    // Broad forward scattering towards the same sun used by baked and dynamic lighting.
    float phase = 0.38 + 0.62 * pow(max(0.0, dot(rayWorld, lightDirection)), 2.0);
    float light = 0.0;
    vec3 cityScatter=vec3(0.0);
    float transmittance = 1.0;
    // Smaller steps nearby retain the shape of the tree and gantry light shafts.
    for (int i = 0; i < steps; i++) {
      if (i >= raySteps) break;
      float a = float(i) / float(raySteps);
      float b = float(i + 1) / float(raySteps);
      float from = a * a * end;
      float to = b * b * end;
      vec3 p = origin + rayWorld * ((from + to) * 0.5);
      // Coherent world-space mist pockets drift with the same wind as the cloud layer.
      float mist = texture2D(noiseMap, (p.xz + p.y * vec2(0.4, -0.17)) * 0.018 + wind * 2.0).g;
      float density = 0.026 * mistScale * exp(-max(0.0, p.y-mistBaseHeight) / 11.0) * smoothstep(-0.2, 1.1, p.y-mistBaseHeight)
        * mix(0.50, 1.60, mist);
      if(cityMistEnabled>0.5){
        // Wet night air: denser near the road, thinning above the canopy.
        density=0.032*exp(-max(0.0,p.y)/7.0)*smoothstep(-0.2,0.6,p.y)*mix(0.55,1.50,mist);
        float extinction=1.0-exp(-density*(to-from));
        vec2 uv=clamp((p.xz-atlasBounds.xy)/atlasBounds.zw,0.0,1.0);
        vec3 lamps=texture2D(cityMistLights,uv).rgb;
        float lampHeight=1.0-smoothstep(6.0,20.0,p.y);
        cityScatter+=transmittance*extinction*(vec3(0.10,0.18,0.31)+lamps*lampHeight*1.25);
        transmittance*=1.0-extinction;
      }else{
        float extinction = 1.0 - exp(-density * (to - from));
        light += transmittance * extinction * sunlight(p);
        transmittance *= 1.0 - extinction;
      }
    }
    // The sky shader already includes haze; avoid clipping the actual solar disc.
    float skyFade = mix(1.0, 0.32, smoothstep(0.96, 1.0, depth));
    // Pack local ambient occlusion into alpha, so it shares the volume buffer.
    gl_FragColor = vec4((cityMistEnabled>0.5?cityScatter:vec3(1.0, 0.83, 0.57)*light*phase)*skyFade, screenAmbientOcclusion(vUv));
  }
`;

const composite = `
  uniform sampler2D volumeImage;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    vec4 volumeAo = texture2D(volumeImage, vUv);
    gl_FragColor = vec4(volumeAo.rgb * strength, volumeAo.a);
  }
`;

/** Single-scattering approximation with real static occlusion, no additional scene pass.
 * The existing low-resolution emission/depth mask supplies visible surface distance.
 */
export function createVolumetricLight(renderer: THREE.WebGLRenderer, atmosphere: AtmosphereNoise) {
  const buffer = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
  });
  const march = new THREE.ShaderMaterial({
    uniforms: {
      sceneMask: { value: null }, sunAtlas: { value: null }, depthTexel: { value: new THREE.Vector2() }, sceneDepth: { value: null }, hasDepth: { value: 0 }, noiseMap: { value: atmosphere.map }, wind: { value: atmosphere.wind },
      inverseProjection: { value: new THREE.Matrix4() }, cameraWorld: { value: new THREE.Matrix4() },
      atlasBounds: { value: new THREE.Vector4(bakeBounds.minX, bakeBounds.minZ,
        bakeBounds.maxX - bakeBounds.minX, bakeBounds.maxZ - bakeBounds.minZ) },
      lightDirection: { value: new THREE.Vector3(...sunOffset).normalize() }, mistScale:{value:1},mistBaseHeight:{value:0},cityMistEnabled:{value:0},cityMistLights:{value:null},raySteps:{value:volumetricSettings.steps},
    },
    vertexShader: vertex, fragmentShader: scattering, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const blend = new THREE.ShaderMaterial({
    uniforms: { volumeImage: { value: buffer.texture }, strength: { value: volumetricSettings.strength } },
    vertexShader: vertex, fragmentShader: composite, depthTest: false, depthWrite: false,
    toneMapped: false, transparent: true, // Composite = original * (1 - AO) + scattered sunlight, before bloom.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendEquation: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(geometry, march); quad.frustumCulled = false;
  const screen = new THREE.Scene(); screen.add(quad);
  const screenCamera = new THREE.Camera();
  let checked = false; let supported = true; let ready = false;
  let tier:PostProcessingTier=0;
  return {
    *precompileSteps(){
      if(!supported)return;
      const previous=quad.material;
      try{
        yield 'A preparar luz volumétrica';quad.material=march;withShaderTarget(renderer,buffer,()=>renderer.compile(screen,screenCamera));
        yield 'A preparar composição volumétrica';quad.material=blend;withShaderTarget(renderer,null,()=>renderer.compile(screen,screenCamera));
      }finally{quad.material=previous;}
    },
    setQuality(next:PostProcessingTier){tier=next;march.uniforms.raySteps.value=postProfiles[tier].raySteps;},
    setSunDirection(direction:THREE.Vector3,baseHeight=0){march.uniforms.lightDirection.value.copy(direction).normalize();march.uniforms.mistBaseHeight.value=baseHeight;},
    setMistScale(scale:number){march.uniforms.mistScale.value=THREE.MathUtils.clamp(scale,0,1.5);},
    setCityMist(lightmap:THREE.Texture|null){march.uniforms.cityMistEnabled.value=lightmap?1:0;march.uniforms.cityMistLights.value=lightmap;},
    prepare(mask: THREE.WebGLRenderTarget, camera: THREE.Camera, atlas: THREE.Texture) {
      ready = false;
      if (!supported) return;
      const size = volumetricSize(mask.width, mask.height,tier);
      if (buffer.width !== size.width || buffer.height !== size.height) {
        buffer.setSize(size.width, size.height); checked = false;
      }
      const previousTarget = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(buffer);
        if (!checked) {
          const gl = renderer.getContext();
          checked = true;
          if (typeof gl.checkFramebufferStatus === 'function' && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            supported = false; return;
          }
        }
        march.uniforms.sceneMask.value = mask.texture;
        march.uniforms.depthTexel.value.set(1 / mask.width, 1 / mask.height);
        march.uniforms.sceneDepth.value = mask.depthTexture;
        march.uniforms.hasDepth.value = mask.depthTexture ? 1 : 0;
        march.uniforms.sunAtlas.value = atlas;
        const bounds: BakeBounds = atlas.userData.bakeBounds ?? bakeBounds;
        march.uniforms.atlasBounds.value.set(bounds.minX, bounds.minZ, bounds.maxX-bounds.minX, bounds.maxZ-bounds.minZ);
        march.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
        march.uniforms.cameraWorld.value.copy(camera.matrixWorld);
        quad.material = march; renderer.render(screen, screenCamera); ready = true;
      } catch {
        supported = false;
      } finally {
        renderer.setRenderTarget(previousTarget);
      }
    },
    render() {
      if (!ready) return;
      const autoClear = renderer.autoClear;
      try {
        renderer.autoClear = false;
        quad.material = blend; renderer.render(screen, screenCamera);
      } finally {
        renderer.autoClear = autoClear; ready = false;
      }
    },
    reset() { ready = false; },
    dispose() { buffer.dispose(); geometry.dispose(); march.dispose(); blend.dispose(); },
  };
}
