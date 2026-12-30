import * as THREE from 'three';
import { bakedPixels } from './prebaked-textures';

export const gradingSettings = {
  size: 32, columns: 8, rows: 4, contrast: .24, saturation: 1.10,
  shadows: [-.022, .010, .032],
  highlights: [.035, .012, -.025],
} as const;

type RGB = [number, number, number];

/** Display-space split toning: keep black and white endpoints, enrich midtones,
 * cool shadows and warm highlights without making traffic/checkpoint colours unreadable.
 */
export function gradeColor(r: number, g: number, b: number): RGB {
  const { contrast, saturation, shadows, highlights } = gradingSettings;
  const luminance = r * .2126 + g * .7152 + b * .0722;
  const curved = luminance * luminance * (3 - 2 * luminance);
  const mid = THREE.MathUtils.lerp(luminance, curved, contrast);
  const dark = (1 - THREE.MathUtils.smoothstep(luminance, .04, .52))
    * THREE.MathUtils.smoothstep(luminance, 0, .12);
  const bright = THREE.MathUtils.smoothstep(luminance, .46, .94)
    * (1 - THREE.MathUtils.smoothstep(luminance, .94, 1));
  const channels = [r, g, b];
  return channels.map((value, i) => THREE.MathUtils.clamp(
    mid + (value - luminance) * saturation + shadows[i] * dark + highlights[i] * bright, 0, 1,
  )) as RGB;
}

/** Store a 32³ RGB colour cube in 8 by 4 tiles. One small, generated RGBA8 texture. */
export function colorGradingPixels() {
  const { size, columns, rows } = gradingSettings;
  const width = size * columns; const height = size * rows;
  const pixels = new Uint8Array(width * height * 4);
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    const x = (b % columns) * size + r; const y = Math.floor(b / columns) * size + g;
    const index = (y * width + x) * 4;
    const colour = gradeColor(r / (size - 1), g / (size - 1), b / (size - 1));
    for (let channel = 0; channel < 3; channel++) pixels[index + channel] = Math.round(colour[channel] * 255);
    pixels[index + 3] = 255;
  }
  return pixels;
}
export function createColorGradingLut(){
  const {size,columns,rows}=gradingSettings,width=size*columns,height=size*rows;
  const pixels=bakedPixels('base','grading',width*height*4)??colorGradingPixels();
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.name = 'Ramp Rivals / Cinematic colour LUT';
  // RGB values represent already tone-mapped display-space colours, not linear lighting.
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false; texture.needsUpdate = true;
  return texture;
}

const { size, columns, rows } = gradingSettings;
export const colorGradingShader = `
  uniform sampler2D colorLut;
  vec3 lutSlice(vec2 rg, float blue) {
    vec2 tile = vec2(mod(blue, ${columns.toFixed(1)}), floor(blue / ${columns.toFixed(1)}));
    vec2 pixel = tile * ${size.toFixed(1)} + rg * ${(size - 1).toFixed(1)} + 0.5;
    return texture2D(colorLut, pixel / vec2(${(size * columns).toFixed(1)}, ${(size * rows).toFixed(1)})).rgb;
  }
  vec3 gradeFrame(vec3 colour) {
    colour = clamp(colour, 0.0, 1.0);
    float blue = colour.b * ${(size - 1).toFixed(1)};
    float lower = floor(blue);
    return mix(lutSlice(colour.rg, lower), lutSlice(colour.rg, min(lower + 1.0, ${(size - 1).toFixed(1)})), fract(blue));
  }
`;
