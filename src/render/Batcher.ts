import * as THREE from 'three';

/** Calque des maillages issus de model() : la caméra du monde ne les voit pas, c'est le Batcher qui les dessine. */
export const BATCH = 3;
/** Semis fixe (rochers, coraux, palmiers) : positions connues d'avance, triées une à une à chaque image. */
interface Scatter { ims: THREE.InstancedMesh[]; m: Float32Array; s: Float32Array; n: number; cast: boolean; }
interface Bucket { im: THREE.InstancedMesh; n: number; idle: number; }

/**
 * Regroupe à chaque image les maillages identiques (même géométrie, même matériau) en un seul appel de dessin,
 * après tri par champ de vision, taille à l'écran et visibilité.
 */
export class Batcher {
  group = new THREE.Group();
  /** Nombre d'objets dessinés à la dernière image. */
  drawn = 0;
  private buckets = new Map<number, Bucket>();
  private fr = new THREE.Frustum(); private vp = new THREE.Matrix4(); private s = new THREE.Sphere();
  private cx = 0; private cy = 0; private cz = 0; private shadows = false;
  private hidden: ((s: THREE.Sphere) => boolean) | null = null;
  private scatters: Scatter[] = [];
  constructor(private shared: Set<THREE.Material>) { this.group.matrixAutoUpdate = false; }

  /** Les matrices monde doivent être à jour. `shadows` garde aussi les objets proches hors champ qui portent une ombre. */
  update(scene: THREE.Scene, cam: THREE.PerspectiveCamera, shadows: boolean, hidden: ((s: THREE.Sphere) => boolean) | null) {
    this.fr.setFromProjectionMatrix(this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.cx = cam.position.x; this.cy = cam.position.y; this.cz = cam.position.z; this.shadows = shadows; this.hidden = hidden; this.drawn = 0;
    for (const b of this.buckets.values()) b.n = 0;
    this.walk(scene);
    for (const c of this.scatters) this.sow(c);
    for (const [k, b] of this.buckets) {
      const im = b.im; im.visible = b.n > 0; im.count = b.n; this.drawn += b.n;
      if (b.n) { b.idle = 0; im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, b.n * 16); im.instanceMatrix.needsUpdate = true; }
      else if (++b.idle > 1800) { im.removeFromParent(); im.dispose(); this.buckets.delete(k); }
    }
  }
  /** Confie au tri un groupe rendu par instanced(). */
  scatter(g: THREE.Group, matrices: THREE.Matrix4[], cast: boolean) {
    const ims = g.children as THREE.InstancedMesh[], n = matrices.length, m = new Float32Array(n * 16), s = new Float32Array(n * 4), box = new THREE.Box3(), q = new THREE.Sphere();
    for (const im of ims) { im.geometry.computeBoundingBox(); box.union(im.geometry.boundingBox!); im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    matrices.forEach((x, i) => { x.toArray(m, i * 16); box.getBoundingSphere(q).applyMatrix4(x); s.set([q.center.x, q.center.y, q.center.z, q.radius], i * 4); });
    this.scatters.push({ ims, m, s, n, cast });
  }
  private sow(c: Scatter) {
    const first = c.ims[0], out = first.instanceMatrix.array; let n = 0;
    for (let o: THREE.Object3D | null = first.parent; o; o = o.parent) if (!o.visible) return;
    for (let i = 0; i < c.n; i++) {
      const j = i * 4; this.s.center.set(c.s[j], c.s[j + 1], c.s[j + 2]); this.s.radius = c.s[j + 3];
      if (!this.keep(this.s, c.cast)) continue;
      const a = i * 16, b = n++ * 16; for (let k = 0; k < 16; k++) out[b + k] = c.m[a + k];
    }
    for (const im of c.ims) {
      im.count = n; im.visible = n > 0; if (!n) continue;
      if (im !== first) im.instanceMatrix = first.instanceMatrix; // mêmes places pour toutes les parties du modèle
      im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, n * 16); im.instanceMatrix.needsUpdate = true;
    }
    this.drawn += n;
  }
  /** Assez gros, dans le champ (ou assez près pour y projeter son ombre) et non masqué. */
  private keep(s: THREE.Sphere, cast: boolean) {
    const d = Math.hypot(s.center.x - this.cx, s.center.y - this.cy, s.center.z - this.cz) - s.radius;
    if (d > 0) {
      if (s.radius < d * 0.0022) return false; // moins de trois pixels
      if (!this.fr.intersectsSphere(s) && !(this.shadows && cast && d < 36)) return false;
    }
    return !this.hidden?.(s);
  }
  private walk(o: THREE.Object3D) {
    if (!o.visible || o === this.group) return;
    if (o.layers.mask === 1 << BATCH) {
      const m = o as THREE.Mesh, mat = m.material as THREE.Material;
      if (this.shared.has(mat)) this.push(m, mat); else m.layers.set(0); // matériau propre à l'objet : dessin ordinaire
    }
    const c = o.children; for (let i = 0; i < c.length; i++) this.walk(c[i]);
  }
  private push(m: THREE.Mesh, mat: THREE.Material) {
    const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    if (!this.keep(this.s.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld), m.castShadow)) return;
    const k = (g.id * 4096 + mat.id) * 2 + (m.castShadow ? 1 : 0); let b = this.buckets.get(k);
    if (!b || b.n >= b.im.instanceMatrix.count) {
      const old = b, im = new THREE.InstancedMesh(g, mat, old ? old.im.instanceMatrix.count * 2 : 8);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = m.castShadow; im.receiveShadow = true; im.matrixAutoUpdate = false;
      if (old) { im.instanceMatrix.array.set(old.im.instanceMatrix.array); old.im.removeFromParent(); old.im.dispose(); }
      this.group.add(im); b = { im, n: old?.n ?? 0, idle: 0 }; this.buckets.set(k, b);
    }
    m.matrixWorld.toArray(b.im.instanceMatrix.array, b.n++ * 16);
  }
}
