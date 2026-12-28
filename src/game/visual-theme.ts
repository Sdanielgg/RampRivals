import * as THREE from 'three';

/** Rendering palette only. Physics and networking never depend on these colours. */
// Shared direction: a low morning sun above the driving horizon.
export const sunOffset = [-15, 8, -40] as const;

export const RallyLook = {
  sky: '#b7d4d7',
  ground: '#76865e',
  gravel: '#a89570',
  asphalt: '#303b42',
  ivory: '#eee8d6',
  amber: '#ffd129',
  rust: '#b84b38',
  steel: '#29383d',
  dark: '#17252c',
  glass: '#274550',
} as const;

/** Seeded variation keeps the scenery identical on every phone and every run. */
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

type Point = [number, number, number];

/** Bake differently coloured static triangles into one submission, without instancing. */
export class PaintedMesh {
  private positions: number[] = [];
  private colours: number[] = [];
  private colour = new THREE.Color();
  private vertex = new THREE.Vector3();
  private transform = new THREE.Object3D();

  triangle(a: Point, b: Point, c: Point, colour: THREE.ColorRepresentation) {
    this.colour.set(colour);
    this.positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.colours.push(this.colour.r, this.colour.g, this.colour.b);
  }

  primitive(geometry: THREE.BufferGeometry, position: Point, scale: Point, colour: THREE.ColorRepresentation, yaw = 0) {
    this.colour.set(colour);
    this.transform.position.set(...position);
    this.transform.scale.set(...scale);
    this.transform.rotation.set(0, yaw, 0);
    this.transform.updateMatrix();
    const vertices = geometry.getAttribute('position');
    const indices = geometry.getIndex();
    const count = indices ? indices.count : vertices.count;
    for (let i = 0; i < count; i++) {
      this.vertex.fromBufferAttribute(vertices, indices ? indices.getX(i) : i).applyMatrix4(this.transform.matrix);
      this.positions.push(this.vertex.x, this.vertex.y, this.vertex.z);
      this.colours.push(this.colour.r, this.colour.g, this.colour.b);
    }
  }

  mesh(name: string, basic = false) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const material = basic
      ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = !basic;
    return mesh;
  }
}
