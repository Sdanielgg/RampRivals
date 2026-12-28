import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { seededRandom } from './visual-theme';
import { stuntPuddles, puddleCenter, puddleEdge, puddleSides, stuntWaterLevel } from './stunt-surfaces';

export const reflectionZones = [
  { x: 0, z: 0, range: 34 },
  { x: 70, z: 3, range: 22 },
] as const;
export const reflectionSize = { width: 384, height: 256 } as const;

const puddleZones = stuntPuddles.map(puddle => ({ ...puddleCenter(puddle), range: 48 }));
export function reflectionNear(x: number, z: number, stunt = false) {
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
      const a=puddleEdge(puddle,i,.76),b=puddleEdge(puddle,i,1);
      inner.push(add(a.x,a.z,.94));outer.push(add(b.x,b.z,0));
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

const shader = {
  name: 'RampRivalsPlanarReflection',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
  },
  vertexShader: `
    uniform mat4 textureMatrix;
    attribute float reflectStrength;
    varying vec4 vUv;
    varying vec3 vWorldPosition;
    varying float vStrength;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
      vStrength = reflectStrength;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
    }
  `,
  fragmentShader: `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    varying vec3 vWorldPosition;
    varying float vStrength;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec3 eye = normalize(cameraPosition - vWorldPosition);
      float fresnel = pow(1.0 - clamp(eye.y, 0.0, 1.0), 2.0);
      vec3 reflected = texture2DProj(tDiffuse, vUv).rgb;
      float alpha = (0.32 + 0.46 * fresnel) * vStrength;
      gl_FragColor = vec4(mix(reflected, reflected * color, 0.18), alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export function createPlanarReflection() {
  const geometry = reflectionGeometry();
  const puddleGeometry = stuntReflectionGeometry();
  let stuntActive = false;
  const reflector = new Reflector(geometry, {
    color: '#c4d6db', textureWidth: reflectionSize.width, textureHeight: reflectionSize.height,
    clipBias: .002, multisample: 0, shader,
  });
  const material = reflector.material as THREE.ShaderMaterial;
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
  const renderMirror = reflector.onBeforeRender;
  reflector.onBeforeRender = function (renderer, scene, camera, geo, mat, group) {
    if (!enabled || !supported || !near) return;
    const now = Date.now();
    // At most 30 reflection renders per second, only while a reflective patch is nearby.
    if (now - lastRender < 32) return;
    const currentTarget = renderer.getRenderTarget();
    const currentXr = renderer.xr.enabled;
    const currentShadowUpdate = renderer.shadowMap.autoUpdate;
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
      renderMirror.call(reflector, renderer, scene, camera, geo, mat, group);
    } catch {
      // A device without a compatible framebuffer still has the original playable surface.
      supported = false;
      renderer.xr.enabled = currentXr;
      renderer.shadowMap.autoUpdate = currentShadowUpdate;
      renderer.setRenderTarget(currentTarget);
      reflector.visible = false;
    }
  };
  function updateVisibility() { reflector.visible = enabled && supported && near; }
  return {
    mesh: reflector,
    update(position: THREE.Vector3, stunt = false) {
      if(stunt!==stuntActive){
        stuntActive=stunt;reflector.geometry=stunt?puddleGeometry:geometry;
        reflector.position.y=stunt?stuntWaterLevel:.017;
        lastRender=-Infinity;
      }
      near=reflectionNear(position.x,position.z,stunt);updateVisibility();
    },
    setReduced(reduced: boolean) { enabled = !reduced; lastRender = -Infinity; updateVisibility(); },
    dispose() { reflector.dispose(); geometry.dispose(); puddleGeometry.dispose(); },
  };
}

