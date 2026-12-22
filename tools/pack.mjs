// Allège les modèles : node tools/pack.mjs [fichiers.glb]. À lancer après tools/blender/build_assets.py.
// Normales sur 16 bits, couleurs de sommet sur 8 bits, sommets identiques fusionnés. Positions et UV inchangées.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const DIR = new URL('../public/assets/', import.meta.url).pathname;
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const ARR = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
for (const f of process.argv.length > 2 ? process.argv.slice(2) : readdirSync(DIR).filter((x) => x.endsWith('.glb')).map((x) => DIR + x)) {
  const d = readFileSync(f), jl = d.readUInt32LE(12), J = JSON.parse(d.subarray(20, 20 + jl)), bin = d.subarray(28 + jl);
  if (J.extensionsUsed?.includes('KHR_mesh_quantization')) { console.log(f.split('/').pop(), 'déjà fait'); continue; }
  const read = (i) => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], n = N[a.type]; if (v.byteStride && v.byteStride !== n * SIZE[a.componentType]) throw new Error('entrelacé'); const o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0); return { a, n, d: new ARR[a.componentType](bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + a.count * n * SIZE[a.componentType])) }; };
  const acc = [], views = [], parts = []; let off = 0;
  const add = (data, componentType, type, count, target, extra = {}) => {
    const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - (b.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: off, byteLength: b.length, target, ...(extra.stride ? { byteStride: extra.stride } : {}) }); parts.push(b, Buffer.alloc(pad)); off += b.length + pad;
    acc.push({ bufferView: views.length - 1, componentType, count, type, ...(extra.normalized ? { normalized: true } : {}), ...(extra.min ? { min: extra.min, max: extra.max } : {}) }); return acc.length - 1;
  };
  let before = 0, after = 0;
  for (const m of J.meshes) for (const p of m.primitives) {
    const A = p.attributes, P = read(A.POSITION), Q = read(A.NORMAL), U = read(A.TEXCOORD_0), C = read(A.COLOR_0), I = read(p.indices), n = P.a.count, seen = new Map(), map = new Uint32Array(n), keep = [];
    if (Object.keys(A).length !== 4) throw new Error('attribut inattendu ' + Object.keys(A)); before += n;
    const q = (x) => Math.max(-32767, Math.min(32767, Math.round(x * 32767))), c8 = (x) => Math.round(x / 257);
    for (let i = 0; i < n; i++) {
      const k = [P.d[i * 3], P.d[i * 3 + 1], P.d[i * 3 + 2], q(Q.d[i * 3]) >> 3, q(Q.d[i * 3 + 1]) >> 3, q(Q.d[i * 3 + 2]) >> 3, U.d[i * 2], U.d[i * 2 + 1], c8(C.d[i * 4]), c8(C.d[i * 4 + 1]), c8(C.d[i * 4 + 2])].join();
      let j = seen.get(k); if (j === undefined) { seen.set(k, (j = keep.length)); keep.push(i); } map[i] = j;
    }
    const v = keep.length, pos = new Float32Array(v * 3), nor = new Int16Array(v * 4), uv = new Float32Array(v * 2), col = new Uint8Array(v * 4).fill(255), idx = new (v > 65535 ? Uint32Array : Uint16Array)(I.a.count); after += v;
    keep.forEach((i, j) => { for (let k = 0; k < 3; k++) { pos[j * 3 + k] = P.d[i * 3 + k]; nor[j * 4 + k] = q(Q.d[i * 3 + k]); col[j * 4 + k] = c8(C.d[i * 4 + k]); } uv[j * 2] = U.d[i * 2]; uv[j * 2 + 1] = U.d[i * 2 + 1]; col[j * 4 + 3] = c8(C.d[i * 4 + 3]); });
    I.d.forEach((x, i) => (idx[i] = map[x]));
    p.attributes = { POSITION: add(pos, 5126, 'VEC3', v, 34962, { min: P.a.min, max: P.a.max }), NORMAL: add(nor, 5122, 'VEC3', v, 34962, { normalized: true, stride: 8 }), TEXCOORD_0: add(uv, 5126, 'VEC2', v, 34962), COLOR_0: add(col, 5121, 'VEC4', v, 34962, { normalized: true }) };
    p.indices = add(idx, v > 65535 ? 5125 : 5123, 'SCALAR', idx.length, 34963);
  }
  J.accessors = acc; J.bufferViews = views; J.buffers = [{ byteLength: off }];
  for (const k of ['extensionsUsed', 'extensionsRequired']) J[k] = [...new Set([...(J[k] ?? []), 'KHR_mesh_quantization'])];
  let j = Buffer.from(JSON.stringify(J)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]);
  const h = Buffer.alloc(20); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + j.length + off, 8); h.writeUInt32LE(j.length, 12); h.write('JSON', 16);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(off, 0); bh.write('BIN\0', 4, 'latin1');
  writeFileSync(f, Buffer.concat([h, j, bh, ...parts]));
  console.log(f.split('/').pop(), `${(d.length / 1e6).toFixed(2)} → ${((28 + j.length + off) / 1e6).toFixed(2)} Mo, sommets ${before} → ${after}`);
}
