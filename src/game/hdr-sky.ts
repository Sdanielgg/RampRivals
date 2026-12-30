import * as THREE from 'three';
import { bakedHalfPixels } from './prebaked-textures';
import { RallyLook, sunOffset } from './visual-theme';
import { valleySunOffset } from './valley-course';
import { moonSunOffset } from './moon-course';

export const hdrSkySettings = { width: 512, height: 256, intensity: .34, sunRadiance: 16 } as const;
export const skySun = { angularRadius: .021, haloRadius: .15 } as const;
export const skyPalette = { horizon: RallyLook.sky, zenith: '#84b7cf', sunlight: '#fff3c9', ground: '#49564a' } as const;

// Two coherent atmospheric profiles: default Sierra scenery and the clear Cumes day.
export const skyProfiles = {
  serra: { ...skyPalette, gradientHeight: .8, haloStrength: .36, cloudAmount: 1, diskRadius:skySun.angularRadius,haloRadius:skySun.haloRadius,radiance:hdrSkySettings.sunRadiance },
  stunt: { horizon: '#82c6ee', zenith: '#287cc7', sunlight: '#fffae7', ground: '#52624b', gradientHeight: .52, haloStrength: .19, cloudAmount: .31, diskRadius:skySun.angularRadius,haloRadius:skySun.haloRadius,radiance:hdrSkySettings.sunRadiance },
  moon: { horizon:'#020307',zenith:'#010105',sunlight:'#fff8eb',ground:'#77777b',gradientHeight:.5,haloStrength:0,cloudAmount:0,diskRadius:.012,haloRadius:.018,radiance:24 },
  valley: { horizon:'#f8aa72',zenith:'#526293',sunlight:'#ffe5a0',ground:'#705d51',gradientHeight:.72,haloStrength:.52,cloudAmount:.65,diskRadius:.035,haloRadius:.24,radiance:20 },
  city: { horizon:'#24354e',zenith:'#080d20',sunlight:'#aebfdf',ground:'#30303d',gradientHeight:.60,haloStrength:.024,cloudAmount:.035,diskRadius:.009,haloRadius:.035,radiance:1.2 },
} as const;
export type SkyProfileId = keyof typeof skyProfiles;
const profileColors = Object.fromEntries(Object.entries(skyProfiles).map(([id,p])=>[id,{
  horizon:new THREE.Color(p.horizon),zenith:new THREE.Color(p.zenith),sunlight:new THREE.Color(p.sunlight),ground:new THREE.Color(p.ground),
  solarRadiance:new THREE.Color(p.sunlight).multiplyScalar(p.radiance),
}])) as Record<SkyProfileId,{horizon:THREE.Color;zenith:THREE.Color;sunlight:THREE.Color;ground:THREE.Color;solarRadiance:THREE.Color}>;
const sun = new THREE.Vector3(...sunOffset).normalize(),valleySun=new THREE.Vector3(...valleySunOffset).normalize(),moonSun=new THREE.Vector3(...moonSunOffset).normalize();
export const skySunDirection=(profile:SkyProfileId)=>profile==='moon'?moonSun:profile==='valley'?valleySun:sun;

/** Equirectangular convention matches Three's equirectUv and PMREM generator. */
export function hdriDirection(u: number, v: number, result = new THREE.Vector3()) {
  const phi = (u - .5) * Math.PI * 2;
  const elevation = (v - .5) * Math.PI;
  const horizontal = Math.cos(elevation);
  return result.set(horizontal * Math.cos(phi), Math.sin(elevation), horizontal * Math.sin(phi));
}

export function sampleHdrSky(direction: THREE.Vector3, color = new THREE.Color(), profile: SkyProfileId = 'serra') {
  const {horizon,zenith,sunlight,ground,solarRadiance}=profileColors[profile];
  const settings=skyProfiles[profile];
  if (direction.y < 0) color.copy(horizon).lerp(ground, THREE.MathUtils.smoothstep(-direction.y, 0, .35));
  else color.copy(horizon).lerp(zenith, THREE.MathUtils.smoothstep(direction.y, 0, settings.gradientHeight));
  const angle = direction.distanceTo(skySunDirection(profile));
  const glow = (1 - THREE.MathUtils.smoothstep(angle, settings.diskRadius, settings.haloRadius)) * settings.haloStrength;
  const disk = 1 - THREE.MathUtils.smoothstep(angle, settings.diskRadius * .92, settings.diskRadius * 1.08);
  // Sun pixels store radiance well above 1.0; this is a real linear HDR image, not LDR.
  return color.lerp(sunlight, glow).lerp(solarRadiance, disk).multiplyScalar(hdrSkySettings.intensity);
}

const skyPixels = new Map<SkyProfileId,Uint16Array<ArrayBuffer>>();
export function createHdrSkyTexture(profile:SkyProfileId='serra') {
  const { width, height } = hdrSkySettings;
  let pixels=skyPixels.get(profile)??bakedHalfPixels(`sky-${profile}`,'hdr',width*height*4);
  if (!pixels) {
    pixels = new Uint16Array(width * height * 4);
    const direction = new THREE.Vector3(); const color = new THREE.Color();
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      sampleHdrSky(hdriDirection((x + .5) / width, (y + .5) / height, direction), color, profile);
      const i = (y * width + x) * 4;
      pixels[i] = THREE.DataUtils.toHalfFloat(color.r);
      pixels[i + 1] = THREE.DataUtils.toHalfFloat(color.g);
      pixels[i + 2] = THREE.DataUtils.toHalfFloat(color.b);
      pixels[i + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  skyPixels.set(profile,pixels);
  const image = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  image.name = 'Ramp Rivals / procedural HDRI 360 / '+profile;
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
export function createHdrEnvironment(renderer: THREE.WebGLRenderer, profile:SkyProfileId='serra') {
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
    image = createHdrSkyTexture(profile);
    generator = new THREE.PMREMGenerator(renderer);
    environment = generator.fromEquirectangular(image);
    renderer.setRenderTarget(environment);
    if (!complete() || (typeof gl.getError === 'function' && gl.getError() !== gl.NO_ERROR)) {
      environment.dispose(); image.dispose(); return null;
    }
    environment.texture.name = 'Ramp Rivals / prefiltered HDRI / '+profile;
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
