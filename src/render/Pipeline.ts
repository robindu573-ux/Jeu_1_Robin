import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { env, ENV_GLSL } from './glsl';
import type { Ocean } from '../world/Ocean';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/**
 * Chaîne HDR : A (scène opaque, MSAA + profondeur) → B (milieu participant : brume, eau, caustiques, rayons)
 * → surface de l'eau + transparents → arme FPS → bloom → image finale (distorsion, dégâts, ACES).
 */
export class Pipeline {
  private A: THREE.WebGLRenderTarget;
  private B: THREE.WebGLRenderTarget;
  private bloom: UnrealBloomPass;
  private quad = new FullScreenQuad();
  private medium: THREE.ShaderMaterial;
  private final: THREE.ShaderMaterial;
  scale = 1;
  /** 0 air libre, 1 sous l'océan, 2 donjon */
  mode = 0;
  private bloomK = 1;
  constructor(private r: THREE.WebGLRenderer) {
    const opt = { type: THREE.HalfFloatType, samples: 4 };
    this.A = new THREE.WebGLRenderTarget(4, 4, opt);
    this.A.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
    this.B = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.55, 1.1);
    this.medium = new THREE.ShaderMaterial({
      uniforms: { ...env, tColor: { value: this.A.texture }, tDepth: { value: this.A.depthTexture }, uInvVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uMode: { value: 0 }, uRays: { value: 14 }, uFwd: { value: new THREE.Vector3() }, uTorch: { value: 0 } },
      depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, vertexShader: VERT,
      fragmentShader: `${ENV_GLSL}
        uniform sampler2D tColor, tDepth; uniform mat4 uInvVP; uniform vec3 uCam; uniform float uMode, uRays, uTorch; uniform vec3 uFwd; varying vec2 vUv;
        float caustic(vec3 p){
          vec2 q = (p.xz + uSunDir.xz / max(uSunDir.y, .25) * -p.y) * .075;
          float a = texture2D(uUtil, q + uTime * vec2(.011, .007)).g, b = texture2D(uUtil, q * .83 - uTime * vec2(.009, .012) + .37).g;
          return min(a, b) * 2.6;
        }
        float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
        void main(){
          vec3 c = texture2D(tColor, vUv).rgb; float z = texture2D(tDepth, vUv).r;
          vec4 h = uInvVP * vec4(vec3(vUv, z) * 2. - 1., 1.); vec3 p = h.xyz / h.w;
          vec3 d = p - uCam; float dist = length(d); d /= dist;
          float sunk = smoothstep(.0, .25, uSunDir.y);
          if (uMode < .5) {
            if (z < 1.) {
              if (p.y < 0.) c *= 1. + (caustic(p) - .35) * 1.5 * sunk * exp(p.y * .08) * smoothstep(-.4, -2., p.y);
              else c = aerial(c, d, dist);
            }
          } else {
            if (z >= 1.) { dist = 500.; c = vec3(0.); }
            if (uMode < 1.5 && z < 1.) c *= 1. + (caustic(p) - .3) * 1.7 * sunk * exp(p.y * .045) * step(p.y, 0.);
            vec3 tr = exp(-uAbsorb * dist);
            vec3 sc = uMode < 1.5 ? scatterIn(d, uCam.y) : uScatter;
            c = c * tr + sc * (1. - tr);
            if (uMode < 1.5 && uRays > .5) {
              float mx = min(dist, 34.), st = mx / uRays, t = st * ign(gl_FragCoord.xy + fract(uTime) * 60.), acc = 0.;
              for (int i = 0; i < 14; i++) { if (float(i) >= uRays) break;
                vec3 q = uCam + d * t;
                if (q.y < 0.) acc += pow(caustic(vec3(q.x, q.y, q.z) * vec3(.55, 1., .55)), 2.) * exp(q.y * .05 - t * .055) * st;
                t += st;
              }
              float ph = .25 + 1.4 * pow(max(dot(d, uSunDir), 0.), 5.);
              c += uSunCol * vec3(.25, .75, .85) * acc * ph * .014 * sunk;
            }
          }
          if (uTorch > .01) { // halo volumétrique de la lampe torche
            float cone = smoothstep(.86, .985, dot(d, uFwd));
            c += vec3(1., .92, .78) * cone * (1. - exp(-min(dist, 14.) * (uMode < .5 ? .004 : .05))) * .075 * uTorch;
          }
          gl_FragColor = vec4(max(c, 0.), 1.); gl_FragDepth = z;
        }`,
    });
    this.final = new THREE.ShaderMaterial({
      uniforms: { t: { value: this.B.texture }, uTime: env.uTime, uUnder: { value: 0 }, uHurt: { value: 0 }, uLow: { value: 0 }, uWet: { value: 0 }, uExp: { value: 1 }, uFade: { value: 0 }, uSat: { value: 1 }, uUtil: env.uUtil, uAspect: { value: 1.6 }, uAA: { value: 0 }, uPx: { value: new THREE.Vector2() } },
      depthTest: false, depthWrite: false, vertexShader: VERT,
      fragmentShader: `
        uniform sampler2D t, uUtil; uniform vec2 uPx; uniform float uAA, uTime, uUnder, uHurt, uLow, uWet, uExp, uFade, uSat, uAspect; varying vec2 vUv;
        vec3 aces(vec3 v){
          const mat3 I = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
          const mat3 O = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
          v = I * v; v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081);
          return clamp(O * v, 0., 1.);
        }
        vec3 tm(vec2 p){ vec3 v = texture2D(t, p).rgb; return v / (1. + dot(v, vec3(.299, .587, .114))); }
        /** Lissage des bords (FXAA réduit) quand l'anticrénelage matériel est coupé. */
        vec3 fxaa(vec2 p){
          const vec3 L = vec3(.299, .587, .114); vec3 m = tm(p);
          float a = dot(tm(p + vec2(-.5, -.5) * uPx), L), b = dot(tm(p + vec2(.5, -.5) * uPx), L), c = dot(tm(p + vec2(-.5, .5) * uPx), L), d = dot(tm(p + vec2(.5, .5) * uPx), L), l = dot(m, L);
          float lo = min(l, min(min(a, b), min(c, d))), hi = max(l, max(max(a, b), max(c, d)));
          if (hi - lo > max(.012, hi * .1)) {
            vec2 g = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); g = clamp(g / (min(abs(g.x), abs(g.y)) + max((a + b + c + d) * .03, .004)), -6., 6.) * uPx;
            vec3 n = .5 * (tm(p - g / 6.) + tm(p + g / 6.)), w = n * .5 + .25 * (tm(p - g * .5) + tm(p + g * .5)); float k = dot(w, L); m = k < lo || k > hi ? n : w;
          }
          return m / max(1. - dot(m, L), .001);
        }
        void main(){
          vec2 uv = vUv, q = uv - .5; float r2 = dot(q, q);
          uv += vec2(sin(uv.y * 14. + uTime * 1.7) + sin(uv.y * 31. - uTime * 1.1) * .4, cos(uv.x * 11. + uTime * 1.3)) * .0021 * uUnder;
          if (uWet > .01) {
            vec2 w = vec2(uv.x * uAspect, uv.y + uTime * .03) * 1.4;
            float a = textureLod(uUtil, w, 5.).b, b = textureLod(uUtil, w + vec2(.05, 0.), 5.).b, c = textureLod(uUtil, w + vec2(0., .05), 5.).b;
            uv += vec2(b - a, c - a) * .09 * uWet;
          }
          float ca = (.0012 + uHurt * .006 + uUnder * .0012) * r2 * 4.;
          vec3 c = uAA > .5 ? fxaa(uv) : vec3(texture2D(t, uv + q * ca).r, texture2D(t, uv).g, texture2D(t, uv - q * ca).b);
          c *= uExp;
          c = mix(c, c * vec3(.72, 1.02, 1.12), uUnder * .6);
          c = aces(c * 1.35);
          float l = dot(c, vec3(.299, .587, .114));
          c = mix(vec3(l), c, uSat);
          c *= 1. - r2 * (.62 + uUnder * .4);
          float e = smoothstep(.12, .62, r2 * 1.35);
          c = mix(c, vec3(.42, .015, .01) * (.4 + l), e * uHurt);
          c *= 1. - uLow * smoothstep(.02, .42, r2) * .95;
          c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
          float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 91., vec2(12.9898, 78.233))) * 43758.5453) - .5;
          c += g * .022;
          gl_FragColor = vec4(c * (1. - uFade), 1.);
        }`,
    });
  }
  set torch(v: number) { this.medium.uniforms.uTorch.value = v; }
  get fx() { return this.final.uniforms; }
  /** Anticrénelage, pas de rayons sous-marins, finesse du halo lumineux. */
  configure(samples: number, rays: number, bloom: number) {
    this.medium.uniforms.uRays.value = rays; this.bloomK = bloom; this.fx.uAA.value = samples ? 0 : 1;
    if (this.A.samples !== samples) { this.A.samples = samples; this.A.dispose(); }
  }
  setSize(w: number, h: number) {
    w = Math.max(2, Math.round(w * this.scale)); h = Math.max(2, Math.round(h * this.scale));
    this.A.setSize(w, h); this.B.setSize(w, h); this.bloom.setSize(Math.max(2, Math.round(w * this.bloomK)), Math.max(2, Math.round(h * this.bloomK)));
    this.fx.uAspect.value = w / h; this.fx.uPx.value.set(1 / w, 1 / h);
  }
  /** Compile les matériaux sans bloquer la page : le pilote travaille en parallèle quand il le peut. */
  compile(scene: THREE.Scene, cam: THREE.Camera) { this.r.setRenderTarget(this.A); const p = this.r.compileAsync(scene, cam); this.r.setRenderTarget(null); return p; }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, ocean: Ocean | null, overlay: THREE.Scene, vm: THREE.Scene, vmCam: THREE.Camera, dt: number) {
    const r = this.r;
    r.autoClear = false;
    r.setRenderTarget(this.A); r.clear();
    r.render(scene, cam);
    const inv = this.medium.uniforms.uInvVP.value as THREE.Matrix4;
    inv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
    this.medium.uniforms.uCam.value.copy(cam.position);
    this.medium.uniforms.uMode.value = this.mode;
    cam.getWorldDirection(this.medium.uniforms.uFwd.value);
    r.setRenderTarget(this.B); r.clear();
    this.quad.material = this.medium; this.quad.render(r);
    if (ocean) {
      const u = ocean.uniforms;
      u.tScene.value = this.A.texture; u.tDepth.value = this.A.depthTexture; u.uInvVP.value.copy(inv);
      u.uRes.value.set(this.B.width, this.B.height); u.uUnder.value = this.mode === 1 ? 1 : 0;
      ocean.mesh.visible = true;
    }
    r.render(overlay, cam);
    r.clearDepth();
    r.render(vm, vmCam);
    this.bloom.render(r, this.B, this.B, dt, false);
    r.setRenderTarget(null);
    this.quad.material = this.final; this.quad.render(r);
  }
}
