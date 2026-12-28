import * as THREE from 'three';
import { RallyLook, sunOffset } from './visual-theme';

export const hdrSkySettings = { width: 512, height: 256, intensity: .34, sunRadiance: 16 } as const;
export const skySun = { angularRadius: .021, haloRadius: .15 } as const;
export const skyPalette = { horizon: RallyLook.sky, zenith: '#84b7cf', sunlight: '#fff3c9', ground: '#49564a' } as const;

const horizon = new THREE.Color(skyPalette.horizon);
const zenith = new THREE.Color(skyPalette.zenith);
const sunlight = new THREE.Color(skyPalette.sunlight);
const ground = new THREE.Color(skyPalette.ground);
const solarRadiance = sunlight.clone().multiplyScalar(hdrSkySettings.sunRadiance);
const sun = new THREE.Vector3(...sunOffset).normalize();

/** Equirectangular convention matches Three's equirectUv and PMREM generator. */
export function hdriDirection(u: number, v: number, result = new THREE.Vector3()) {
  const phi = (u - .5) * Math.PI * 2;
  const elevation = (v - .5) * Math.PI;
  const horizontal = Math.cos(elevation);
  return result.set(horizontal * Math.cos(phi), Math.sin(elevation), horizontal * Math.sin(phi));
}

export function sampleHdrSky(direction: THREE.Vector3, color = new THREE.Color()) {
  if (direction.y < 0) color.copy(horizon).lerp(ground, THREE.MathUtils.smoothstep(-direction.y, 0, .35));
  else color.copy(horizon).lerp(zenith, THREE.MathUtils.smoothstep(direction.y, 0, .8));
  const angle = direction.distanceTo(sun);
  const glow = (1 - THREE.MathUtils.smoothstep(angle, skySun.angularRadius, skySun.haloRadius)) * .36;
  const disk = 1 - THREE.MathUtils.smoothstep(angle, skySun.angularRadius * .92, skySun.angularRadius * 1.08);
  // Sun pixels store radiance well above 1.0; this is a real linear HDR image, not LDR.
  return color.lerp(sunlight, glow).lerp(solarRadiance, disk).multiplyScalar(hdrSkySettings.intensity);
}

let pixels: Uint16Array<ArrayBuffer> | undefined;
export function createHdrSkyTexture() {
  const { width, height } = hdrSkySettings;
  if (!pixels) {
    pixels = new Uint16Array(width * height * 4);
    const direction = new THREE.Vector3(); const color = new THREE.Color();
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      sampleHdrSky(hdriDirection((x + .5) / width, (y + .5) / height, direction), color);
      const i = (y * width + x) * 4;
      pixels[i] = THREE.DataUtils.toHalfFloat(color.r);
      pixels[i + 1] = THREE.DataUtils.toHalfFloat(color.g);
      pixels[i + 2] = THREE.DataUtils.toHalfFloat(color.b);
      pixels[i + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  const image = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  image.name = 'Ramp Rivals / procedural HDRI 360';
  image.mapping = THREE.EquirectangularReflectionMapping;
  image.colorSpace = THREE.LinearSRGBColorSpace;
  image.wrapS = THREE.RepeatWrapping; image.wrapT = THREE.ClampToEdgeWrapping;
  image.minFilter = image.magFilter = THREE.LinearFilter;
  image.generateMipmaps = false; image.needsUpdate = true;
  return image;
}

/** PMREM prefilters HDR radiance for PBR diffuse/specular lighting at different roughness.
 * The cubemap is built once. Unsupported mobile framebuffers retain the original procedural sky.
 */
export function createHdrEnvironment(renderer: THREE.WebGLRenderer) {
  const extensions = renderer.extensions;
  if (!renderer.capabilities || !extensions) return null;
  const supported = renderer.capabilities.isWebGL2
    ? extensions.has('EXT_color_buffer_float') || extensions.has('EXT_color_buffer_half_float')
    : extensions.has('OES_texture_half_float') && extensions.has('OES_texture_half_float_linear')
      && extensions.has('EXT_color_buffer_half_float');
  if (!supported) return null;

  const gl = renderer.getContext();
  const previous = renderer.getRenderTarget();
  const probe = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false,
  });
  const complete = () => typeof gl.checkFramebufferStatus !== 'function'
    || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  let image: THREE.DataTexture | undefined;
  let environment: THREE.WebGLRenderTarget | undefined;
  let generator: THREE.PMREMGenerator | undefined;
  try {
    renderer.setRenderTarget(probe);
    if (!complete()) return null;
    renderer.setRenderTarget(previous);
    image = createHdrSkyTexture();
    generator = new THREE.PMREMGenerator(renderer);
    environment = generator.fromEquirectangular(image);
    renderer.setRenderTarget(environment);
    if (!complete() || (typeof gl.getError === 'function' && gl.getError() !== gl.NO_ERROR)) {
      environment.dispose(); image.dispose(); return null;
    }
    environment.texture.name = 'Ramp Rivals / prefiltered HDRI';
    const source = image; const target = environment;
    return {
      image: source, environment: target.texture,
      dispose() { target.dispose(); source.dispose(); },
    };
  } catch {
    environment?.dispose(); image?.dispose(); return null;
  } finally {
    renderer.setRenderTarget(previous);
    generator?.dispose(); probe.dispose();
  }
}
