import * as THREE from 'three';

export type StaticInstance = {
  position: [number, number, number];
  scale: [number, number, number];
  yaw: number;
  color: THREE.ColorRepresentation;
};

/** Expo's native WebGL 1 adapter does not always expose ANGLE instancing. */
export function supportsGPUInstancing(renderer: Pick<THREE.WebGLRenderer, 'capabilities' | 'extensions' | 'getContext'>) {
  try {
    if (renderer.capabilities?.isWebGL2 === true) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      return typeof gl.drawElementsInstanced === 'function' && typeof gl.drawArraysInstanced === 'function' && typeof gl.vertexAttribDivisor === 'function';
    }
    if (!renderer.extensions?.has?.('ANGLE_instanced_arrays')) return false;
    const extension = renderer.extensions.get('ANGLE_instanced_arrays') as ANGLE_instanced_arrays | null;
    return !!extension && typeof extension.drawElementsInstancedANGLE === 'function' && typeof extension.drawArraysInstancedANGLE === 'function' && typeof extension.vertexAttribDivisorANGLE === 'function';
  } catch {
    return false;
  }
}

/** One geometry, one material and one matrix/colour per repeated object. */
export function createInstancedBatch(name: string, geometry: THREE.BufferGeometry, instances: StaticInstance[], roughness = 1) {
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness, flatShading: true, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, material, instances.length);
  const transform = new THREE.Object3D(); const colour = new THREE.Color();
  instances.forEach((instance, index) => {
    transform.position.set(...instance.position);
    transform.scale.set(...instance.scale);
    transform.rotation.set(0, instance.yaw, 0);
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
    mesh.setColorAt(index, colour.set(instance.color));
  });
  mesh.name = name;
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage); mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.setUsage(THREE.StaticDrawUsage); mesh.instanceColor.needsUpdate = true;
  }
  mesh.computeBoundingBox(); mesh.computeBoundingSphere();
  mesh.receiveShadow = true;
  return mesh;
}

