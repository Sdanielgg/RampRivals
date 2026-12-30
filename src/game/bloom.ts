import * as THREE from 'three';
import { compileShaderSteps,shaderObjects,withShaderTarget } from './shader-warmup';
import { createVolumetricLight, volumetricSettings } from './volumetric-light';
import type { AtmosphereNoise } from './atmosphere-noise';
import { billboardVertexShader } from './tree-impostor';
import { postProfiles, type PostProcessingTier } from './adaptive-post-processing';

export const bloomSettings = { maxSize: 512, threshold: .42, strength: .8 } as const;

export function bloomSize(width: number, height: number, tier:PostProcessingTier=0) {
  const scale = Math.min(.5 * postProfiles[tier].maskMax / bloomSettings.maxSize, postProfiles[tier].maskMax / Math.max(1, width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The mask stores emitted light only; bright paint, sky and sunlit surfaces stay black. */
export function bloomColor(material: THREE.Material, color = new THREE.Color()) {
  color.setRGB(0, 0, 0);
  if (material instanceof THREE.MeshStandardMaterial) {
    color.copy(material.emissive).multiplyScalar(Math.max(0, material.emissiveIntensity - bloomSettings.threshold));
  }
  return color;
}

const quadVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const blurFragment = `
  uniform sampler2D image;
  uniform vec2 stepSize;
  varying vec2 vUv;
  void main() {
    vec3 light = texture2D(image, vUv).rgb * 0.227027;
    light += (texture2D(image, vUv + stepSize * 1.384615).rgb
      + texture2D(image, vUv - stepSize * 1.384615).rgb) * 0.316216;
    light += (texture2D(image, vUv + stepSize * 3.230769).rgb
      + texture2D(image, vUv - stepSize * 3.230769).rgb) * 0.070270;
    gl_FragColor = vec4(light, 1.0);
  }
`;

const compositeFragment = `
  uniform sampler2D image;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    vec3 light = texture2D(image, vUv).rgb;
    // The main scene was already tone mapped. Add a restrained display-space glow.
    gl_FragColor = vec4(pow(light, vec3(0.7)) * strength, 1.0);
  }
`;

function target(depthBuffer: boolean) {
  return new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.UnsignedByteType, depthBuffer, stencilBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    generateMipmaps: false,
  });
}

/** Low-resolution selective bloom, using ordinary RGBA8 targets rather than HDR/MSAA. */
export function createBloom(renderer: THREE.WebGLRenderer, reflection: THREE.Object3D, atmosphere: AtmosphereNoise) {
  const mask = target(true);
  // A sampleable depth attachment gives SSAO precise surface positions on supported GPUs.
  if (renderer.capabilities?.isWebGL2 || renderer.extensions?.has('WEBGL_depth_texture')) {
    mask.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    mask.depthTexture.name = 'Ramp Rivals / scene depth';
  }
  const volume = createVolumetricLight(renderer, atmosphere);
  const scratch = target(false);
  const black = new THREE.Color(0);
  const previousClearColor = new THREE.Color();
  const blackFog = new THREE.FogExp2(0, 0);
  const blur = new THREE.ShaderMaterial({
    uniforms: { image: { value: mask.texture }, stepSize: { value: new THREE.Vector2() } },
    vertexShader: quadVertex, fragmentShader: blurFragment,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const composite = new THREE.ShaderMaterial({
    uniforms: { image: { value: mask.texture }, strength: { value: bloomSettings.strength } },
    vertexShader: quadVertex, fragmentShader: compositeFragment,
    depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
    blending: THREE.AdditiveBlending,
  });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(geometry, blur); quad.frustumCulled = false;
  const screen = new THREE.Scene(); screen.add(quad);
  const screenCamera = new THREE.Camera();
  // Cache plain mask materials. Release them when their source material is disposed.
  const materials = new Map<THREE.Material, { mask: THREE.MeshBasicMaterial; release: () => void }>();
  let enabled = true;
  let supported = typeof renderer.getContext === 'function';
  let checked = false;
  let tier:PostProcessingTier=0;
  let blurBase={width:1,height:1};

  function maskMaterial(source: THREE.Material) {
    let entry = materials.get(source);
    if (!entry) {
      const impostor=source.userData.treeImpostor===true;
      const material = new THREE.MeshBasicMaterial({
        map:impostor?(source as THREE.MeshBasicMaterial).map:null,alphaTest:impostor?source.alphaTest:0,
        side: source.side, depthTest: source.depthTest, depthWrite: source.depthWrite,
        polygonOffset: source.polygonOffset, polygonOffsetFactor: source.polygonOffsetFactor,
        polygonOffsetUnits: source.polygonOffsetUnits, toneMapped: false,
      });
      // The RGB emission mask is unchanged. Encode visible view depth in its otherwise unused alpha.
      material.onBeforeCompile = shader => {
        shader.vertexShader = 'varying float vMaskDepth;\n' + shader.vertexShader.replace(
          '#include <project_vertex>', '#include <project_vertex>\n vMaskDepth = -mvPosition.z;');
        if(impostor)shader.vertexShader=billboardVertexShader(shader.vertexShader);
        shader.fragmentShader = 'varying float vMaskDepth;\n' + shader.fragmentShader.replace(
          '#include <opaque_fragment>', `#include <opaque_fragment>
            gl_FragColor.a = sqrt(clamp(vMaskDepth / ${volumetricSettings.distance.toFixed(1)}, 0.0, 1.0));`);
      };
      material.customProgramCacheKey = () => impostor?'ramp-emission-depth-impostor':'ramp-emission-and-depth';
      const release = () => {
        source.removeEventListener('dispose', release);
        material.dispose(); materials.delete(source);
      };
      entry = { mask: material, release };
      materials.set(source, entry); source.addEventListener('dispose', release);
    }
    // A brake or active checkpoint can change its emission every frame.
    bloomColor(source, entry.mask.color);
    return entry.mask;
  }

  function resize(width: number, height: number) {
    blurBase=bloomSize(width,height);
    const size = bloomSize(width, height,tier);
    if (mask.width === size.width && mask.height === size.height) return;
    mask.setSize(size.width, size.height); scratch.setSize(size.width, size.height);
    checked = false;
  }

  function buildMask(scene: THREE.Scene, camera: THREE.Camera, atlas?: THREE.Texture) {
    const oldTarget = renderer.getRenderTarget();
    const oldFog = scene.fog;
    const oldBackground = scene.background;
    const oldAlpha = renderer.getClearAlpha();
    renderer.getClearColor(previousClearColor);
    const oldClear = renderer.autoClear;
    const oldShadow = renderer.shadowMap.autoUpdate;
    const swapped: { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] }[] = [];
    const hidden: THREE.Object3D[] = [];
    try {
      if (!checked) {
        const gl = renderer.getContext();
        const complete = () => typeof gl.checkFramebufferStatus !== 'function'
          || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        // Some mobile GL implementations advertise depth textures but reject this framebuffer.
        // In that case keep the old depth renderbuffer and baked AO; bloom/volume still work.
        let maskComplete = false;
        try {
          renderer.setRenderTarget(mask); maskComplete = complete();
        } catch { maskComplete = false; }
        if (!maskComplete && mask.depthTexture) {
          renderer.setRenderTarget(oldTarget);
          mask.dispose();
          // Three r162 uses null for an ordinary depth renderbuffer at runtime.
          (mask as { depthTexture: THREE.DepthTexture | null }).depthTexture = null;
          renderer.setRenderTarget(mask); maskComplete = complete();
        }
        renderer.setRenderTarget(scratch);
        if (!maskComplete || !complete()) { supported = false; return false; }
        checked = true;
      }
      renderer.autoClear = true;
      renderer.shadowMap.autoUpdate = false;
      renderer.setClearColor(black, 1);
      scene.background = black;
      if (oldFog instanceof THREE.FogExp2) { blackFog.density = oldFog.density; scene.fog = blackFog; }
      // Opaque non-emissive geometry still writes depth, so occluded lamps cannot bloom through walls.
      scene.traverseVisible(object => {
        if (object === reflection || object.userData.isGhostVehicle || object.userData.isSurfaceParticle || object.userData.isRainParticle || object.userData.isWetShore || object.userData.isSky || object instanceof THREE.Sprite || object instanceof THREE.LineSegments) {
          hidden.push(object); object.visible = false;
        } else if (object instanceof THREE.Mesh) {
          const original = object.material;
          swapped.push({ mesh: object, material: original });
          object.material = Array.isArray(original) ? original.map(maskMaterial) : maskMaterial(original);
        }
      });
      renderer.setRenderTarget(mask); renderer.render(scene, camera);
      // Volume consumes the depth before the blur overwrites alpha. No second geometry pass.
      if (atlas) volume.prepare(mask, camera, atlas);
      quad.material = blur;
      blur.uniforms.image.value = mask.texture;
      blur.uniforms.stepSize.value.set(1 / blurBase.width, 0);
      renderer.setRenderTarget(scratch); renderer.render(screen, screenCamera);
      blur.uniforms.image.value = scratch.texture;
      blur.uniforms.stepSize.value.set(0, 1 / blurBase.height);
      renderer.setRenderTarget(mask); renderer.render(screen, screenCamera);
      return true;
    } catch {
      // If the device cannot draw to the offscreen targets, retain the original renderer and halos.
      supported = false;
      return false;
    } finally {
      swapped.forEach(({ mesh, material }) => { mesh.material = material; });
      hidden.forEach(object => { object.visible = true; });
      scene.fog = oldFog; scene.background = oldBackground;
      renderer.setClearColor(previousClearColor, oldAlpha);
      renderer.autoClear = oldClear;
      renderer.shadowMap.autoUpdate = oldShadow;
      renderer.setRenderTarget(oldTarget);
    }
  }

  return {
    *precompileSteps(roots:readonly THREE.Object3D[],camera:THREE.Camera,lights:THREE.Scene){
      if(!enabled||!supported)return;
      yield* compileShaderSteps(renderer,camera,lights,shaderObjects(roots),mask,'A preparar máscara bloom',object=>{
        if(object===reflection||object.userData.isGhostVehicle||object.userData.isSurfaceParticle||object.userData.isRainParticle||object.userData.isWetShore||object.userData.isSky||!(object instanceof THREE.Mesh))return;
        return Array.isArray(object.material)?object.material.map(maskMaterial):maskMaterial(object.material);
      });
      const previous=quad.material;
      try{
        yield 'A preparar bloom';quad.material=blur;withShaderTarget(renderer,scratch,()=>renderer.compile(screen,screenCamera));
        yield 'A preparar composição bloom';quad.material=composite;withShaderTarget(renderer,null,()=>renderer.compile(screen,screenCamera));
        yield* volume.precompileSteps();
      }finally{quad.material=previous;}
    },
    resize,
    setQuality(next:PostProcessingTier){tier=next;volume.setQuality(next);},
    setReduced(reduced: boolean) { enabled = !reduced; },
    setMistScale(scale:number){volume.setMistScale(scale);},
    setSunDirection(direction:THREE.Vector3,baseHeight=0){volume.setSunDirection(direction,baseHeight);},
    setCityMist(lightmap:THREE.Texture|null){volume.setCityMist(lightmap);},
    render(scene: THREE.Scene, camera: THREE.Camera, atlas?: THREE.Texture) {
      volume.reset();
      const hasBloom = enabled && supported && buildMask(scene, camera, atlas);
      renderer.render(scene, camera);
      if (!hasBloom) return;
      volume.render();
      const autoClear = renderer.autoClear;
      try {
        renderer.autoClear = false;
        quad.material = composite;
        renderer.render(screen, screenCamera);
      } finally {
        renderer.autoClear = autoClear;
      }
    },
    dispose() {
      materials.forEach(entry => entry.release());
      volume.dispose(); mask.dispose(); scratch.dispose();
      geometry.dispose(); blur.dispose(); composite.dispose();
    },
  };
}
