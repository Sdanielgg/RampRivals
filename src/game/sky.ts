import * as THREE from 'three';
import { sunOffset } from './visual-theme';
import { hdrSkySettings, skyPalette, skySun, skyProfiles, skySunDirection, type SkyProfileId } from './hdr-sky';
import type { AtmosphereNoise } from './atmosphere-noise';
import { createMoonSkyMaps,moonEarthDirection,moonEarthRadius } from './moon-sky';

export { skySun } from './hdr-sky';

export function createSky(atmosphere: AtmosphereNoise, hdri: THREE.Texture | null = null) {
  const geometry = new THREE.SphereGeometry(1, 32, 16);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      horizon: { value: new THREE.Color(skyPalette.horizon) },
      zenith: { value: new THREE.Color(skyPalette.zenith) },
      sunlight: { value: new THREE.Color(skyPalette.sunlight) },
      sunDirection: { value: new THREE.Vector3(...sunOffset).normalize() },
      gradientHeight: {value:skyProfiles.serra.gradientHeight}, haloStrength:{value:skyProfiles.serra.haloStrength},
      diskRadius: { value: skySun.angularRadius },
      haloRadius: { value: skySun.haloRadius },
      noiseMap: { value: atmosphere.map }, wind: { value: atmosphere.wind }, cloudAmount: { value: 1 },
      hdrImage: { value: hdri }, hdrEnabled: { value: hdri ? 1 : 0 }, hdrIntensity: { value: hdrSkySettings.intensity },
      moonMode:{value:0},moonStars:{value:null},moonEarth:{value:null},earthDirection:{value:moonEarthDirection},earthRadius:{value:moonEarthRadius},
    },
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        // An infinitely distant sky: rotate with the camera, never translate with it.
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      uniform vec3 horizon;
      uniform vec3 zenith;
      uniform vec3 sunlight;
      uniform vec3 sunDirection;
      uniform float gradientHeight;
      uniform float haloStrength;
      uniform float diskRadius;
      uniform float haloRadius;
      uniform sampler2D noiseMap;
      uniform sampler2D hdrImage;
      uniform float hdrEnabled;
      uniform float hdrIntensity;
      uniform float moonMode;
      uniform sampler2D moonStars;
      uniform sampler2D moonEarth;
      uniform vec3 earthDirection;
      uniform float earthRadius;
      uniform vec2 wind;
      uniform float cloudAmount;
      varying vec3 vDirection;
      void main() {
        vec3 direction = normalize(vDirection);
        if(moonMode>0.5){
          vec2 uv=vec2(atan(direction.z,direction.x)/6.2831853+0.5,asin(clamp(direction.y,-1.0,1.0))/3.14159265+0.5);
          vec3 space=vec3(0.001,0.0014,0.003)+texture2D(moonStars,uv).rgb*.92;
          vec3 right=normalize(cross(earthDirection,vec3(0.0,1.0,0.0))),north=normalize(cross(right,earthDirection));
          vec2 q=vec2(dot(direction,right),dot(direction,north))/earthRadius;
          float r=length(q);
          if(dot(direction,earthDirection)>0.0&&r<1.035){
            float face=sqrt(max(0.0,1.0-dot(q,q)));vec3 n=normalize(vec3(q,face));
            vec3 worldN=normalize(right*n.x+north*n.y-earthDirection*n.z);
            vec2 globeUv=vec2(atan(n.x,n.z)/6.2831853+.43,asin(clamp(n.y,-1.0,1.0))/3.14159265+.5);
            float lit=max(0.0,dot(worldN,sunDirection));
            vec3 planet=texture2D(moonEarth,globeUv).rgb*(.12+lit*1.12);
            planet+=vec3(.11,.29,.58)*pow(1.0-face,3.8)*(.3+.7*lit);
            space+=vec3(.035,.12,.27)*exp(-max(0.0,r-1.0)*105.0)*smoothstep(.88,1.0,r);
            space=mix(space,planet,1.0-smoothstep(.988,1.01,r));
          }
          float solar=1.0-smoothstep(diskRadius*.90,diskRadius*1.10,length(direction-sunDirection));
          space=mix(space,sunlight,solar);
          gl_FragColor=vec4(space,1.0);
          #include <colorspace_fragment>
          return;
        }
        vec3 sky = mix(horizon, zenith, smoothstep(0.0, gradientHeight, direction.y));
        // Chord distance is stable at tiny angles and avoids acos at the sun centre.
        float angle = length(direction - sunDirection);
        float glow = (1.0 - smoothstep(diskRadius, haloRadius, angle)) * haloStrength;
        float disk = 1.0 - smoothstep(diskRadius * 0.92, diskRadius * 1.08, angle);
        if (hdrEnabled > 0.5) {
          vec2 hdriUv = vec2(atan(direction.z, direction.x) / 6.2831853 + 0.5,
            asin(clamp(direction.y, -1.0, 1.0)) / 3.14159265 + 0.5);
          vec3 radiance = texture2D(hdrImage, hdriUv).rgb / hdrIntensity;
          // Map HDR radiance to display without clipping the solar colour.
          vec3 hdrSky = radiance / max(1.0, max(radiance.r, max(radiance.g, radiance.b)));
          // The 512px HDR image stores solar energy for IBL, but its few solar texels
          // can bloom into a square edge. Resolve the visible disc analytically.
          float solarResolve = 1.0 - smoothstep(diskRadius * 1.7, diskRadius * 3.0, angle);
          sky = mix(hdrSky, mix(sky, sunlight, glow), solarResolve);
        } else {
          sky = mix(sky, sunlight, glow);
        }
        // Project the sky ray onto a high cloud layer, sculpted by periodic fBm.
        // Taper near the horizon and keep the solar disc visible through the soft halo.
        if (cloudAmount > 0.0 && direction.y > 0.035) {
          vec2 cloudUv = direction.xz * (0.12 / max(direction.y, 0.05)) + wind;
          vec3 field = texture2D(noiseMap, cloudUv).rgb;
          float cloud = smoothstep(0.49, 0.69, field.r);
          cloud *= smoothstep(0.035, 0.13, direction.y);
          cloud *= mix(0.12, 1.0, smoothstep(diskRadius, 0.09, angle));
          vec3 cloudColour = mix(vec3(0.59, 0.67, 0.70), vec3(0.92, 0.91, 0.84),
            smoothstep(0.48, 0.74, field.r + (field.b - 0.5) * 0.10));
          cloudColour = mix(cloudColour, sunlight, glow * 0.45);
          sky = mix(sky, cloudColour, cloud * 0.85 * cloudAmount);
        }
        sky = mix(sky, sunlight, disk);
        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide, depthWrite: false, depthTest: true, toneMapped: false,
  });
  const sky = new THREE.Mesh(geometry, material);
  sky.name = 'Céu e disco solar';
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  sky.userData.isSky = true;
  material.addEventListener('dispose',()=>sky.userData.moonMaps?.dispose());
  return sky;
}
/** Change atmospheric shader and actual prefiltered HDRI together. */
export function applySkyProfile(sky:ReturnType<typeof createSky>, profile:SkyProfileId, image:THREE.Texture|null, reduced:boolean) {
  const p=skyProfiles[profile], uniforms=sky.material.uniforms;
  uniforms.sunDirection.value.copy(skySunDirection(profile));
  uniforms.moonMode.value=profile==='moon'?1:0;
  if(profile==='moon'){
    const maps=sky.userData.moonMaps??=createMoonSkyMaps();uniforms.moonStars.value=maps.starMap;uniforms.moonEarth.value=maps.earthMap;
  }
  uniforms.horizon.value.set(p.horizon);uniforms.zenith.value.set(p.zenith);uniforms.sunlight.value.set(p.sunlight);
  uniforms.gradientHeight.value=p.gradientHeight;uniforms.haloStrength.value=p.haloStrength;
  uniforms.cloudAmount.value=reduced?0:p.cloudAmount;
  uniforms.diskRadius.value=p.diskRadius;uniforms.haloRadius.value=p.haloRadius;
  uniforms.hdrImage.value=image;uniforms.hdrEnabled.value=image?1:0;
}
