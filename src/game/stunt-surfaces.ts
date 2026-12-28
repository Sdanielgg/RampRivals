import { stuntHeightAt, stuntLength, stuntPointAt } from './stunt-course';

// Surface changes are deliberate sections, not a random patchwork of individual triangles.
// The shared collision surface stays unchanged, including the six take-off profiles.
export const stuntDirtSections = [
  { start: 28, end: 166 },
  { start: 337, end: 548 },
  { start: 801, end: 946 },
  { start: 1158, end: 1352 },
] as const;

export function stuntDirtAt(distance: number) {
  const s = ((distance % stuntLength) + stuntLength) % stuntLength;
  return stuntDirtSections.some(section => s >= section.start && s < section.end);
}

type Puddle = { distance: number; lateral: number; width: number; length: number; seed: number };
const candidates: Puddle[] = [
  { distance: 36, lateral: 3.4, width: 3.1, length: 5.2, seed: 1 },
  { distance: 51, lateral: -4.1, width: 2.4, length: 3.8, seed: 2 },
  { distance: 316, lateral: -2.4, width: 3.6, length: 4.7, seed: 3 },
  { distance: 372, lateral: 4.4, width: 2.1, length: 4.3, seed: 4 },
  { distance: 587, lateral: -3.2, width: 3, length: 5.7, seed: 5 },
  { distance: 765, lateral: 2.5, width: 3.6, length: 5.4, seed: 6 },
  { distance: 808, lateral: -3.6, width: 3.2, length: 4.1, seed: 7 },
  { distance: 1116, lateral: 1.8, width: 4, length: 5.1, seed: 8 },
  { distance: 1205, lateral: -3.3, width: 2.9, length: 4.7, seed: 9 },
  { distance: 1356, lateral: 3.2, width: 3, length: 4.5, seed: 10 },
  { distance: 1494, lateral: -2.6, width: 3, length: 4.8, seed: 11 },
];

export const puddleSides = 32;
export const stuntWaterLevel = .091;
export function puddleCenter(puddle: Puddle) {
  const p = stuntPointAt(puddle.distance);
  return { x: p.x + p.nx * puddle.lateral, z: p.z + p.nz * puddle.lateral };
}

/** A continuous lobed outline, aligned with the road tangent and not a perfect ellipse. */
export function puddleEdge(puddle: Puddle, index: number, scale = 1) {
  const p = stuntPointAt(puddle.distance), center = puddleCenter(puddle);
  const a = index * Math.PI * 2 / puddleSides;
  const r = 1 + .13 * Math.sin(a * 3 + puddle.seed) + .08 * Math.cos(a * 5 - puddle.seed * .8);
  const u = Math.cos(a) * puddle.width * r * scale;
  const v = Math.sin(a) * puddle.length * r * scale;
  return { x: center.x + p.nx * u + p.dx * v, z: center.z + p.nz * u + p.dz * v };
}

// Reflection patches must be truly coplanar. Reject any candidate that would cover a slope.
export const stuntPuddles = candidates.filter(puddle => {
  const center = puddleCenter(puddle);
  return stuntHeightAt(center.x, center.z) < .001 &&
    Array.from({ length: puddleSides }, (_, i) => puddleEdge(puddle, i, 1.18))
      .every(point => stuntHeightAt(point.x, point.z) < .001);
});

