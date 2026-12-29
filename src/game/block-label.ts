import * as THREE from 'three';
import { PaintedMesh, RallyLook } from './visual-theme';

// A geometric pixel alphabet for the gantry. No texture, font file or canvas.
const glyphs: Record<string, string[]> = {
  H: ['10001','10001','10001','11111','10001','10001','10001'],
  N: ['10001','11001','11001','10101','10011','10011','10001'],
  F: ['11111','10000','10000','11110','10000','10000','10000'],
  B: ['11110','10001','10001','11110','10001','10001','11110'],
  G: ['01111','10000','10000','10111','10001','10001','01111'],
  '2': ['01110','10001','00001','00110','01000','10000','11111'],
  '4': ['00110','01010','10010','11111','00010','00010','00010'],
  C: ['01111','10000','10000','10000','10000','10000','01111'],
  D: ['11110','10001','10001','10001','10001','10001','11110'],
  E: ['11111','10000','10000','11110','10000','10000','11111'],
  O: ['01110','10001','10001','10001','10001','10001','01110'],
  T: ['11111','00100','00100','00100','00100','00100','00100'],
  U: ['10001','10001','10001','10001','10001','10001','01110'],
  A: ['01110','11011','10001','11111','10001','10001','10001'],
  I: ['111','010','010','010','010','010','111'],
  L: ['10000','10000','10000','10000','10000','10000','11111'],
  M: ['10001','11011','10101','10101','10001','10001','10001'],
  P: ['11110','10001','10001','11110','10000','10000','10000'],
  R: ['11110','10001','10001','11110','10100','10010','10001'],
  S: ['01111','10000','10000','01110','00001','00001','11110'],
  V: ['10001','10001','10001','10001','10001','01010','00100'],
  ' ': ['000'],
};

export function blockLabel(text: string, pixel: number) {
  const builder = new PaintedMesh();
  const letters = text.split('').map(letter => glyphs[letter] ?? glyphs[' ']);
  const width = letters.reduce((sum, rows) => sum + rows[0].length + 1, -1);
  const cube = new THREE.BoxGeometry(1, 1, 1);
  let column = -width / 2;
  for (let i = 0; i < letters.length; i++) {
    const letter = letters[i];
    for (let y = 0; y < letter.length; y++) for (let x = 0; x < letter[y].length; x++) {
      if (letter[y][x] !== '1') continue;
      builder.primitive(cube, [(column + x + .5) * pixel, (3 - y) * pixel, 0], [pixel * .94, pixel * .94, pixel * .22], i < 4 ? RallyLook.ivory : RallyLook.amber);
    }
    column += letter[0].length + 1;
  }
  cube.dispose();
  const sign = builder.mesh('RAMP RIVALS');
  if (sign.material instanceof THREE.MeshStandardMaterial) {
    sign.material.emissive.set('#ffe5a7'); sign.material.emissiveIntensity = .42;
  }
  return sign;
}
