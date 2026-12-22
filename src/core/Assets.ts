import * as THREE from 'three';
import { fishSkin, fishUV } from '../world/fish';
import { iconCell } from '../ui/icons';
import { BATCH } from '../render/Batcher';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const GROUPS = ['boat', 'weapons', 'base', 'dungeon', 'creatures', 'props', 'sites', 'gear', 'energy'];
const TEX = ['rust', 'paint', 'gunmetal', 'tread', 'wood', 'concrete', 'rock', 'sand', 'temple', 'rubber', 'skin', 'coral'];

const models = new Map<string, THREE.Object3D>();
export const mats: Record<string, THREE.Material> = {};
export const maps: Record<string, { map: THREE.Texture; normalMap: THREE.Texture; orm: THREE.Texture }> = {};
export const shared = { water: null as unknown as THREE.Texture, util: null as unknown as THREE.Texture, icons: null as unknown as THREE.Texture };
export const kelpUniforms = { uTime: { value: 0 } };

type Std = THREE.MeshStandardMaterialParameters & { ns?: number };

function pbr(tex: string, o: Std = {}) {
  const t = maps[tex];
  const { ns = 1, ...rest } = o;
  return new THREE.MeshStandardMaterial({
    map: t.map, normalMap: t.normalMap, roughnessMap: t.orm, metalnessMap: t.orm, aoMap: t.orm,
    roughness: 1, metalness: 1, vertexColors: true, normalScale: new THREE.Vector2(ns, ns), ...rest,
  });
}
const emissive = (color: number, k: number, base = 0x050505) =>
  new THREE.MeshStandardMaterial({ color: base, emissive: color, emissiveIntensity: k, roughness: 0.3, metalness: 0 });

function buildMaterials() {
  for (const n of ['rust', 'gunmetal', 'tread', 'wood', 'concrete', 'rock', 'temple', 'rubber', 'skin']) mats[n] = pbr(n);
  (mats.gunmetal as THREE.MeshStandardMaterial).color.set(0xe4e8ee);
  (mats.temple as THREE.MeshStandardMaterial).normalScale.set(1.4, 1.4);
  const paints: Record<string, number> = { white: 0xf2f2ee, orange: 0xd9622b, teal: 0x3f7f80, yellow: 0xd9a52e, navy: 0x29496b, grey: 0x6f7c80 };
  for (const [k, c] of Object.entries(paints)) mats['paint_' + k] = pbr('paint', { color: c });
  // armes : matières propres et serrées, sans la rouille des machines
  const gun = (color: number, roughness: number, metalness: number, ns: number, o: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, normalMap: maps.gunmetal.normalMap, normalScale: new THREE.Vector2(ns, ns), vertexColors: true, ...o });
  mats.gun_dark = gun(0x3a4046, 0.42, 0.85, 0.35); mats.gun_edge = gun(0xb4bac0, 0.3, 1, 0.3); mats.gun_poly = gun(0x1a1d1f, 0.62, 0, 0.5);
  mats.gun_white = gun(0xc6cac6, 0.4, 0.05, 0.22); mats.gun_orange = gun(0xc4481a, 0.42, 0.1, 0.22); mats.gun_yellow = gun(0xcf8f16, 0.42, 0.1, 0.22); mats.gun_teal = gun(0x2c6668, 0.5, 0.15, 0.4); mats.gun_navy = gun(0x24405c, 0.42, 0.25, 0.25);
  mats.gun_glass = new THREE.MeshPhysicalMaterial({ color: 0x58b0d0, roughness: 0.05, transparent: true, opacity: 0.13, depthWrite: false, envMapIntensity: 1.4 });
  mats.glove = pbr('rubber', { color: 0x8a9094, ns: 0.35 });
  mats.coral = pbr('coral', { color: 0xd98a72, side: THREE.DoubleSide });
  mats.glass = new THREE.MeshPhysicalMaterial({ color: 0x9fc4c8, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6 });
  mats.solar = new THREE.MeshStandardMaterial({ color: 0x0a1836, roughness: 0.15, metalness: 0.7 });
  mats.blade = pbr('gunmetal', { color: 0xffffff, map: null, roughness: 0.75, metalness: 1 });
  mats.gold = pbr('gunmetal', { color: 0xd9a441, map: null, roughness: 0.9 });
  mats.tooth = new THREE.MeshStandardMaterial({ color: 0xd8d2b8, roughness: 0.35 });
  mats.fish = fishSkin('mackerel');
  mats.leaf = new THREE.MeshStandardMaterial({ color: 0x4c7a35, roughness: 0.7, side: THREE.DoubleSide });
  mats.em_red = emissive(0xff2a14, 5);
  mats.em_cyan = emissive(0x28d8ff, 2.6);
  mats.em_screen = emissive(0x2bb8d8, 0.8);
  mats.em_amber = emissive(0xff9a2a, 3.5);
  mats.em_white = emissive(0xfff2dc, 5);
  mats.em_green = emissive(0x3bff7a, 0.9);
  mats.em_lava = emissive(0xff5a12, 5);
  mats.em_bio = emissive(0x25f0c0, 2.6, 0x0b2a26);
  mats.em_core = emissive(0x4aa8ff, 5);
  mats.em_eye = emissive(0xff3a1a, 5);
  mats.em_door = emissive(0x35ff80, 3);
  mats.em_lamp = emissive(0xff3020, 5);
  const kelp = new THREE.MeshStandardMaterial({ color: 0x5b7a2c, roughness: 0.55, side: THREE.DoubleSide, emissive: 0x0d1a05 });
  kelp.onBeforeCompile = (s) => {
    s.uniforms.uTime = kelpUniforms.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * .3 + instanceMatrix[3].z * .23;
          float k = position.y * position.y * .035;
          transformed.x += sin(uTime * .9 + ph + position.y * .55) * k;
          transformed.z += cos(uTime * .7 + ph * 1.3 + position.y * .4) * k;
        #endif`);
  };
  mats.kelp = kelp;
}

/** Lit un modèle, compressé (jeu construit, voir vite.config.ts) ou non. */
async function bytes(url: string) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url} : ${r.status}`);
  const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2); if (h[0] !== 0x1f || h[1] !== 0x8b) return b;
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export async function loadAssets(onProgress: (p: number) => void) {
  const tl = new THREE.TextureLoader();
  const base = import.meta.env.BASE_URL + 'assets/';
  let done = 0;
  const total = TEX.length * 3 + 2 + GROUPS.length;
  const tick = <T>(x: T) => { onProgress(++done / total); return x; };
  const tex = async (f: string, srgb = false) => {
    const t = await tl.loadAsync(`${base}tex/${f}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return tick(t);
  };
  await Promise.all([
    ...TEX.map(async (n) => {
      const [map, normalMap, orm] = await Promise.all([tex(n + '_albedo', true), tex(n + '_normal'), tex(n + '_orm')]);
      maps[n] = { map, normalMap, orm };
    }),
    tex('water_normal').then((t) => (shared.water = t)),
    tex('util').then((t) => (shared.util = t)),
  ]);
  shared.icons = await tl.loadAsync(base + 'icons.webp'); shared.icons.colorSpace = THREE.SRGBColorSpace;
  buildMaterials();
  const loader = new GLTFLoader();
  await Promise.all(GROUPS.map(async (g) => {
    const gltf = await loader.parseAsync(await bytes(`${base}${g}.${import.meta.env.PROD ? 'bin' : 'glb'}`), '');
    for (const o of [...gltf.scene.children]) {
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh) return;
        const name = (m.material as THREE.Material).name;
        const mat = mats[name];
        if (!mat) console.warn('matériau inconnu', name);
        m.material = mat ?? mats.rust;
        if (name === 'fish') fishUV(m.geometry);
        m.castShadow = name !== 'glass' && name !== 'gun_glass' && !name.startsWith('em_');
        m.receiveShadow = true; m.layers.set(BATCH);
      });
      o.position.set(0, 0, 0);
      models.set(o.name, o);
    }
    tick(0);
  }));
  const deep = models.get('fish')!.clone(true); deep.name = 'rarefish'; deep.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = fishSkin('abyssal'); }); models.set('rarefish', deep);
}

/** Pastille sombre portant une image de la planche d'icônes, pour l'afficher dans le monde. */
const badges = new Map<string, THREE.Texture>();
export function iconTexture(id: string) {
  let t = badges.get(id); if (t) return t;
  const c = document.createElement('canvas'), x = c.getContext('2d')!, img = shared.icons.image as HTMLImageElement, [u, v, w, h] = iconCell(id); c.width = c.height = 160;
  x.fillStyle = 'rgba(8,15,19,.86)'; x.strokeStyle = '#f0a13a'; x.lineWidth = 5; x.beginPath(); x.arc(80, 80, 74, 0, 7); x.fill(); x.stroke();
  x.drawImage(img, u * w * img.width, v * h * img.height, w * img.width, h * img.height, 26, 26, 108, 108);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; badges.set(id, t); return t;
}

export const modelNames = () => [...models.keys()];

/** Clone léger (géométries et matériaux partagés). */
export function model(name: string): THREE.Object3D {
  const m = models.get(name);
  if (!m) throw new Error('modèle absent : ' + name);
  const c = m.clone(true);
  c.name = name;
  return c;
}
/** Regroupe plusieurs modèles dans un même pivot. */
export function assembly(...names: string[]) {
  const g = new THREE.Group();
  for (const n of names) g.add(model(n));
  return g;
}

/** Une InstancedMesh par primitive du modèle. */
export function instanced(name: string, matrices: THREE.Matrix4[], opts: { cast?: boolean; override?: Record<string, THREE.Material> } = {}) {
  const g = new THREE.Group();
  if (!matrices.length) return g;
  models.get(name)!.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    let mat = m.material as THREE.Material;
    for (const k in opts.override) if (mats[k] === mat) mat = opts.override[k];
    const im = new THREE.InstancedMesh(m.geometry, mat, matrices.length);
    matrices.forEach((x, i) => im.setMatrixAt(i, x));
    im.castShadow = m.castShadow && opts.cast !== false;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    g.add(im);
  });
  return g;
}

/** Remplace un matériau partagé par une copie propre à cet objet. */
export function ownMaterial(o: THREE.Object3D, name: string) {
  const src = mats[name] as THREE.MeshStandardMaterial;
  const own = src.clone();
  o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && m.material === src) m.material = own; });
  return own;
}
