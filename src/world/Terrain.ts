import * as THREE from 'three';
import { maps, instanced } from '../core/Assets';
import { clamp, fbm2, lerp, noise2, Rng, smooth } from '../core/util';
import { ISLES, SITES } from './layout';
import type { Batcher } from '../render/Batcher';
import { box, ColliderSet } from '../core/Collision';

const SIZE = 1100, N = 330, CELL = SIZE / N, V = N + 1;

export function heightFn(x: number, z: number) {
  const d = Math.hypot(x, z);
  let h = -17 - 26 * smooth(30, 210, d) - 18 * smooth(190, 420, d);
  h += (fbm2(x * 0.011 + 40, z * 0.011 + 7, 5) - 0.5) * 26 * smooth(8, 90, d);
  h += (fbm2(x * 0.06, z * 0.06, 3) - 0.5) * 3.4;
  const ridge = 1 - Math.abs(noise2(x * 0.017 + 90, z * 0.017) * 2 - 1);
  h += Math.pow(ridge, 5) * 13 * smooth(60, 160, d);
  h = Math.min(h, -9);
  for (const i of ISLES) {
    const a = Math.atan2(z - i.z, x - i.x);
    const r = i.r * (0.8 + 0.4 * noise2(Math.cos(a) * 1.8 + i.x, Math.sin(a) * 1.8 + i.z));
    const k = smooth(r, r * 0.12, Math.hypot(x - i.x, z - i.z));
    if (k > 0) h = lerp(h, i.h + (fbm2(x * 0.05, z * 0.05, 4) - 0.5) * i.h * 1.2, Math.pow(k, 0.85));
  }
  for (const s of SITES) {
    const k = smooth(s.flat * 2, s.flat, Math.hypot(x - s.x, z - s.z));
    h = lerp(h, s.y + (fbm2(x * 0.1, z * 0.1, 2) - 0.5) * 0.8, k);
  }
  return h;
}

/** L'eau absorbe tout au-delà d'une certaine épaisseur traversée : inutile de dessiner ce qui se trouve derrière. */
export function drowned(cam: THREE.Vector3, under: boolean, dist: number, top: number) {
  if (under) return dist > 150;
  return top < -2 && (dist * -top) / (Math.max(cam.y, 0.2) - top) > 90;
}

export class Terrain {
  group = new THREE.Group();
  colliders = new ColliderSet();
  private h = new Float32Array(V * V);
  private chunks: { g: THREE.Object3D; x: number; z: number; r: number; top: number }[] = [];

  constructor(batch: Batcher) {
    const pos = new Float32Array(V * V * 3), uv = new Float32Array(V * V * 2);
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const k = j * V + i, x = i * CELL - SIZE / 2, z = j * CELL - SIZE / 2, y = heightFn(x, z);
      this.h[k] = y;
      pos.set([x, y, z], k * 3); uv.set([x / 5, z / 5], k * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const quads = (i0: number, i1: number, j0: number, j1: number) => { const idx: number[] = []; for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const k = j * V + i; idx.push(k, k + V, k + 1, k + 1, k + V, k + V + 1); } return idx; };
    g.setIndex(quads(0, N, 0, N));
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ map: maps.sand.map, normalMap: maps.sand.normalMap, roughness: 0.92, metalness: 0 });
    m.onBeforeCompile = (s) => {
      s.uniforms.tRock = { value: maps.rock.map }; s.uniforms.tRockN = { value: maps.rock.normalMap };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = position; vWn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          uniform sampler2D tRock, tRockN; varying vec3 vWp; varying vec3 vWn; float rockK;
          vec4 tri(sampler2D t, vec3 p, vec3 n){ vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z;
            return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z; }`)
        .replace('#include <map_fragment>', `
          vec4 sandC = texture2D(map, vMapUv); vec4 sandL = texture2D(map, vMapUv * .13);
          vec4 rockC = tri(tRock, vWp * .16, vWn) * .6 + tri(tRock, vWp * .041, vWn) * .5;
          rockK = smoothstep(.90, .74, normalize(vWn).y + (sandL.r - .6) * .5);
          vec3 sc = mix(sandC.rgb, sandL.rgb, .35);
          sc = mix(sc, sc * vec3(.62, .66, .60), smoothstep(-4., -26., vWp.y));
          sc = mix(sc, vec3(.13, .20, .07) * (.6 + sandC.r), smoothstep(2.2, 4.2, vWp.y + sandL.r * 1.5));
          sc *= mix(.55, 1., smoothstep(.0, .9, abs(vWp.y - .1)));
          diffuseColor.rgb *= mix(sc, rockC.rgb, rockK);`)
        .replace('#include <normal_fragment_maps>', `
          vec3 mapN = mix(texture2D(normalMap, vNormalMapUv).xyz * 2. - 1., tri(tRockN, vWp * .16, vWn).xyz * 2. - 1., rockK);
          mapN.xy *= mix(.8, 1.5, rockK);
          normal = normalize(tbn * mapN);`);
    };
    // dalles de 100 m : hors champ ou noyées dans l'eau, elles ne coûtent rien
    const C = 30, v = new THREE.Vector3();
    for (let j = 0; j < N; j += C) for (let i = 0; i < N; i += C) {
      const c = new THREE.BufferGeometry(), idx = quads(i, i + C, j, j + C), b = new THREE.Box3();
      for (const n of ['position', 'normal', 'uv']) c.setAttribute(n, g.attributes[n]);
      c.setIndex(idx); for (const k of idx) b.expandByPoint(v.fromBufferAttribute(g.attributes.position, k));
      c.boundingBox = b; c.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(c, m); mesh.receiveShadow = true; mesh.renderOrder = 1; this.group.add(mesh); // après les objets qui le cachent
      this.chunks.push({ g: mesh, x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, r: (C * CELL) / Math.SQRT2, top: b.max.y });
    }
    this.decorate(batch);
  }

  height(x: number, z: number) {
    const fx = clamp((x + SIZE / 2) / CELL, 0, N - 0.001), fz = clamp((z + SIZE / 2) / CELL, 0, N - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * V + i;
    const a = this.h[k], b = this.h[k + 1], c = this.h[k + V], d = this.h[k + V + 1];
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  private decorate(batch: Batcher) {
    const rng = new Rng(4242), set: Record<string, THREE.Matrix4[]> = {};
    const put = (name: string, x: number, z: number, s: number, dy = 0, tilt = 0) => {
      const y = this.height(x, z) + dy, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-tilt, tilt), rng.range(0, 6.28), rng.range(-tilt, tilt)));
      (set[name] ??= []).push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s * rng.range(0.8, 1.2), s)));
    };
    const free = (x: number, z: number, m = 0) => SITES.every((s) => Math.hypot(x - s.x, z - s.z) > s.flat * 0.8 + m) && Math.hypot(x, z) > 6;
    for (let i = 0; i < 520; i++) {
      const a = rng.range(0, 6.28), r = Math.sqrt(rng.next()) * 400, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!free(x, z, 3)) continue;
      const s = rng.chance(0.14) ? rng.range(3, 7) : rng.range(0.5, 2.2), y = this.height(x, z);
      if (y > 0.5 && s > 2.5) continue;
      put('rock' + rng.int(3), x, z, s, -s * 0.15, 0.3);
      if (s > 1.4) this.colliders.boxes.push(box(x, y + s * 0.2, z, s * 1.35, s * 1.3, s * 1.35));
    }
    // récifs : grappes de coraux et forêts de kelp
    for (let c = 0; c < 95; c++) {
      const a = rng.range(0, 6.28), r = 8 + Math.sqrt(rng.next()) * 330, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      const kelp = rng.chance(0.42), n = kelp ? 14 : 9;
      for (let i = 0; i < n; i++) {
        const x = cx + rng.range(-9, 9), z = cz + rng.range(-9, 9), y = this.height(x, z);
        if (y > -3 || !free(x, z)) continue;
        if (kelp) { if (y < -7) put('kelp', x, z, rng.range(0.9, Math.min(2.4, -y / 7)), -0.2); }
        else put('coral' + rng.int(3), x, z, rng.range(0.7, 2), 0, 0.15);
      }
    }
    for (const isl of ISLES) for (let i = 0; i < 26; i++) {
      const a = rng.range(0, 6.28), r = rng.range(0, isl.r * 0.6), x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r, y = this.height(x, z);
      if (y > 1.3) { put('palm', x, z, rng.range(0.8, 1.35), 0, 0.08); this.colliders.boxes.push(box(x, y + 1.5, z, 0.5, 3, 0.5)); }
    }
    for (const n in set) { const cast = n !== 'kelp', g = instanced(n, set[n], { cast }); this.group.add(g); batch.scatter(g, set[n], cast); }
  }
  update(cam: THREE.Vector3, under: boolean) {
    for (const c of this.chunks) { const d = Math.max(0, Math.hypot(c.x - cam.x, c.z - cam.z) - c.r); c.g.visible = !drowned(cam, under, d, c.top); }
  }
}
