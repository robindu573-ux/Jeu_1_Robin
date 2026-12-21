/** Uniforms d'ambiance partagés entre ciel, océan et composition. */
import * as THREE from 'three';
export const env = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.3, 0.6, 0.2) },
  uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(1, 0.9, 0.75) },
  uZenith: { value: new THREE.Color(0.1, 0.25, 0.6) },
  uHorizon: { value: new THREE.Color(0.6, 0.75, 0.9) },
  uNight: { value: 0 },
  uCloud: { value: 0.45 },
  uUtil: { value: null as THREE.Texture | null },
  uWaterNormal: { value: null as THREE.Texture | null },
  uFog: { value: 0.0016 },
  uAbsorb: { value: new THREE.Vector3(0.16, 0.05, 0.036) },
  uScatter: { value: new THREE.Color(0.02, 0.12, 0.16) },
  uAmp: { value: 1 },
};
export const ENV_GLSL = `
uniform float uTime, uNight, uCloud, uFog, uAmp;
uniform vec3 uSunDir, uMoonDir, uSunCol, uZenith, uHorizon, uAbsorb, uScatter;
uniform sampler2D uUtil, uWaterNormal;
vec3 skyBase(vec3 d) {
  float h = max(d.y, 0.);
  vec3 c = mix(uHorizon, uZenith, 1. - exp(-h * 3.4));
  float s = max(dot(d, uSunDir), 0.);
  c += uSunCol * (pow(s, 6.) * .10 + pow(s, 48.) * .22) * (1. - h * .4);
  c += vec3(.25, .35, .55) * pow(max(dot(d, uMoonDir), 0.), 60.) * .12 * uNight;
  return c;
}
vec2 cloudUV(vec3 d) { return d.xz / (max(d.y, 0.) + .16) * .085 + uTime * .0006; }
float cloudN(vec2 p) {
  return texture2D(uUtil, p).b * .55 + texture2D(uUtil, p * 2.7 + .31 - uTime * .0004).b * .28 + texture2D(uUtil, p * 7.1 + .7).b * .17;
}
vec4 clouds(vec3 d) {
  if (d.y < .005) return vec4(0.);
  vec2 p = cloudUV(d);
  float th = mix(.74, .30, uCloud);
  float n = smoothstep(th, th + .26, cloudN(p));
  float sh = smoothstep(th, th + .34, cloudN(p + normalize(uSunDir.xz + 1e-4) * .016));
  vec3 lit = uSunCol * (.62 + .5 * pow(max(dot(d, uSunDir), 0.), 5.)) + uZenith * .5 + uHorizon * .16;
  vec3 dark = uHorizon * .42 + uZenith * .35;
  vec3 c = mix(lit, dark, sh * (.55 + .4 * uCloud));
  return vec4(c, n * smoothstep(.0, .12, d.y));
}
vec3 aerial(vec3 col, vec3 dir, float dist) {
  float f = 1. - exp(-dist * uFog);
  return mix(col, skyBase(normalize(vec3(dir.x, max(dir.y, .015), dir.z))), f);
}
/** Diffusion dans l'eau vue depuis la direction d. */
vec3 scatterIn(vec3 d, float camY) {
  float up = d.y * .5 + .5;
  return uScatter * mix(.35, 1.9, up * up) * (1. + .8 * pow(max(dot(d, uSunDir), 0.), 4.));
}
`;
