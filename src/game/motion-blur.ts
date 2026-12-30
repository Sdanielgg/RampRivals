import * as THREE from 'three';
import { withShaderTarget } from './shader-warmup';
import { colorGradingShader, createColorGradingLut } from './color-grading';

export const motionBlurSettings = { startSpeed: 24, fullSpeed: 95, shutter: 1 / 60, maxOffset: .036 } as const;

export function motionBlurStrength(speed: number, dt: number) {
  if (!Number.isFinite(speed) || !Number.isFinite(dt) || dt <= 0) return 0;
  return THREE.MathUtils.smoothstep(Math.abs(speed), motionBlurSettings.startSpeed, motionBlurSettings.fullSpeed)
    * motionBlurSettings.shutter / Math.max(dt, 1 / 120);
}

// Approximate projected volume of the player car including wheels and suspension.
// A soft rectangle prevents both blurring the car and pulling its pixels into its surroundings.
export function projectCarBounds(body: THREE.Object3D, camera: THREE.Camera, bounds: THREE.Vector4, point = new THREE.Vector3()) {
  let left = Infinity; let right = -Infinity; let bottom = Infinity; let top = -Infinity;
  for (const x of [-1.5, 1.5]) for (const y of [-1.45, 1.65]) for (const z of [-2.2, 2.2]) {
    point.set(x, y, z).applyMatrix4(body.matrixWorld).project(camera);
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || point.z < -1 || point.z > 1) return false;
    const u = point.x * .5 + .5; const v = point.y * .5 + .5;
    left = Math.min(left, u); right = Math.max(right, u);
    bottom = Math.min(bottom, v); top = Math.max(top, v);
  }
  bounds.set(left - .012, bottom - .012, right + .012, top + .012);
  return true;
}

const vertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragment = `
  uniform sampler2D frameImage;
  uniform mat4 inverseProjection;
  uniform mat4 currentToPrevious;
  uniform vec4 carBounds;
  uniform float shutterStrength;
  uniform float gradeEnabled;
  uniform float maxOffset;
  varying vec2 vUv;

  ${colorGradingShader}

  float outsideCar(vec2 uv) {
    vec2 distanceToCar = max(max(carBounds.xy - uv, uv - carBounds.zw), vec2(0.0));
    return length(distanceToCar);
  }
  vec3 sampleOutsideCar(vec2 uv, vec3 original) {
    vec2 sampleUv = clamp(uv, vec2(0.0), vec2(1.0));
    return mix(original, texture2D(frameImage, sampleUv).rgb,
      smoothstep(0.0, 0.018, outsideCar(sampleUv)));
  }
  void main() {
    vec3 original = texture2D(frameImage, vUv).rgb;
    // Reduced graphics still use this pass to upscale, without enabling grading/blur.
    if (gradeEnabled < 0.5) { gl_FragColor = vec4(original, 1.0); return; }
    float mask = smoothstep(0.0, 0.065, outsideCar(vUv));
    if (shutterStrength < 0.002 || mask < 0.001) {
      gl_FragColor = vec4(gradeFrame(original), 1.0);
      return;
    }
    // Approximate depth: asphalt near the bottom, distant scenery near the horizon.
    // Reproject this camera-space point into the previous camera to estimate its motion.
    float depth = mix(9.0, 44.0, smoothstep(0.0, 0.76, vUv.y));
    vec4 ray = inverseProjection * vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
    vec3 viewPoint = ray.xyz * (depth / -ray.z);
    vec4 previous = currentToPrevious * vec4(viewPoint, 1.0);
    if (previous.w <= 0.0) {
      gl_FragColor = vec4(gradeFrame(original), 1.0);
      return;
    }
    vec2 velocity = (vUv - (previous.xy / previous.w * 0.5 + 0.5)) * shutterStrength;
    velocity *= min(1.0, maxOffset / max(length(velocity), 0.00001));
    if (length(velocity) < 0.0005) {
      gl_FragColor = vec4(gradeFrame(original), 1.0);
      return;
    }
    // Five weighted samples along the motion vector, not a uniform screen blur.
    vec3 blurred = original * 0.32;
    blurred += (sampleOutsideCar(vUv + velocity * 0.45, original)
      + sampleOutsideCar(vUv - velocity * 0.45, original)) * 0.24;
    blurred += (sampleOutsideCar(vUv + velocity, original)
      + sampleOutsideCar(vUv - velocity, original)) * 0.10;
    gl_FragColor = vec4(gradeFrame(mix(original, blurred, mask * 0.82)), 1.0);
  }
`;

/** Final display-space pass: camera motion blur and colour grading share one framebuffer copy. */
export function createMotionBlur(renderer: THREE.WebGLRenderer) {
  const viewProjection = new THREE.Matrix4();
  const previousViewProjection = new THREE.Matrix4();
  const currentToPrevious = new THREE.Matrix4();
  const previousPosition = new THREE.Vector3();
  const previousRotation = new THREE.Quaternion();
  const bounds = new THREE.Vector4();
  const point = new THREE.Vector3();
  const origin = new THREE.Vector2();
  const colorLut = createColorGradingLut();
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      frameImage: { value: null }, colorLut: { value: colorLut }, inverseProjection: { value: new THREE.Matrix4() },
      currentToPrevious: { value: currentToPrevious }, carBounds: { value: bounds },
      shutterStrength: { value: 0 }, gradeEnabled: { value:1 }, maxOffset: { value: motionBlurSettings.maxOffset },
    },
    vertexShader: vertex, fragmentShader: fragment, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const screen = new THREE.Scene();
  const quad = new THREE.Mesh(geometry, material); quad.frustumCulled = false; screen.add(quad);
  const screenCamera = new THREE.Camera();
  let texture: THREE.FramebufferTexture | null = null;
  let width = 0; let height = 0;
  let enabled = true; let validPrevious = false; let checked = false;
  let supported = typeof renderer.copyFramebufferToTexture === 'function'
    && typeof renderer.getContext === 'function'
    && typeof renderer.getContext().copyTexSubImage2D === 'function';

  function releaseTexture() {
    texture?.dispose(); texture = null; material.uniforms.frameImage.value = null; checked = false;
  }

  return {
    precompile(){if(enabled&&supported)withShaderTarget(renderer,null,()=>renderer.compile(screen,screenCamera));},
    resize(w: number, h: number) {
      if (width === w && height === h) return;
      width = w; height = h; validPrevious = false; releaseTexture();
    },
    reset() { validPrevious = false; },
    canPresentScaled(w:number,h:number) { return supported && w>0 && h>0 && Math.max(w,h)<=renderer.capabilities.maxTextureSize; },
    setReduced(reduced: boolean) { enabled = !reduced; validPrevious = false; if (reduced) releaseTexture(); },
    render(camera: THREE.Camera, body: THREE.Object3D, speed: number, dt: number, cut: boolean, upscale=false) {
      const strength = motionBlurStrength(speed, dt);
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const continuous = validPrevious && !cut && dt > 0 && dt < .1
        && previousPosition.distanceTo(camera.position) < 5
        && previousRotation.angleTo(camera.quaternion) < .5;
      currentToPrevious.multiplyMatrices(previousViewProjection, camera.matrixWorld);
      previousViewProjection.copy(viewProjection);
      previousPosition.copy(camera.position); previousRotation.copy(camera.quaternion);
      validPrevious = !cut;
      if ((!enabled && !upscale) || !supported || width <= 0 || height <= 0) return !upscale;
      if (renderer.getRenderTarget() !== null || Math.max(width, height) > renderer.capabilities.maxTextureSize) return !upscale;
      const blurStrength = enabled && continuous && strength >= .002 && projectCarBounds(body, camera, bounds, point) ? strength : 0;

      const autoClear = renderer.autoClear;
      try {
        if (!texture) {
          texture = new THREE.FramebufferTexture(width, height);
          texture.minFilter = texture.magFilter = THREE.LinearFilter;
          material.uniforms.frameImage.value = texture;
        }
        // Copy the already tone-mapped frame, including reflections and bloom, on the GPU.
        renderer.copyFramebufferToTexture(origin, texture);
        if (!checked) {
          checked = true;
          const gl = renderer.getContext();
          if (typeof gl.getError === 'function' && gl.getError() !== gl.NO_ERROR) {
            supported = false; releaseTexture(); return !upscale;
          }
        }
        material.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
        material.uniforms.shutterStrength.value = blurStrength;
        material.uniforms.gradeEnabled.value=enabled?1:0;
        renderer.autoClear = false;
        renderer.render(screen, screenCamera);
        return true;
      } catch {
        // Unsupported framebuffer copy: leave the completed base frame unchanged.
        supported = false; releaseTexture();return !upscale;
      } finally {
        renderer.autoClear = autoClear;
      }
    },
    dispose() { releaseTexture(); colorLut.dispose(); material.dispose(); geometry.dispose(); },
  };
}

