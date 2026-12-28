import { Body, Box, Heightfield, Quaternion, Vec3, type Material, type World } from 'cannon-es';
import { stuntHeightAt, stuntRails, stuntTerrains } from './stunt-course';

export function addStuntCollisions(world: World, material: Material) {
  for (const tile of stuntTerrains) {
    const body = new Body({ mass: 0, material, position: new Vec3(tile.x, 0, tile.z) });
    const terrain = new Heightfield(tile.heights, { elementSize: 1 });
    terrain.material = material;
    body.addShape(terrain); body.quaternion.setFromEuler(-Math.PI / 2, 0, 0); world.addBody(body);
  }
  for (let i = 0; i < stuntRails.length; i += 24) {
    const rails = stuntRails.slice(i, i + 24);
    const origin = rails[0];
    const body = new Body({ mass: 0, material, position: new Vec3(origin.x, 0, origin.z) });
    for (const rail of rails) {
      const shape = new Box(new Vec3(.20, .40, rail.length / 2)); shape.material = material;
      const rotation = new Quaternion(); rotation.setFromEuler(0, rail.yaw, 0);
      body.addShape(shape, new Vec3(rail.x - origin.x, stuntHeightAt(rail.x, rail.z) + .4, rail.z - origin.z), rotation);
    }
    world.addBody(body);
  }
}
