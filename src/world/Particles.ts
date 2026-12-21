import * as THREE from 'three';
import { env } from '../render/glsl';

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; grow: number; g: number; drag: number; r: number; gr: number; b: number; a: number; kind: number; }
const MAX = 1400;

/** kind : 0 lueur additive, 1 fumée / embruns, 2 bulle */
export class Particles {
  private ps: P[] = [];
  private pos = new Float32Array(MAX * 3); private col = new Float32Array(MAX * 4); private dat = new Float32Array(MAX * 2);
  points: THREE.Points;
  dust: THREE.Points;
  rain: THREE.LineSegments;
  dustU = { uTime: env.uTime, uCam: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color(0.7, 0.9, 1) }, uA: { value: 0 }, uPx: { value: 700 } };
  rainU = { uTime: env.uTime, uCam: this.dustU.uCam, uA: { value: 0 } };

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4));
    g.setAttribute('aDat', new THREE.BufferAttribute(this.dat, 2));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uPx: this.dustU.uPx }, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aCol; attribute vec2 aDat; uniform float uPx; varying vec4 vC; varying float vK;
        void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vC = aCol; vC.a *= smoothstep(.3, 1.1, -p.z); vK = aDat.y; gl_Position = projectionMatrix * p; gl_PointSize = min(aDat.x * uPx / max(-p.z, .1), 400.); }`,
      fragmentShader: `varying vec4 vC; varying float vK;
        void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = length(q); if (r > 1.) discard;
          if (vK < .5) { float a = pow(1. - r, 1.8) * vC.a; gl_FragColor = vec4(vC.rgb * a * 5., a * .1); }
          else if (vK < 1.5) { float a = pow(1. - r, 1.3) * vC.a; gl_FragColor = vec4(vC.rgb * a, a); }
          else { float e = smoothstep(.55, .95, r) * smoothstep(1., .95, r) + smoothstep(.3, .0, length(q - vec2(-.35, -.4))) * .9; float a = e * vC.a; gl_FragColor = vec4(vC.rgb * a, a * .5); } }`,
    }));
    this.points.frustumCulled = false;
    // particules en suspension (plancton / poussière), repliées autour de la caméra
    const n = 1500, dp = new Float32Array(n * 3).map(() => Math.random()), dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.ShaderMaterial({
      uniforms: this.dustU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime, uPx; uniform vec3 uCam; varying float vA;
        void main(){ vec3 S = vec3(18., 12., 18.); vec3 w = position * S + vec3(sin(uTime * .13 + position.y * 40.), -uTime * .09 + sin(uTime * .2 + position.x * 30.) * .3, cos(uTime * .11 + position.x * 50.));
          w = uCam + mod(w - uCam, S) - S * .5; vec4 p = viewMatrix * vec4(w, 1.); float d = -p.z;
          vA = smoothstep(9., 3., d) * smoothstep(.2, 1.2, d) * (.3 + .7 * fract(position.x * 77.)); gl_Position = projectionMatrix * p; gl_PointSize = clamp(.022 * uPx / max(d, .2), 1., 9.); }`,
      fragmentShader: `uniform vec3 uCol; uniform float uA; varying float vA; void main(){ float r = length(gl_PointCoord * 2. - 1.); gl_FragColor = vec4(uCol, smoothstep(1., .1, r) * vA * uA); }`,
    }));
    this.dust.frustumCulled = false;
    const rn = 2600, rp = new Float32Array(rn * 6), re = new Float32Array(rn * 2);
    for (let i = 0; i < rn; i++) { const a = [Math.random(), Math.random(), Math.random()]; rp.set([...a, ...a], i * 6); re[i * 2 + 1] = 1; }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('aE', new THREE.BufferAttribute(re, 1));
    this.rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({
      uniforms: this.rainU, transparent: true, depthWrite: false,
      vertexShader: `attribute float aE; uniform float uTime; uniform vec3 uCam; varying float vA;
        void main(){ vec3 S = vec3(30., 22., 30.); vec3 v = vec3(3.5, -24., 1.5); vec3 w = position * S + v * uTime * (.85 + .3 * position.x);
          w = uCam + mod(w - uCam, S) - S * .5 + v * aE * .022; vA = (1. - aE * .8) * step(0., w.y); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: `uniform float uA; varying float vA; void main(){ gl_FragColor = vec4(vec3(.62, .7, .78), vA * uA * .34); }`,
    }));
    this.rain.frustumCulled = false;
  }

  emit(kind: number, p: THREE.Vector3, v: THREE.Vector3, o: { life: number; size: number; grow?: number; g?: number; drag?: number; color: [number, number, number]; a?: number }) {
    if (this.ps.length >= MAX) this.ps.shift();
    this.ps.push({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, life: o.life, max: o.life, size: o.size, grow: o.grow ?? 0, g: o.g ?? 0, drag: o.drag ?? 0, r: o.color[0], gr: o.color[1], b: o.color[2], a: o.a ?? 1, kind });
  }
  private v = new THREE.Vector3();
  private rnd(s: number) { return this.v.set((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s); }
  sparks(p: THREE.Vector3, n: THREE.Vector3, count = 14, color: [number, number, number] = [1, 0.6, 0.22], wet = false) {
    for (let i = 0; i < count; i++) this.emit(0, p, this.rnd(7).addScaledVector(n, 3.5), { life: 0.2 + Math.random() * 0.45, size: 0.06, g: wet ? -1 : -12, drag: wet ? 6 : 1, color });
    this.emit(0, p, this.v.set(0, 0, 0), { life: 0.09, size: 0.9, color, a: 0.8 });
  }
  smoke(p: THREE.Vector3, count = 6, size = 0.5, color: [number, number, number] = [0.3, 0.3, 0.32]) {
    for (let i = 0; i < count; i++) this.emit(1, p, this.rnd(1.4).add(new THREE.Vector3(0, 0.5, 0)), { life: 0.8 + Math.random() * 0.9, size, grow: size * 1.4, drag: 1.5, color, a: 0.35 });
  }
  bubbles(p: THREE.Vector3, count = 6, spread = 0.4) {
    for (let i = 0; i < count; i++) this.emit(2, this.rnd(spread).add(p).clone(), this.rnd(0.5), { life: 1.2 + Math.random() * 1.6, size: 0.03 + Math.random() * 0.07, g: 3.2, drag: 2.2, color: [0.7, 0.9, 1], a: 0.8 });
  }
  splash(p: THREE.Vector3, count = 30, power = 4) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28, s = Math.random() * power * 0.6;
      this.emit(1, p, this.v.set(Math.cos(a) * s, power * (0.4 + Math.random() * 0.7), Math.sin(a) * s), { life: 0.5 + Math.random() * 0.6, size: 0.12 + Math.random() * 0.2, grow: 0.4, g: -11, drag: 0.6, color: [0.8, 0.88, 0.92], a: 0.4 });
    }
  }
  blood(p: THREE.Vector3, wet: boolean) {
    for (let i = 0; i < 8; i++) this.emit(1, p, this.rnd(2.4), { life: 0.7 + Math.random() * 0.8, size: 0.16, grow: wet ? 0.6 : 0.1, g: wet ? 0 : -9, drag: wet ? 3 : 0.5, color: [0.06, 0.34, 0.3], a: 0.6 });
  }
  explosion(p: THREE.Vector3, wet: boolean, s = 1) {
    this.sparks(p, new THREE.Vector3(0, 1, 0), 40, [1, 0.55, 0.2], wet);
    this.emit(0, p, new THREE.Vector3(), { life: 0.25, size: 4 * s, color: [1, 0.6, 0.3] });
    if (wet) this.bubbles(p, 30, 1.4 * s); else this.smoke(p, 12, 0.9 * s);
  }

  update(dt: number, cam: THREE.Vector3) {
    this.dustU.uCam.value.copy(cam);
    const a = this.ps;
    let n = 0;
    for (let i = 0; i < a.length; i++) {
      const p = a[i];
      if ((p.life -= dt) <= 0) continue;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
      a[n] = p;
      const t = p.life / p.max;
      this.pos.set([p.x, p.y, p.z], n * 3); this.col.set([p.r, p.gr, p.b, p.a * Math.min(1, t * 2)], n * 4); this.dat.set([p.size, p.kind], n * 2);
      n++;
    }
    a.length = n;
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    for (const k of ['position', 'aCol', 'aDat']) g.attributes[k].needsUpdate = true;
    this.dust.visible = this.dustU.uA.value > 0.01;
    this.rain.visible = this.rainU.uA.value > 0.01;
  }
}
