import * as THREE from 'three';

/** Volume de la coque dans le repère du bateau : demi-largeur extérieure selon (z, y). */
export const HULL = { z0: -4.95, z1: 4.05, y0: -0.7, y1: 1.7, nz: 160, ny: 64 };

/**
 * Projette les triangles de la coque sur le plan (z, y) et garde la plus grande largeur.
 * L'océan s'en sert pour retirer l'eau exactement à l'intérieur de la coque, ni plus ni moins.
 */
export function hullProfile(meshes: THREE.Mesh[]) {
  const { z0, z1, y0, y1, nz, ny } = HULL, w = new Float32Array(nz * ny), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (const m of meshes) {
    const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count;
    for (let t = 0; t < n; t += 3) {
      [A, B, C].forEach((v, k) => v.fromBufferAttribute(p, ix ? ix.getX(t + k) : t + k));
      const P = [A, B, C].map((v) => [((v.z - z0) / (z1 - z0)) * nz - 0.5, ((v.y - y0) / (y1 - y0)) * ny - 0.5, Math.abs(v.x)]);
      const [a, b, c] = P, det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(det) < 1e-6) continue;
      for (let i = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); i <= Math.min(nz - 1, Math.max(a[0], b[0], c[0])); i++)
        for (let j = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); j <= Math.min(ny - 1, Math.max(a[1], b[1], c[1])); j++) {
          const u = ((i - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (j - a[1])) / det, v = ((b[0] - a[0]) * (j - a[1]) - (i - a[0]) * (b[1] - a[1])) / det;
          if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue;
          const x = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]), k = j * nz + i; if (x > w[k]) w[k] = x;
        }
    }
  }
  // au-dessus du plat-bord, la colonne entière reste au sec : une vague haute ne traverse pas le pont
  for (let i = 0; i < nz; i++) for (let j = 1; j < ny; j++) { const k = j * nz + i; w[k] = Math.max(w[k], w[k - nz]); }
  return w;
}
export function hullTexture(meshes: THREE.Mesh[]) {
  const t = new THREE.DataTexture(Uint16Array.from(hullProfile(meshes), (v) => THREE.DataUtils.toHalfFloat(v)), HULL.nz, HULL.ny, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}
