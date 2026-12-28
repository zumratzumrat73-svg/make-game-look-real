// Copyright (c) 2026 Kamoliddin Shokirov. MIT license.
// realism.js - turns a flat three.js scene into a realistic-looking one, one layer at a time.
// Usage:
//   import * as THREE from 'three';
//   import { makeRealistic } from './realism.js';
//   const look = makeRealistic(THREE, { renderer, scene, camera, sun });   // sun: your DirectionalLight (optional)
//   // every frame, instead of renderer.render(scene, camera):
//   look.render({ focus: car.position, speed: 0..1 });
//   // on resize: look.resize(width, height, pixelRatio)
// Turn layers off to compare: makeRealistic(THREE, {..., layers: { materials: false }})
// No downloads needed: the sky, reflections and asphalt are all made in code.

export function makeRealistic(THREE, o) {
  const { renderer, scene, camera } = o;
  const on = { materials: true, shadows: true, air: true, camera: true, ...(o.layers || {}) };
  const quality = o.quality ?? 2;                       // 0 low, 1 medium, 2 high
  const sunDir = (o.sunDir || new THREE.Vector3(-.6, .56, .44)).clone().normalize();
  const shadowSize = o.shadowSize || 45;                // metres around the focus that get sharp shadows
  const horizon = new THREE.Color(...(o.horizon || [.74, .78, .78]));
  const zenith = new THREE.Color(...(o.zenith || [.10, .27, .56]));

  // 1. Colour: film-like tone mapping, so highlights roll off instead of clipping
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.exposure ?? 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // 2. One strong warm sun plus a weak cool fill. Flat games usually have this the wrong way round.
  let sun = o.sun;
  scene.traverse(l => { if (l.isDirectionalLight && !sun) sun = l; });
  if (!sun) { sun = new THREE.DirectionalLight(); scene.add(sun); }
  if (!sun.target.parent) scene.add(sun.target);
  sun.color.set('#ffe4c0'); sun.intensity = o.sunPower ?? 4.4;
  scene.traverse(l => { if (l.isAmbientLight) l.intensity = 0; });
  let hemi = null; scene.traverse(l => { if (l.isHemisphereLight) hemi = l; });
  if (!hemi) { hemi = new THREE.HemisphereLight(); scene.add(hemi); }
  hemi.color.set('#bcd8ea'); hemi.groundColor.set('#8a7a58'); hemi.intensity = on.materials ? .5 : 1.4;

  // 3. Sky dome. It is also what every shiny surface reflects.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: true,
    uniforms: { sun: { value: sunDir }, hor: { value: horizon }, zen: { value: zenith } },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 sun,hor,zen;varying vec3 d;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
void main(){vec3 v=normalize(d);float y=max(v.y,0.),s=max(0.,dot(v,sun));vec3 c=mix(hor,zen,pow(min(1.,y*1.35),.52));
c=mix(c,vec3(1.,.74,.45),pow(s,5.)*.42*(1.-y));
if(v.y>.02){float k=smoothstep(.48,.78,fbm(v.xz/(v.y+.12)*1.3))*smoothstep(.02,.22,v.y);c=mix(c,vec3(1.12,1.06,1.),k*.8);}
c+=vec3(1.,.9,.7)*(pow(s,900.)*18.+pow(s,60.)*.25);if(v.y<0.)c=mix(hor,vec3(.24,.22,.18),smoothstep(0.,-.12,v.y));
gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }));
  sky.frustumCulled = false; sky.renderOrder = -10; sky.name = 'realism-sky';
  const bake = () => {                                  // photograph the sky once, blur it for rough surfaces
    const g = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), tm = renderer.toneMapping, m = sky.clone();
    m.position.set(0, 0, 0); m.scale.setScalar(50); s.add(m); renderer.toneMapping = THREE.NoToneMapping;
    const t = g.fromScene(s, 0, .1, 100).texture; renderer.toneMapping = tm; g.dispose(); return t;
  };
  if (on.air) { sky.scale.setScalar(camera.far * .9); scene.add(sky); scene.background = null; }
  // 4. Haze in the horizon's own colour. This is what gives distance.
  if (on.air) scene.fog = new THREE.FogExp2(horizon.clone(), o.haze ?? .0012);

  // 5. Real materials. This is the biggest single step.
  const guess = name => {                               // [name pattern, roughness, metalness, clearcoat]
    const T = [[/paint|body|car|hull|vehicle/i, .32, .25, 1], [/glass|window|visor|screen/i, .06, 0, 0], [/chrome|metal|steel|alu|rim/i, .3, .9, 0],
      [/carbon/i, .42, .3, .6], [/tyre|tire|rubber/i, .8, 0, 0], [/water|sea|lake/i, .08, 0, 0], [/road|asphalt|tarmac|track/i, .93, 0, 0], [/plastic/i, .5, 0, 0]];
    return T.find(t => t[0].test(name)) || [null, .85, 0, 0];
  };
  const env = on.materials ? bake() : null, done = new Map();
  if (env) scene.environment = env;
  const tar = on.materials ? asphalt(THREE, quality ? 512 : 256, renderer.capabilities.getMaxAnisotropy()) : null;
  const upgrade = (m, name) => {
    if (!m || m.isShaderMaterial || m.isSpriteMaterial || m.isLineBasicMaterial || m.userData.keep || (m.isMeshBasicMaterial && m.transparent)) return m;
    const k = m.uuid + name; if (done.has(k)) return done.get(k);
    const label = name + ' ' + m.name, g = guess(label), road = /road|asphalt|tarmac|track/i.test(label);
    const C = g[3] && quality ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    const n = m.isMeshStandardMaterial ? m : new C({ color: m.color, map: m.map, normalMap: m.normalMap || null, vertexColors: m.vertexColors, side: m.side, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, flatShading: m.flatShading, roughness: g[1], metalness: g[2] });
    if (g[3] && C === THREE.MeshPhysicalMaterial && !m.isMeshStandardMaterial) { n.clearcoat = g[3]; n.clearcoatRoughness = .06; n.envMapIntensity = .75; }
    if (road && !n.map) { n.map = tar.map; n.normalMap = tar.normal; n.roughnessMap = tar.rough; n.normalScale.set(.8, .8); n.color.set('#ffffff'); n.roughness = .93; n.envMapIntensity = .5; }
    n.name = m.name; done.set(k, n); return n;
  };
  if (on.materials) scene.traverse(q => { if (q.isMesh && q !== sky) q.material = Array.isArray(q.material) ? q.material.map(m => upgrade(m, q.name)) : upgrade(q.material, q.name); });

  // 6. Soft shadows, packed tightly around what the player looks at
  if (on.shadows) {
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; sun.castShadow = true;
    sun.shadow.mapSize.setScalar([1024, 1024, 2048][quality]); const c = sun.shadow.camera, S = shadowSize;
    Object.assign(c, { left: -S, right: S, top: S, bottom: -S, near: 10, far: 280 }); c.updateProjectionMatrix();
    sun.shadow.bias = -.0006; sun.shadow.normalBias = .035; sun.shadow.radius = 2.4;
    scene.traverse(q => { if (q.isMesh && q !== sky) { const flat = /road|ground|terrain|grass|floor|track|water/i.test(q.name); q.receiveShadow = true; if (!flat && !(q.material && q.material.transparent)) q.castShadow = true; } });
  }
  scene.traverse(q => { if (q.isMesh) [].concat(q.material).forEach(m => m && (m.needsUpdate = true)); });

  // 7. The camera: glow on bright things, speed blur that leaves the car sharp, soft contact shade, vignette
  let rt, b1, b2; const HF = THREE.HalfFloatType, fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), fsq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), fs = new THREE.Scene(); fs.add(fsq); fsq.frustumCulled = false;
  const pass = (f, u, defines = {}) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, defines, uniforms: Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])), vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: f });
  const bright = pass('varying vec2 v;uniform sampler2D t;void main(){vec3 c=min(texture2D(t,v).rgb,vec3(12.));float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(1.,2.2,l),1.);}', { t: null });
  const blur = pass('varying vec2 v;uniform sampler2D t;uniform vec2 p;void main(){vec3 c=texture2D(t,v).rgb*.227;for(int i=1;i<5;i++){float w=i==1?.194:i==2?.121:i==3?.054:.016;c+=(texture2D(t,v+p*float(i)*1.4).rgb+texture2D(t,v-p*float(i)*1.4).rgb)*w;}gl_FragColor=vec4(c,1.);}', { t: null, p: new THREE.Vector2() });
  const final = pass(`varying vec2 v;uniform sampler2D t,dz,gl;uniform float near,far,asp,speed,own,glow;uniform vec2 c0;
float Z(vec2 u){float d=texture2D(dz,u).r;return near*far/(far-d*(far-near));}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){float n=ign(gl_FragCoord.xy),z=Z(v);vec3 c=texture2D(t,v).rgb;
if(speed>.01&&z>own){vec2 d=v-c0;float m=speed*.13*smoothstep(own,own+9.,z)*(1.-smoothstep(150.,700.,z))*smoothstep(.04,.4,length(d)),w=1.;for(int i=1;i<8;i++){vec2 q=v-d*m*(float(i)-n)/8.;float k=step(own,Z(q));c+=texture2D(t,q).rgb*k;w+=k;}c/=w;}
#ifdef AO
if(z<70.){float r=min(.09,.55/z*.9),o=0.;for(int i=0;i<AO;i++){float a=(float(i)+n)*2.4,l=r*sqrt((float(i)+.5)/float(AO)),e=z-Z(v+vec2(cos(a)/asp,sin(a))*l);o+=smoothstep(.02,.16,e)*(1.-smoothstep(.5,1.3,e));}c*=1.-min(.55,o*.75/float(AO))*(1.-z/70.);}
#endif
c+=texture2D(gl,v).rgb*glow;vec2 e=v-.5;c*=1.-dot(e,e)*.42;c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.07);gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`, { t: null, dz: null, gl: null, near: .1, far: 1000, asp: 1, speed: 0, own: o.ownDistance ?? 6.5, glow: .42, c0: new THREE.Vector2(.5, .56) }, quality > 1 ? { AO: 10 } : {});
  const quad = (m, target) => { fsq.material = m; renderer.setRenderTarget(target); renderer.render(fs, fsCam); };
  const resize = (w, h, dpr = 1) => {
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (!on.camera) return;
    [rt, b1, b2].forEach(r => r && r.dispose()); const W = Math.round(w * dpr), H = Math.round(h * dpr);
    rt = new THREE.WebGLRenderTarget(W, H, { type: HF, samples: quality > 1 ? 4 : 2 }); rt.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    b1 = new THREE.WebGLRenderTarget(W >> 2, H >> 2, { type: HF, depthBuffer: false }); b2 = b1.clone(); final.uniforms.asp.value = w / h;
  };
  const size = renderer.getSize(new THREE.Vector2()); resize(size.x, size.y, renderer.getPixelRatio());

  const focusAt = new THREE.Vector3();
  const render = ({ focus, speed = 0 } = {}) => {
    if (focus) focusAt.copy(focus); const st = shadowSize * 2 / sun.shadow.mapSize.x;  // snap to whole shadow pixels, so edges don't shimmer
    focusAt.set(Math.round(focusAt.x / st) * st, focusAt.y, Math.round(focusAt.z / st) * st); sun.target.position.copy(focusAt); sun.position.copy(sunDir).multiplyScalar(140).add(focusAt);
    if (on.air) sky.position.copy(camera.position);
    if (!on.camera) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    renderer.setRenderTarget(rt); renderer.render(scene, camera); const u = final.uniforms;
    bright.uniforms.t.value = rt.texture; quad(bright, b1);
    for (let i = 1; i < 3; i++) { blur.uniforms.t.value = b1.texture; blur.uniforms.p.value.set(i / b1.width, 0); quad(blur, b2); blur.uniforms.t.value = b2.texture; blur.uniforms.p.value.set(0, i / b1.height); quad(blur, b1); }
    u.t.value = rt.texture; u.dz.value = rt.depthTexture; u.gl.value = b1.texture; u.near.value = camera.near; u.far.value = camera.far; u.speed.value = speed; quad(final, null);
  };
  return { render, resize, sun, sky, env, layers: on };
}

// Asphalt painted in code: stones of different greys set in bitumen, with matching bumps and gloss
export function asphalt(THREE, n = 512, aniso = 8, repeat = 1) {
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, h = new Float32Array(n * n), tone = new Float32Array(n * n), sh = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) h[i] = rnd() * .12;
  for (let c = n * n * .035 | 0; c--;) { const x = rnd() * n | 0, y = rnd() * n | 0, r = 1 + rnd() * 2.6, t = rnd(), top = .32 + rnd() * .3;
    for (let a = -r | 0; a <= r; a++) for (let b = -r | 0; b <= r; b++) { const d = (a * a + b * b) / (r * r); if (d > 1) continue; const k = ((y + a + n) % n) * n + (x + b + n) % n, v = top * (1 - d * .55); if (v > h[k]) { h[k] = v; tone[k] = t; sh[k] = 1 - d; } } }
  const make = (f, srgb) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n); for (let i = 0; i < n * n; i++) { const p = f(i); im.data.set([p[0], p[1], p[2], 255], i * 4); } x.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(repeat); t.anisotropy = Math.min(8, aniso); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: make(i => { const v = 70 + sh[i] * (tone[i] - .38) * 62 + (h[i] - .2) * 45; return [v, v, v + 1]; }, true),
    normal: make(i => { const x = i % n, y = i / n | 0, dx = (h[y * n + (x + n - 1) % n] - h[y * n + (x + 1) % n]) * 2, dy = (h[(y + 1) % n * n + x] - h[(y + n - 1) % n * n + x]) * 2, l = 1 / Math.hypot(dx, dy, 1); return [(dx * l * .5 + .5) * 255, (dy * l * .5 + .5) * 255, (l * .5 + .5) * 255]; }),
    rough: make(i => { const v = 232 - sh[i] * (50 + tone[i] * 60); return [v, v, v]; }) };
}
