import * as THREE from 'three';
import { env, ENV_GLSL } from '../render/glsl';
import { clamp, damp, lerp, smooth } from '../core/util';

const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
/** Clés par élévation du soleil (sin). */
const KEYS = [
  { e: -0.3, z: C(0.0035, 0.007, 0.02), h: C(0.011, 0.02, 0.04), s: C(0, 0, 0) },
  { e: -0.08, z: C(0.016, 0.032, 0.09), h: C(0.13, 0.10, 0.13), s: C(0.1, 0.03, 0.01) },
  { e: 0.04, z: C(0.05, 0.10, 0.25), h: C(0.72, 0.38, 0.2), s: C(1.5, 0.62, 0.22) },
  { e: 0.2, z: C(0.07, 0.19, 0.48), h: C(0.66, 0.6, 0.52), s: C(2.2, 1.55, 0.95) },
  { e: 0.55, z: C(0.06, 0.2, 0.55), h: C(0.45, 0.62, 0.78), s: C(2.5, 2.2, 1.8) },
  { e: 1.0, z: C(0.05, 0.19, 0.55), h: C(0.42, 0.62, 0.82), s: C(2.6, 2.4, 2.1) },
];

export class Sky {
  scene = new THREE.Scene();
  dome: THREE.Mesh;
  /** Heure 0..24 */
  hour = 9.2;
  dayLength = 900;
  storm = 0;
  private stormTarget = 0;
  private weatherT = 150;
  sun = new THREE.DirectionalLight(0xffffff, 3);
  hemi = new THREE.HemisphereLight(0xbfd8ff, 0x35506a, 1);
  elevation = 0;
  day = 0;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private envT = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    // deux versions : le ciel affiché s'arrête à l'horizon, celui des reflets reste complet
    const make = (defines: Record<string, number>) => new THREE.ShaderMaterial({
      defines, uniforms: env, side: THREE.BackSide, depthWrite: false, depthTest: true,
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }`,
      fragmentShader: `${ENV_GLSL}
        varying vec3 vD;
        float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        void main(){
          vec3 d = normalize(vD); 
          #ifdef HORIZON
          if (d.y < -.04) discard; // caché par la mer
          #endif
          vec3 c = skyBase(d);
          vec4 cl = clouds(d);
          float s = dot(d, uSunDir);
          vec3 extra = uSunCol * smoothstep(.99955, .9998, s) * 22.;
          if (uNight > .01 && d.y > 0.) {
            vec3 g = d * 190.; vec3 id = floor(g); float r = h31(id);
            float st = smoothstep(.45, .0, length(fract(g) - .5)) * step(.9925, r);
            extra += vec3(.8, .9, 1.) * st * uNight * (.6 + .6 * sin(uTime * 2.5 + r * 900.)) * 1.4;
            float m = dot(d, uMoonDir);
            float disc = smoothstep(.99915, .9993, m);
            extra += vec3(.85, .92, 1.) * disc * (.7 + .5 * texture2D(uUtil, d.xz * 9.).b) * 1.6 * uNight;
          }
          c += extra * (1. - cl.a) * step(0., d.y + .02);
          c = mix(c, cl.rgb, cl.a * .92);
          gl_FragColor = vec4(c, 1.);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 24), make({ HORIZON: 1 }));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 10; // après les objets : seuls les pixels de ciel visibles sont calculés
    const all = this.dome.clone(); all.material = make({}); this.scene.add(all);
    const s = this.sun.shadow;
    this.sun.castShadow = true;
    s.mapSize.set(2048, 2048);
    s.camera.near = 1; s.camera.far = 160;
    s.camera.left = s.camera.bottom = -32; s.camera.right = s.camera.top = 32;
    s.bias = -0.0004; s.normalBias = 0.04; s.radius = 3;
  }

  get night() { return env.uNight.value; }

  update(dt: number, cam: THREE.Vector3, underDepth: number) {
    this.hour = (this.hour + (dt * 24) / this.dayLength) % 24;
    if ((this.weatherT -= dt) < 0) { this.stormTarget = this.stormTarget > 0.3 ? 0 : Math.random() < 0.55 ? 1 : 0.15; this.weatherT = 110 + Math.random() * 160; }
    this.storm = lerp(this.storm, this.stormTarget, damp(0.05, dt));
    this.apply(cam, underDepth);
  }
  setStorm(v: number) { this.storm = this.stormTarget = v; this.weatherT = 200; }

  private apply(cam: THREE.Vector3, depth: number) {
    const a = ((this.hour - 6) / 24) * Math.PI * 2;
    const d = env.uSunDir.value.set(Math.cos(a), Math.sin(a) * 0.92, 0.36).normalize();
    env.uMoonDir.value.set(-Math.cos(a) * 0.9, Math.max(0.25, -Math.sin(a)) * 0.8, -0.42).normalize();
    const e = (this.elevation = d.y);
    let i = 0;
    while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
    const A = KEYS[i], B = KEYS[i + 1], t = clamp((e - A.e) / (B.e - A.e), 0, 1), st = this.storm;
    env.uZenith.value.lerpColors(A.z, B.z, t);
    env.uHorizon.value.lerpColors(A.h, B.h, t);
    env.uSunCol.value.lerpColors(A.s, B.s, t).multiplyScalar(1 - st * 0.8);
    const lum = env.uHorizon.value.r * 0.3 + env.uHorizon.value.g * 0.5 + env.uHorizon.value.b * 0.2;
    env.uHorizon.value.lerp(C(lum * 0.62, lum * 0.68, lum * 0.74), st * 0.85);
    env.uZenith.value.lerp(C(lum * 0.36, lum * 0.41, lum * 0.47), st * 0.85);
    env.uNight.value = smooth(0.02, -0.18, e);
    env.uCloud.value = lerp(0.38, 1, st);
    env.uFog.value = lerp(0.0011, 0.005, st);
    env.uAmp.value = lerp(1, 1.7, st);
    this.day = smooth(-0.12, 0.25, e);
    // lumière directionnelle : soleil puis lune ; atténuée par la profondeur
    const att = Math.exp(-depth * 0.035), isDay = e > -0.05;
    const dir = isDay ? d : env.uMoonDir.value;
    const c = env.uSunCol.value;
    if (isDay) {
      const m = Math.max(c.r, c.g, c.b, 1e-3);
      this.sun.color.setRGB(c.r / m, c.g / m, c.b / m);
      this.sun.intensity = m * 1.55 * smooth(-0.05, 0.08, e) * att;
    } else { this.sun.color.setRGB(0.55, 0.7, 1); this.sun.intensity = 0.42 * smooth(-0.05, -0.2, e) * (1 - st * 0.7) * att; }
    if (depth > 0) this.sun.color.lerp(C(0.45, 0.85, 1), clamp(depth / 18, 0, 0.8));
    const S = 4;
    this.sun.target.position.set(Math.round(cam.x / S) * S, Math.round(cam.y / S) * S, Math.round(cam.z / S) * S);
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir.y > 0.08 ? dir : new THREE.Vector3(dir.x, 0.08, dir.z).normalize(), 80);
    this.hemi.color.copy(env.uZenith.value).lerp(env.uHorizon.value, 0.5);
    this.hemi.groundColor.copy(env.uHorizon.value).multiplyScalar(0.3);
    this.hemi.intensity = 0.55 * Math.exp(-depth * 0.02) + 0.05;
    // eau
    const l = lum * (1 - st * 0.25);
    env.uScatter.value.setRGB(0.012 + 0.018 * l, 0.012 + 0.19 * l, 0.022 + 0.24 * l);
    if (depth > 0) env.uScatter.value.multiplyScalar(Math.exp(-depth * 0.028));
  }

  /** Régénère l'éclairage d'environnement PBR depuis le ciel (toutes les quelques secondes). */
  updateEnvironment(scene: THREE.Scene, dt: number, force = false) {
    if ((this.envT -= dt) > 0 && !force) return;
    this.envT = 12;
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.scene, 0, 0.1, 1000);
    scene.environment = this.envRT.texture;
    old?.dispose();
  }
}
