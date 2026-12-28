import * as THREE from 'three';

export const aoSettings = { radius: 1.55, samples: 12, bias: .18, strength: 2.3, maxDarkness: .34, nearFade: 19, farFade: 38 } as const;

/** CPU reference for the same geometric occlusion term used in the shader. */
export function ambientOcclusionContribution(normal: THREE.Vector3, offset: THREE.Vector3) {
  const distance = offset.length();
  if (distance < .12 || distance >= aoSettings.radius) return 0;
  const cosine = normal.dot(offset) / distance;
  return Math.max(cosine - aoSettings.bias, 0) * (1 - THREE.MathUtils.smoothstep(distance, .28, aoSettings.radius));
}

/** The existing emission framebuffer exposes its hardware depth on supported GPUs.
 * Reconstruct view-space positions, estimate normals and sample the nearby hemisphere.
 * No extra normal buffer or render of the scene is needed.
 */
export const ambientOcclusionShader = `
  uniform vec2 depthTexel;
  uniform sampler2D sceneDepth;
  uniform float hasDepth;
  const float aoRadius = ${aoSettings.radius.toFixed(2)};
  const int aoSamples = ${aoSettings.samples};

  vec2 nearestDepthUv(vec2 uv) {
    return clamp((floor(uv / depthTexel) + 0.5) * depthTexel, depthTexel * 0.5, 1.0 - depthTexel * 0.5);
  }
  vec3 viewPosition(vec2 uv) {
    uv = nearestDepthUv(uv);
    // Native hardware depth is non-linear; inverse projection reconstructs the true point.
    float z = texture2D(sceneDepth, uv).r * 2.0 - 1.0;
    vec4 point = inverseProjection * vec4(uv * 2.0 - 1.0, z, 1.0);
    return point.xyz / point.w;
  }
  float screenAmbientOcclusion(vec2 uv) {
    if (hasDepth < 0.5) return 0.0;
    vec2 centerUv = nearestDepthUv(uv);
    vec3 center = viewPosition(centerUv);
    float depth = -center.z;
    if (depth >= ${aoSettings.farFade.toFixed(1)}) return 0.0;

    // Choose the closest-depth neighbour on each axis to avoid normals crossing silhouettes.
    vec3 dxRight = viewPosition(centerUv + vec2(depthTexel.x * 2.0, 0.0)) - center;
    vec3 dxLeft = center - viewPosition(centerUv - vec2(depthTexel.x * 2.0, 0.0));
    vec3 dyUp = viewPosition(centerUv + vec2(0.0, depthTexel.y * 2.0)) - center;
    vec3 dyDown = center - viewPosition(centerUv - vec2(0.0, depthTexel.y * 2.0));
    vec3 dx = abs(dxRight.z) < abs(dxLeft.z) ? dxRight : dxLeft;
    vec3 dy = abs(dyUp.z) < abs(dyDown.z) ? dyUp : dyDown;
    vec3 face = cross(dx, dy);
    if (length(face) < 0.0001) return 0.0;
    vec3 normal = normalize(face);
    if (dot(normal, -center) < 0.0) normal = -normal;

    // Radius expressed in metres then projected into pixels, so near tyres and barriers
    // receive contact shading without exaggerating distant silhouettes.
    vec2 projectionScale = vec2(1.0 / inverseProjection[0][0], 1.0 / inverseProjection[1][1]);
    vec2 radiusUv = min(vec2(0.16), projectionScale * (aoRadius * 0.5 / depth));
    float obscured = 0.0;
    for (int i = 0; i < aoSamples; i++) {
      float angle = (float(i) + 0.35) * 6.2831853 / float(aoSamples);
      float ring = mod(float(i), 2.0) == 0.0 ? 0.52 : 0.94;
      vec2 sampleUv = centerUv + vec2(cos(angle), sin(angle)) * radiusUv * ring;
      if (any(lessThan(sampleUv, vec2(0.0))) || any(greaterThan(sampleUv, vec2(1.0)))) continue;
      vec3 delta = viewPosition(sampleUv) - center;
      float distance = length(delta);
      if (distance < 0.12 || distance >= aoRadius) continue;
      float hemisphere = max(dot(normal, delta / distance) - ${aoSettings.bias.toFixed(2)}, 0.0);
      obscured += hemisphere * (1.0 - smoothstep(0.28, aoRadius, distance));
    }
    float fade = 1.0 - smoothstep(${aoSettings.nearFade.toFixed(1)}, ${aoSettings.farFade.toFixed(1)}, depth);
    return min(${aoSettings.maxDarkness.toFixed(2)}, obscured / float(aoSamples) * ${aoSettings.strength.toFixed(2)}) * fade;
  }
`;
