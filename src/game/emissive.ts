import * as THREE from 'three';
import type { ProceduralTextures } from './procedural-textures';
import type { VehicleSpec } from './vehicles';

export function emissiveMaterial(color: THREE.ColorRepresentation, intensity: number, name = 'emissive') {
  return new THREE.MeshStandardMaterial({ name, color, emissive: color, emissiveIntensity: intensity, roughness: .48 });
}

/** A small depth-tested halo, not a full-screen bloom pass or a dynamic light. */
export function glowSprite(textures: ProceduralTextures, color: THREE.ColorRepresentation, width: number, height: number, opacity: number) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: textures.getGlow(), color, opacity, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
  }));
  sprite.name = 'Halo emissivo';
  sprite.scale.set(width, height, 1);
  sprite.userData.isGlow = true;
  sprite.userData.glowActive = true;
  sprite.visible = textures.glowsEnabled();
  return sprite;
}

export function setGlowActive(sprite: THREE.Sprite, active: boolean, textures: ProceduralTextures) {
  sprite.userData.glowActive = active;
  sprite.visible = active && textures.glowsEnabled();
}

const positions = {
  crawler: { front: [.49, .52, -1.88], rear: [.59, .68, 1.86], frontSize: .65, rearSize: .48 },
  rally: { front: [.64, .53, -1.82], rear: [.65, .56, 1.83], frontSize: .62, rearSize: .48 },
  police:{front:[.66,.46,-1.92],rear:[.64,.49,1.88],frontSize:.48,rearSize:.42},
  truck:{front:[.68,.323,-1.89],rear:[.72,.174,1.88],frontSize:.48,rearSize:.42},
  spy:{front:[.68,.43,-1.93],rear:[.63,.49,1.86],frontSize:.48,rearSize:.42},
  suv:{front:[.65,.55,-1.91],rear:[.65,.57,1.91],frontSize:.39,rearSize:.42},
  formula:{front:[.60,.15,-1.95],rear:[.24,.23,1.85],frontSize:.36,rearSize:.36},
  boat:{front:[.20,.63,-1.84],rear:[.68,.56,1.58],frontSize:.50,rearSize:.42},
  bike:{front:[.24,.70,-1.55],rear:[.21,.67,1.72],frontSize:.48,rearSize:.36},
  wagon:{front:[.67,.67,-1.85],rear:[.68,.64,1.85],frontSize:.57,rearSize:.42},
  tram:{front:[.55,.47,-1.89],rear:[.55,.47,1.89],frontSize:.57,rearSize:.42},
  roadster:{front:[.71,.32,-1.87],rear:[.73,.46,1.87],frontSize:.57,rearSize:.42},
  ambulance:{front:[.64,.52,-1.86],rear:[.73,.69,1.87],frontSize:.57,rearSize:.42},
  steam:{front:[.62,.49,-1.86],rear:[.62,.48,1.83],frontSize:.57,rearSize:.42},
  cart:{front:[.64,.52,-1.89],rear:[.64,.53,1.86],frontSize:.57,rearSize:.42},
} as const;

/** Lamps are at the actual model's lens positions. No collision or network state. */
export function attachVehicleLighting(body: THREE.Group, spec: VehicleSpec, textures?: ProceduralTextures) {
  const tails = new Set<THREE.MeshStandardMaterial>();
  body.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (material instanceof THREE.MeshStandardMaterial && material.name === 'tail') tails.add(material);
    }
  });
  const rear: THREE.Sprite[] = [];
  // Lens halos fade when viewed from the opposite side of the car.
  const orientation = new THREE.Quaternion();
  const axis = new THREE.Vector3(); const position = new THREE.Vector3(); const view = new THREE.Vector3();
  function directional(sprite: THREE.Sprite, sign: number, strength: number) {
    sprite.userData.baseOpacity = strength;
    sprite.onBeforeRender = (_renderer, _scene, camera) => {
      body.getWorldQuaternion(orientation); body.getWorldPosition(position);
      camera.getWorldPosition(view); view.sub(position).normalize();
      axis.set(0, 0, sign).applyQuaternion(orientation);
      const facing = THREE.MathUtils.smoothstep(axis.dot(view), .03, .55);
      sprite.material.opacity = sprite.userData.baseOpacity * facing * (body.userData.ghostOpacity??1);
    };
  }
  if (textures) {
    const lights = positions[spec.id];
    for (const side of [-1, 1]) {
      const headlight = glowSprite(textures, '#fff0bd', lights.frontSize, lights.frontSize, .48);
      headlight.name = 'Halo do farol';
      headlight.position.set(side * lights.front[0], lights.front[1], lights.front[2]);
      directional(headlight, -1, .48); body.add(headlight);
      const taillight = glowSprite(textures, '#ff3426', lights.rearSize, lights.rearSize * .8, .26);
      taillight.name = 'Halo traseiro';
      taillight.position.set(side * lights.rear[0], lights.rear[1], lights.rear[2]);
      directional(taillight, 1, .26); body.add(taillight); rear.push(taillight);
    }
  }
  let braking = false;
  return (value: boolean) => {
    if (braking === value) return;
    braking = value;
    tails.forEach(material => { material.emissiveIntensity = value ? 2.2 : .8; });
    rear.forEach(sprite => {
      sprite.userData.baseOpacity = value ? .65 : .26;
      sprite.material.opacity = sprite.userData.baseOpacity;
      const size = positions[spec.id].rearSize * (value ? 1.35 : 1);
      sprite.scale.set(size, size * .8, 1);
    });
  };
}
