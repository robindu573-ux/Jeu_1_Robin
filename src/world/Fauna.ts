import * as THREE from 'three';
import { instanced } from '../core/Assets';
import { fishSkin } from './fish';
import { Rng } from '../core/util';
import { drowned, type Terrain } from './Terrain';

export interface School { x: number; y: number; z: number; r: number; sp: number; n: number; g: THREE.Group; ph: number[]; tall: number; }
/** Bancs de poissons : orbites bruitées, instanciées ; servent aussi d'échos sonar et de zones de pêche. */
export class Fauna {
  group = new THREE.Group();
  schools: School[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private s = new THREE.Vector3(); private p = new THREE.Vector3();
  constructor(t: Terrain) {
    const rng = new Rng(77);
    for (let i = 0; i < 24; i++) {
      const a = rng.range(0, 6.28), r = i < 3 ? 24 + i * 9 : rng.range(30, 330), x = Math.cos(a) * r, z = Math.sin(a) * r, h = t.height(x, z);
      if (h > -9) continue;
      const n = 26 + rng.int(20), g = instanced('fish', Array.from({ length: n }, () => new THREE.Matrix4()), { cast: false });
      // espèces selon la profondeur : récif, pleine eau, abysses
      const deep = h < -48, kind = deep ? 'abyssal' : (['mackerel', 'snapper', 'sergeant'] as const)[i % 3], skin = fishSkin(kind);
      g.traverse((o) => { o.frustumCulled = false; const m = o as THREE.Mesh; if (m.isMesh) m.material = skin; });
      this.group.add(g);
      this.schools.push({ x, y: Math.min(-2.5, h * rng.range(0.35, 0.8)), z, r: rng.range(3, 6), sp: rng.range(0.25, 0.5), n, g, tall: kind === 'sergeant' ? 1.45 : kind === 'snapper' ? 1.22 : 1, ph: Array.from({ length: n * 3 }, () => rng.next()) });
    }
  }
  private fr = new THREE.Frustum(); private vp = new THREE.Matrix4(); private ball = new THREE.Sphere();
  update(t: number, view: THREE.PerspectiveCamera, under: boolean) {
    const cam = view.position; this.fr.setFromProjectionMatrix(this.vp.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
    for (const s of this.schools) {
      const far = Math.hypot(s.x - cam.x, s.z - cam.z), R = s.r * 1.3 + 9;
      s.g.visible = far < 75 && cam.y < 3 && this.fr.intersectsSphere(this.ball.set(this.p.set(s.x, s.y, s.z), R)) && !drowned(cam, under, Math.max(0, far - R), s.y + 2);
      if (!s.g.visible) continue;
      const cx = s.x + Math.sin(t * 0.05 + s.r) * 6, cz = s.z + Math.cos(t * 0.04) * 6;
      for (let i = 0; i < s.n; i++) {
        const a = s.ph[i * 3] * 1.9 + t * s.sp, r = s.r * (0.7 + s.ph[i * 3 + 1] * 0.6), sc = 0.8 + s.ph[i * 3 + 2] * 0.9;
        this.p.set(cx + Math.cos(a) * r, s.y + (s.ph[i * 3 + 2] - 0.5) * 2.6 + Math.sin(t * 0.7 + i) * 0.2, cz + Math.sin(a) * r);
        this.e.set(0, -a + Math.PI + Math.sin(t * 9 + i * 2) * 0.16, 0);
        this.m.compose(this.p, this.q.setFromEuler(this.e), this.s.set(sc, sc * s.tall, sc));
        for (const c of s.g.children) (c as THREE.InstancedMesh).setMatrixAt(i, this.m);
      }
      for (const c of s.g.children) (c as THREE.InstancedMesh).instanceMatrix.needsUpdate = true;
    }
  }
}
