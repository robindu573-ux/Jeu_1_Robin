import * as THREE from 'three';

/** Zone du modèle couverte par la peau (vue de profil) : museau à gauche, dos en haut. */
const Z0 = -0.32, Z1 = 0.48, Y = 0.2, W = 1024, H = 512;
const px = (z: number) => ((z - Z0) / (Z1 - Z0)) * W, py = (y: number) => ((Y - y) / (2 * Y)) * H, K = W / (Z1 - Z0);

interface Skin { back: string; side: string; belly: string; fin: string; eye: string; metal: number; glow?: number; mark(c: CanvasRenderingContext2D, rnd: () => number): void; }
const half = (z: number) => 0.118 * Math.max(0.02, Math.sin(Math.PI * Math.min(1, ((z + 0.3) / 0.6) * 0.9 + 0.045))) ** 0.72;
const stroke = (c: CanvasRenderingContext2D, color: string, w: number, pts: [number, number][]) => { c.strokeStyle = color; c.lineWidth = w * K; c.lineCap = c.lineJoin = 'round'; c.beginPath(); pts.forEach(([z, y], i) => (i ? c.lineTo(px(z), py(y)) : c.moveTo(px(z), py(y)))); c.stroke(); };

export const SKINS: Record<string, Skin> = {
  // maquereau : dos bleu-vert vermiculé, ventre argent
  mackerel: { back: '#123f4c', side: '#8fb3b8', belly: '#f0f1ea', fin: '#4f6d70', eye: '#d9c777', metal: 0.42, mark(c, r) {
    for (let i = 0; i < 19; i++) { const z = -0.16 + i * 0.023, h = half(z); stroke(c, 'rgba(6,28,38,.88)', 0.0075, [0, 1, 2, 3, 4].map((k) => [z + Math.sin(k * 1.9 + i) * 0.006 + r() * 0.003, h * (1.05 - k * 0.23)])); }
  } },
  // vivaneau : corail, liseré bleu, taches claires
  snapper: { back: '#a83a26', side: '#e2734a', belly: '#f7d3b4', fin: '#d2502f', eye: '#f3d36a', metal: 0.12, mark(c, r) {
    for (let i = 0; i < 46; i++) { const z = -0.12 + r() * 0.34, y = (r() * 1.5 - 0.6) * half(z); c.fillStyle = 'rgba(170,222,240,.75)'; c.beginPath(); c.arc(px(z), py(y), (0.0022 + r() * 0.0022) * K, 0, 7); c.fill(); }
  } },
  // sergent : jaune et argent, cinq bandes noires
  sergeant: { back: '#d9b02c', side: '#dfe3cf', belly: '#f6f6ee', fin: '#4c4a3c', eye: '#e8e4c8', metal: 0.2, mark(c) {
    for (let i = 0; i < 5; i++) { const z = -0.13 + i * 0.085, w = 0.017 - i * 0.0015; c.fillStyle = 'rgba(18,22,28,.93)'; c.beginPath(); c.moveTo(px(z - w), py(0.13)); c.quadraticCurveTo(px(z - w * 0.5), py(0), px(z - w * 0.3), py(-0.085)); c.lineTo(px(z + w * 0.3), py(-0.085)); c.quadraticCurveTo(px(z + w * 1.3), py(0), px(z + w), py(0.13)); c.fill(); }
  } },
  // poisson abyssal : presque noir, photophores
  abyssal: { back: '#071a20', side: '#12363c', belly: '#1f5a58', fin: '#0f3d40', eye: '#7dffe0', metal: 0.3, glow: 1.5, mark() { /* voir la carte lumineuse */ } },
};

const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
/** Peint une peau complète : couleur, relief des écailles et, pour les espèces des abysses, lumière. */
function paint(s: Skin) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const col = canvas(), c = col.getContext('2d')!, bmp = canvas(), b = bmp.getContext('2d')!;
  // nageoires : fond et rayons partant du corps
  c.fillStyle = s.fin; c.fillRect(0, 0, W, H); b.fillStyle = '#808080'; b.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) { const z = -0.2 + i * 0.0085; for (const u of [1, -1]) { stroke(c, i % 2 ? 'rgba(255,255,255,.26)' : 'rgba(0,0,0,.34)', 0.0022, [[z, u * half(z) * 0.8], [z + 0.075, u * 0.2]]); stroke(b, i % 2 ? '#b0b0b0' : '#505050', 0.0022, [[z, u * half(z) * 0.8], [z + 0.075, u * 0.2]]); } }
  c.fillStyle = s.fin; c.fillRect(px(0.262), 0, W, H); b.fillStyle = '#808080'; b.fillRect(px(0.262), 0, W, H);
  for (let i = -13; i <= 13; i++) { const e: [number, number][] = [[0.25, i * 0.0012], [0.34, i * 0.0062], [0.48, i * 0.0145]]; stroke(c, i % 2 ? 'rgba(255,255,255,.24)' : 'rgba(0,0,0,.36)', 0.0026, e); stroke(b, i % 2 ? '#b4b4b4' : '#4c4c4c', 0.0026, e); }
  // corps, dans sa silhouette
  const body = (g: CanvasRenderingContext2D) => { g.beginPath(); for (let i = 0; i <= 60; i++) { const z = -0.32 + i * 0.01; g.lineTo(px(z), py(half(Math.max(-0.3, z)) * 1.02 + 0.002)); } for (let i = 60; i >= 0; i--) { const z = -0.32 + i * 0.01; g.lineTo(px(z), py(-half(Math.max(-0.3, z)) * 1.14 - 0.002)); } g.closePath(); g.clip(); };
  c.save(); body(c); b.save(); body(b);
  const gr = c.createLinearGradient(0, py(0.115), 0, py(-0.125)); gr.addColorStop(0, s.back); gr.addColorStop(0.3, s.back); gr.addColorStop(0.52, s.side); gr.addColorStop(0.8, s.belly); gr.addColorStop(1, s.belly); c.fillStyle = gr; c.fillRect(0, 0, W, H);
  s.mark(c, rnd);
  // écailles en quinconce, derrière les ouïes
  const R = 0.0088;
  for (let j = -15; j <= 15; j++) for (let i = 0; i < 52; i++) {
    const z = 0.29 - i * R * 0.98 + (j & 1 ? R * 0.49 : 0), y = j * R * 0.92; if (z < -0.165) continue;
    const X = px(z), T = py(y), q = R * K * 0.62; c.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,10,16'},${0.03 + rnd() * 0.09})`; c.beginPath(); c.arc(X, T, q, 0, 7); c.fill();
    c.strokeStyle = 'rgba(4,16,22,.34)'; c.lineWidth = 1.5; c.beginPath(); c.arc(X, T, q, -1.25, 1.25); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1.1; c.beginPath(); c.arc(X - 1.7, T, q, -1.1, 1.1); c.stroke();
    const e = b.createRadialGradient(X - q * 0.4, T, 0, X, T, q); e.addColorStop(0, '#c8c8c8'); e.addColorStop(0.8, '#9a9a9a'); e.addColorStop(1, '#3a3a3a'); b.fillStyle = e; b.beginPath(); b.arc(X, T, q, 0, 7); b.fill();
  }
  // ligne latérale, tête, ouïes, bouche
  stroke(c, 'rgba(8,24,30,.45)', 0.0022, [[-0.15, 0.034], [-0.05, 0.03], [0.08, 0.014], [0.26, 0.002]]);
  const hd = c.createLinearGradient(px(-0.31), 0, px(-0.15), 0); hd.addColorStop(0, 'rgba(10,24,30,.5)'); hd.addColorStop(0.6, 'rgba(10,24,30,.14)'); hd.addColorStop(1, 'rgba(10,24,30,0)'); c.fillStyle = hd; c.fillRect(0, 0, px(-0.15), H);
  for (const [g, col2, w] of [[c, 'rgba(8,18,24,.72)', 0.0042], [b, '#101010', 0.005]] as const) { g.strokeStyle = col2; g.lineWidth = w * K; g.beginPath(); g.ellipse(px(-0.197), py(-0.008), 0.034 * K, 0.074 * K, 0, -1.25, 1.3); g.stroke(); stroke(g, col2, w * 0.8, [[-0.305, -0.016], [-0.277, -0.027], [-0.257, -0.031]]); }
  c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 0.002 * K; c.beginPath(); c.ellipse(px(-0.202), py(-0.008), 0.034 * K, 0.074 * K, 0, -1.2, 1.25); c.stroke();
  c.restore(); b.restore();
  const eye = (g: CanvasRenderingContext2D, r: number, f: string, dx = 0, dy = 0) => { g.fillStyle = f; g.beginPath(); g.arc(px(-0.243 + dx), py(0.02 + dy), r * K, 0, 7); g.fill(); };
  eye(c, 0.0205, 'rgba(8,16,20,.75)'); eye(c, 0.0178, s.eye); eye(c, 0.0104, '#030507'); eye(c, 0.0036, '#ffffff', -0.004, 0.005); eye(b, 0.0205, '#404040'); eye(b, 0.0178, '#f0f0f0');
  let lum: HTMLCanvasElement | null = null;
  if (s.glow) {
    lum = canvas(); const l = lum.getContext('2d')!; l.fillStyle = '#000'; l.fillRect(0, 0, W, H); l.shadowColor = '#25ffd0'; l.shadowBlur = 16; eye(l, 0.015, '#3affd8'); eye(l, 0.0104, '#000');
    for (const [y, n] of [[-0.55, 17], [0.2, 12]]) for (let i = 0; i < n; i++) { const z = -0.17 + (i / n) * 0.42; l.fillStyle = i % 3 ? '#1fd8c0' : '#8affea'; l.beginPath(); l.arc(px(z), py(half(z) * y), (i % 3 ? 0.0036 : 0.0055) * K, 0, 7); l.fill(); }
    for (let i = -3; i <= 3; i++) stroke(l, '#0c8a80', 0.002, [[0.3, i * 0.012], [0.46, i * 0.045]]);
  }
  const tex = (k: HTMLCanvasElement, srgb: boolean) => { const t = new THREE.CanvasTexture(k); t.anisotropy = 8; t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return new THREE.MeshStandardMaterial({ map: tex(col, true), bumpMap: tex(bmp, false), bumpScale: 1.1, roughness: 0.34, metalness: s.metal, ...(lum ? { emissive: 0xffffff, emissiveMap: tex(lum, true), emissiveIntensity: s.glow } : {}) });
}
const cache = new Map<string, THREE.MeshStandardMaterial>();
export const fishSkin = (name: string) => { let m = cache.get(name); if (!m) cache.set(name, (m = paint(SKINS[name]))); return m; };
/** Projette la peau de profil sur le modèle. */
export function fishUV(g: THREE.BufferGeometry) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getZ(i) - Z0) / (Z1 - Z0); uv[i * 2 + 1] = (Y - p.getY(i)) / (2 * Y); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.deleteAttribute('color');
}
