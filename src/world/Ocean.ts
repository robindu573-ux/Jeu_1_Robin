import * as THREE from 'three';
import { env, ENV_GLSL } from '../render/glsl';
import { waveHeight, WAVES_GLSL } from './waves';
import { HULL } from '../boat/hull';

const f = (v: number) => v.toFixed(3);

export class Ocean {
  time = 0;
  mesh = new THREE.Group();
  uniforms = {
    ...env,
    tScene: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uInvVP: { value: new THREE.Matrix4() },
    uRes: { value: new THREE.Vector2() },
    uCenter: { value: new THREE.Vector2() },
    uUnder: { value: 0 },
    /** x, z, lacet, vitesse du bateau */
    uBoat: { value: new THREE.Vector4(0, 0, 0, 0) },
    /** monde → bateau (tangage et roulis compris) et profil de coque (voir boat/hull.ts) */
    uBoatInv: { value: new THREE.Matrix4() },
    tHull: { value: null as THREE.Texture | null },
  };

  constructor() {
    const RINGS = 230, SEG = 220, pos: number[] = [0, 0, 0];
    let idx: number[] = [];
    for (let r = 0; r < RINGS; r++) {
      const R = 0.5 * Math.pow(1.0382, r) + r * 0.12;
      for (let s = 0; s < SEG; s++) { const a = ((s + (r % 2) * 0.5) / SEG) * Math.PI * 2; pos.push(Math.cos(a) * R, 0, Math.sin(a) * R); }
    }
    const tri = (r: number, s: number) => {
      const a = 1 + r * SEG + s, b = 1 + r * SEG + ((s + 1) % SEG), c = a + SEG, d = b + SEG;
      if (r % 2) idx.push(a, b, d, a, d, c); else idx.push(a, b, c, b, d, c);
    };
    const P = new THREE.Float32BufferAttribute(pos, 3);
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: true,
      vertexShader: `${WAVES_GLSL}
        uniform float uTime, uAmp; uniform vec2 uCenter;
        varying vec3 vW; varying vec2 vP;
        void main(){
          vec2 p = position.xz + uCenter; vP = p;
          vec3 o = vec3(p.x, 0., p.y);
          float dist = length(position.xz);
          for (int i = 0; i < NW; i++) {
            float fade = 1. - smoothstep(18., 34., dist * WV[i].z);
            float ph = WV[i].z * dot(WV[i].xy, p) - WQ[i].y * uTime, a = WV[i].w * uAmp * max(fade, 0.);
            o.xz += WQ[i].x * a * WV[i].xy * cos(ph); o.y += a * sin(ph);
          }
          vW = o;
          gl_Position = projectionMatrix * viewMatrix * vec4(o, 1.);
        }`,
      fragmentShader: `${ENV_GLSL}${WAVES_GLSL}
        uniform sampler2D tScene, tDepth; uniform mat4 uInvVP; uniform vec2 uRes; uniform float uUnder; uniform vec4 uBoat; uniform mat4 uBoatInv; uniform sampler2D tHull;
        varying vec3 vW; varying vec2 vP;
        vec3 worldAt(vec2 uv, float z){ vec4 p = uInvVP * vec4(vec3(uv, z) * 2. - 1., 1.); return p.xyz / p.w; }
        void main(){
          vec3 toC = cameraPosition - vW; float dist = length(toC); vec3 V = toC / dist;
          // repère du bateau : on retire l'eau à l'intérieur de la coque
          vec3 b3 = (uBoatInv * vec4(vW, 1.)).xyz; vec2 bl = b3.xz;
          vec2 huv = vec2((b3.z - (${f(HULL.z0)})) / ${f(HULL.z1 - HULL.z0)}, (b3.y - (${f(HULL.y0)})) / ${f(HULL.y1 - HULL.y0)});
          bool near = b3.z > ${f(HULL.z0)} && b3.z < ${f(HULL.z1)} && b3.y > ${f(HULL.y0)} && b3.y < 6.;
          float hw = near ? texture2D(tHull, huv).r : 0.;
          if (near && abs(b3.x) < hw - .025) discard;
          // normale analytique + clapot
          vec3 N = vec3(0., 1., 0.); float crest = 0.;
          for (int i = 0; i < NW; i++) {
            float ph = WV[i].z * dot(WV[i].xy, vP) - WQ[i].y * uTime, ka = WV[i].z * WV[i].w * uAmp;
            float c = cos(ph), s = sin(ph);
            N.xz -= WV[i].xy * ka * c; N.y -= WQ[i].x * ka * s; crest += WQ[i].x * ka * s;
          }
          float nf = 1. / (1. + dist * .012);
          vec2 n1 = texture2D(uWaterNormal, vP * .115 + uTime * vec2(.012, .017)).xy * 2. - 1.;
          vec2 n2 = texture2D(uWaterNormal, vP * .31 + uTime * vec2(-.031, .022)).xy * 2. - 1.;
          vec2 n3 = texture2D(uWaterNormal, vP * .023 + uTime * vec2(.004, -.005)).xy * 2. - 1.;
          N.xz += (n1 * .30 + n2 * .20 * nf + n3 * .22) * (.55 + .45 * uAmp) * mix(.6, 1., nf);
          N = normalize(N);
          vec2 suv = gl_FragCoord.xy / uRes;
          vec3 col;
          if (uUnder > .5) {
            // vue de dessous : fenêtre de Snell
            vec3 I = -V; vec3 T = refract(I, -N, 1.33);
            float under = max(dot(I, N), 0.);
            vec3 deep = scatterIn(vec3(I.x, -abs(I.y), I.z), 0.) * 1.1;
            if (dot(T, T) > .01) {
              vec3 s = skyBase(T); vec4 cl = clouds(T); s = mix(s, cl.rgb, cl.a * .8);
              s += uSunCol * pow(max(dot(T, uSunDir), 0.), 220.) * 14.;
              float F = .02 + .98 * pow(1. - clamp(dot(T, N), 0., 1.), 5.);
              col = mix(s * vec3(.6, .92, 1.), deep, F);
              vec4 sc = texture2D(tScene, suv + N.xz * .05);
              float dz = texture2D(tDepth, suv).r;
              if (dz < 1. && worldAt(suv, dz).y > vW.y) col = mix(col, sc.rgb, .85);
            } else col = deep;
            // mélangé au milieu déjà rendu (diffusion + rayons) selon la transmittance
            gl_FragColor = vec4(col * vec3(.75, 1., 1.05), exp(-uAbsorb.y * dist)); return;
          }
          float ndv = max(dot(N, V), .02);
          float F = .02 + .98 * pow(1. - ndv, 5.) * .92;
          // réflexion
          vec3 R = reflect(-V, N); R.y = abs(R.y) + .01; R = normalize(R);
          vec3 refl = skyBase(R); vec4 cl = clouds(R); refl = mix(refl, cl.rgb, cl.a * .75);
          vec3 H = normalize(V + uSunDir); float nh = max(dot(N, H), 0.);
          float rough = mix(420., 110., smoothstep(10., 300., dist));
          refl += uSunCol * pow(nh, rough) * rough * .055 * smoothstep(-.02, .08, uSunDir.y);
          vec3 Hm = normalize(V + uMoonDir); refl += vec3(.5, .65, .9) * pow(max(dot(N, Hm), 0.), 260.) * 3. * uNight;
          // réfraction
          float d0 = texture2D(tDepth, suv).r;
          float th0 = d0 < 1. ? max(length(worldAt(suv, d0) - cameraPosition) - dist, 0.) : 400.;
          vec2 off = N.xz * .055 * min(th0 * .5, 1.) / (1. + dist * .06);
          vec2 ruv = clamp(suv + off, .001, .999);
          float d1 = texture2D(tDepth, ruv).r;
          vec3 wp = worldAt(ruv, d1);
          float th = d1 < 1. ? length(wp - cameraPosition) - dist : 400.;
          if (wp.y > vW.y + .1 && d1 < 1. || th < 0.) { ruv = suv; th = th0; }
          vec3 tr = exp(-uAbsorb * 1.5 * th);
          float sss = pow(max(dot(V, -vec3(uSunDir.x, -.1, uSunDir.z)), 0.), 3.) * smoothstep(-.1, .5, vW.y) * .7;
          vec3 body = uScatter * (.62 + sss) + uSunCol * vec3(.0, .012, .011) * (.4 + max(vW.y, 0.) * 1.4);
          vec3 refr = texture2D(tScene, ruv).rgb * tr + body * (1. - tr);
          col = mix(refr, refl, F);
          // écume : crêtes, rivage, sillage
          float ft = texture2D(uUtil, vP * .11 + n1 * .02 + uTime * .006).r, ft2 = texture2D(uUtil, vP * .37 - uTime * .012).r;
          float fo = smoothstep(.17, .40, crest + (uAmp - 1.) * .10) * .9;
          fo = max(fo, (1. - smoothstep(.0, 1.1, th0)) * .85);
          float back = bl.y - 3.2, wk = uBoat.w;
          float width = 1.2 + max(back, 0.) * .22;
          float arms = exp(-pow((abs(bl.x) - width) / (.45 + max(back, 0.) * .05), 2.)) + .7 * exp(-pow(bl.x / (1. + max(back, 0.) * .06), 2.));
          fo = max(fo, arms * step(0., back) * exp(-back * .055) * clamp(wk * .16, 0., 1.));
          float hull = near ? exp(-max(abs(bl.x) - hw, 0.) * 2.6) * smoothstep(0., .3, hw) : 0.;
          fo = max(fo, hull * clamp(.18 + wk * .1, 0., .85));
          float foam = smoothstep(1. - fo, 1.25 - fo * .55, ft * .7 + ft2 * .5) * step(.01, fo);
          vec3 fc = (uHorizon * .55 + uZenith * .3 + uSunCol * .30 * max(uSunDir.y, 0.)) * .95;
          col = mix(col, fc, clamp(foam, 0., 1.) * .85);
          col = aerial(col, -V, dist);
          gl_FragColor = vec4(col, 1.);
        }`,
    });
    // disque central puis secteurs : les secteurs hors champ ne sont pas dessinés
    const part = () => {
      const g = new THREE.BufferGeometry(), b = new THREE.Box3(), v = new THREE.Vector3(); g.setAttribute('position', P); g.setIndex(idx);
      for (const i of idx) b.expandByPoint(v.fromBufferAttribute(P, i)); b.min.y = -5; b.max.y = 5; g.boundingBox = b; g.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 3; idx = [];
      const q = new THREE.Mesh(g, m); q.renderOrder = -1; this.mesh.add(q);
    };
    const CUTS = [70, 140, RINGS - 1], N = 11;
    for (let s = 0; s < SEG; s++) idx.push(0, 1 + ((s + 1) % SEG), 1 + s);
    for (let r = 0; r < CUTS[0]; r++) for (let s = 0; s < SEG; s++) tri(r, s);
    part();
    for (let c = 0; c < 2; c++) for (let k = 0; k < N; k++) { for (let r = CUTS[c]; r < CUTS[c + 1]; r++) for (let s = (k * SEG) / N; s < ((k + 1) * SEG) / N; s++) tri(r, s); part(); }
  }
  height(x: number, z: number) { return waveHeight(x, z, this.time, env.uAmp.value); }
  update(dt: number, cam: THREE.Vector3) {
    this.time += dt;
    env.uTime.value = this.time;
    this.uniforms.uCenter.value.set(cam.x, cam.z); this.mesh.position.set(cam.x, 0, cam.z); // ne sert qu'au tri par champ de vision
  }
}
