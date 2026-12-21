import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { model } from '../src/core/Assets';
import { COLS, ICONS, ROWS } from '../src/ui/icons';

/** Exécuté dans la page par tools/icons.mjs. */
export function sheet(S = 192) {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setSize(S * 2, S * 2, false); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15; r.setClearColor(0, 0);
  const scene = new THREE.Scene(); scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 1.25;
  const key = new THREE.DirectionalLight(0xfff0dc, 3.2), rim = new THREE.DirectionalLight(0x7fd0ff, 2.6); key.position.set(2, 3, 3); rim.position.set(-3, 1.5, -2.5); scene.add(key, rim);
  const cam = new THREE.PerspectiveCamera(24, 1, 0.01, 400), out = document.createElement('canvas'); out.width = COLS * S; out.height = ROWS * S;
  const c = out.getContext('2d')!; c.imageSmoothingQuality = 'high';
  ICONS.forEach((d, i) => {
    const g = new THREE.Group();
    for (const [n, x = 0, y = 0, z = 0] of d.parts) { const m = model(n); m.position.set(x, y, z); g.add(m); }
    g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = false; const k = (m.material as THREE.MeshStandardMaterial).clone(); k.onBeforeCompile = () => {}; if (k.emissiveIntensity > 0.95) k.emissiveIntensity = 0.95; if (d.tint) { k.color.multiply(new THREE.Color(d.tint)); k.emissive.set(d.tint); k.emissiveIntensity = 0.25; } m.material = k; });
    scene.add(g); g.updateMatrixWorld(true);
    // cadrage : on projette tous les sommets pour remplir la case
    const yaw = d.yaw ?? 0.65, pitch = d.pitch ?? 0.5, dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiply(new THREE.Vector3(1, 1, -1));
    const bb = new THREE.Box3().setFromObject(g, true), mid = bb.getCenter(new THREE.Vector3()); let dist = bb.getSize(new THREE.Vector3()).length() * 2.6;
    const v = new THREE.Vector3();
    for (let k = 0; k < 4; k++) {
      cam.position.copy(mid).addScaledVector(dir, dist); cam.lookAt(mid); cam.rotateZ(d.roll ?? 0); cam.near = dist * 0.05; cam.far = dist * 4; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const a = m.geometry.attributes.position; for (let j = 0; j < a.count; j += 3) { v.fromBufferAttribute(a, j).applyMatrix4(m.matrixWorld).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } });
      const h = dist * Math.tan((12 * Math.PI) / 180), rx = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), uy = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
      mid.addScaledVector(rx, ((x0 + x1) / 2) * h).addScaledVector(uy, ((y0 + y1) / 2) * h); dist *= Math.max(x1 - x0, y1 - y0) / 2 / 0.9;
    }
    cam.position.copy(mid).addScaledVector(dir, dist); cam.lookAt(mid); cam.rotateZ(d.roll ?? 0); cam.near = dist * 0.05; cam.far = dist * 4; cam.updateProjectionMatrix();
    r.render(scene, cam); c.drawImage(r.domElement, (i % COLS) * S, Math.floor(i / COLS) * S, S, S);
    scene.remove(g);
  });
  return out.toDataURL('image/webp', 0.86);
}
