/** Houle de Gerstner — source unique pour le GPU (shader) et le CPU (flottabilité). */
export interface Wave { dx: number; dz: number; k: number; a: number; q: number; w: number; }
const mk = (deg: number, len: number, a: number, q: number): Wave => {
  const r = (deg * Math.PI) / 180, k = (Math.PI * 2) / len;
  return { dx: Math.cos(r), dz: Math.sin(r), k, a, q, w: Math.sqrt(9.81 * k) };
};
export const WAVES: Wave[] = [
  mk(18, 46, 0.24, 0.5), mk(-24, 29, 0.17, 0.55), mk(52, 18.5, 0.1, 0.6), mk(-61, 12.5, 0.065, 0.6),
  mk(5, 8.3, 0.045, 0.6), mk(96, 5.9, 0.028, 0.5), mk(-38, 4.1, 0.019, 0.5),
];
/** Déplacement d'un point au repos (x,z) ; écrit [dx, y, dz]. */
export function displace(x: number, z: number, t: number, amp: number, out: number[]) {
  let ox = 0, oy = 0, oz = 0;
  for (const w of WAVES) {
    const p = w.k * (w.dx * x + w.dz * z) - w.w * t, a = w.a * amp, c = Math.cos(p);
    ox += w.q * a * w.dx * c; oz += w.q * a * w.dz * c; oy += a * Math.sin(p);
  }
  out[0] = ox; out[1] = oy; out[2] = oz;
  return out;
}
const T = [0, 0, 0];
/** Hauteur de la surface à la verticale de (x,z) : inversion par point fixe. */
export function waveHeight(x: number, z: number, t: number, amp: number) {
  let u = x, v = z;
  for (let i = 0; i < 3; i++) { displace(u, v, t, amp, T); u = x - T[0]; v = z - T[2]; }
  return displace(u, v, t, amp, T)[1];
}
export const WAVES_GLSL = `
const int NW = ${WAVES.length};
const vec4 WV[NW] = vec4[](${WAVES.map((w) => `vec4(${w.dx.toFixed(5)},${w.dz.toFixed(5)},${w.k.toFixed(6)},${w.a.toFixed(4)})`).join(',')});
const vec2 WQ[NW] = vec2[](${WAVES.map((w) => `vec2(${w.q.toFixed(3)},${w.w.toFixed(6)})`).join(',')});
`;
