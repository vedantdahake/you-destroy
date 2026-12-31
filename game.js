import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const $ = id => document.getElementById(id);
const V3 = THREE.Vector3;
const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
const irnd = (a, b) => Math.floor(rnd(b + 1, a));
const pickOne = arr => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isTouch = matchMedia('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('touchy');

/* ---------------- saved progress ---------------- */
const KEY = 'youdestroy.v1';
let save = { coins: 0, skins: {}, cleared: {} };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
const persist = () => {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {}
  document.querySelectorAll('.coins').forEach(e => e.textContent = save.coins);
};

/* ---------------- renderer and scene ---------------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(devicePixelRatio, isTouch ? 1.4 : 1.75);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 900);
camera.rotation.order = 'YXZ';
scene.fog = new THREE.Fog(0x88aacc, 80, 260);

const hemi = new THREE.HemisphereLight(0xbfdcff, 0x4a3a2a, 1.1);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 260 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.5;
scene.add(hemi, sun);

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, sunDir: { value: new V3(0, 1, 0) }, sunCol: { value: new THREE.Color() } },
  vertexShader: `varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform vec3 top,mid,sunDir,sunCol; varying vec3 d;
    float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
    void main(){ vec3 c=mix(mid,top,pow(clamp(d.y,0.,1.),.6));
      float s=max(dot(d,sunDir),0.); c+=sunCol*(pow(s,600.)*6.+pow(s,12.)*.35);
      vec2 p=d.xz/(d.y+.18)*2.2; float cl=n(p)*.6+n(p*2.7)*.3+n(p*7.)*.1;
      c=mix(c,mix(vec3(1.),sunCol,.35),smoothstep(.55,.85,cl)*smoothstep(0.,.2,d.y)*.55);
      gl_FragColor=vec4(c,1.); }`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), skyMat);
scene.add(sky);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
const renderPass = new RenderPass(scene, camera);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.45, 0.95);
composer.addPass(renderPass);
composer.addPass(bloom);
composer.addPass(new OutputPass());
composer.setPixelRatio(pixelRatio);
composer.setSize(innerWidth, innerHeight);

/* ---------------- audio (all synthesised) ---------------- */
let ac, master, noiseBuf, reverb, muted = false;
function audioInit() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ac.createDynamicsCompressor();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.7;
    master.connect(comp); comp.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    reverb = ac.createConvolver();
    const ir = ac.createBuffer(2, ac.sampleRate * 1.8, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const x = ir.getChannelData(c);
      for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / x.length, 3);
    }
    reverb.buffer = ir; reverb.connect(master);
  } catch (e) { ac = null; }
}
function noise(dur, freq, vol, type = 'lowpass', end = 60, when = 0) {
  if (!ac) return;
  const t = ac.currentTime + when, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = type;
  f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random()); s.stop(t + dur);
}
function tone(f0, f1, dur, vol, type = 'sine', when = 0) {
  if (!ac) return;
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
}
let lastBoom = 0, lastCrunch = 0;
const sfx = {
  boom(size = 1) {
    if (!ac || ac.currentTime - lastBoom < 0.06) return;
    lastBoom = ac.currentTime;
    noise(0.5 + size * 0.5, 900 + size * 200, Math.min(1.1, 0.5 + size * 0.25));
    tone(110, 28, 0.4 + size * 0.3, 0.8);
  },
  crunch() { if (!ac || ac.currentTime - lastCrunch < 0.09) return; lastCrunch = ac.currentTime; noise(0.18, 2400, 0.22, 'bandpass', 300); },
  pistol() { noise(0.12, 3500, 0.45); tone(220, 60, 0.1, 0.3, 'square'); },
  shotgun() { noise(0.35, 2200, 0.8); tone(140, 40, 0.25, 0.5, 'square'); },
  sniper() { noise(0.7, 6000, 0.8, 'lowpass', 200); tone(400, 40, 0.3, 0.4, 'sawtooth'); },
  minigun() { noise(0.07, 2800, 0.3); tone(170, 80, 0.05, 0.2, 'square'); },
  rocket() { noise(0.8, 400, 0.45, 'bandpass', 2200); },
  throw() { noise(0.2, 500, 0.3, 'bandpass', 1500); },
  place() { tone(500, 300, 0.1, 0.3, 'square'); },
  beep() { tone(1200, 1200, 0.08, 0.25, 'square'); },
  sword() { noise(0.45, 300, 0.7, 'bandpass', 4000); tone(1800, 900, 0.6, 0.18, 'triangle', 0.15); },
  freeze() { tone(rnd(2600, 1500), rnd(3600, 2400), 0.12, 0.08); noise(0.14, 7000, 0.12, 'highpass', 5000); },
  shatter() { for (let i = 0; i < 7; i++) tone(rnd(5000, 2000), 900, rnd(0.3, 0.1), 0.12, 'triangle', i * 0.025); noise(0.4, 9000, 0.4, 'highpass', 2000); },
  squeak() { tone(1400, 2800, 0.09, 0.2, 'triangle'); tone(2000, 3200, 0.09, 0.18, 'triangle', 0.11); },
  chomp() { noise(0.09, 900, 0.5, 'bandpass', 200); tone(180, 70, 0.08, 0.3, 'square'); },
  burp() { tone(130, 55, 0.6, 0.5, 'sawtooth'); },
  coin() { [988, 1319, 1568, 2093].forEach((f, i) => tone(f, f, 0.25, 0.18, 'square', i * 0.09)); }
};
// An evil laugh built from vowel formants. Returns the timing of each "ha" so the mouth can follow it.
const LAUGH = [[0, 150, .2], [.27, 170, .17], [.5, 190, .16], [.71, 205, .15], [.91, 190, .15], [1.11, 172, .15], [1.32, 155, .18],
  [1.9, 215, .16], [2.08, 222, .14], [2.25, 205, .14], [2.42, 188, .14], [2.59, 170, .14], [2.76, 150, .15], [2.95, 132, .17], [3.2, 118, 1.1]];
function evilLaugh() {
  if (!ac) return;
  const t0 = ac.currentTime + 0.05;
  for (const [at, f, len] of LAUGH) {
    const t = t0 + at, g = ac.createGain(), send = ac.createGain();
    send.gain.value = 0.55;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.9, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.002, t + len);
    g.connect(master); g.connect(send); send.connect(reverb);
    for (const det of [1, 0.503, 1.012]) {
      const o = ac.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * det * 1.12, t); o.frequency.exponentialRampToValueAtTime(f * det * 0.84, t + len);
      for (const [ff, q, v] of [[730, 7, 1.3], [1100, 9, .8], [2450, 10, .35]]) {
        const bp = ac.createBiquadFilter(), bg = ac.createGain();
        bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = q; bg.gain.value = v;
        o.connect(bp); bp.connect(bg); bg.connect(g);
      }
      o.start(t); o.stop(t + len + 0.05);
    }
    noise(0.07, 1500, 0.2, 'bandpass', 900, at + 0.02);
  }
}

/* ---------------- voxel world ---------------- */
const SX = 96, SY = 64, SZ = 96, HX = 48, HZ = 48;
const grid = new Int32Array(SX * SY * SZ);          // voxel id + 1, 0 = empty
const inB = (x, y, z) => x >= -HX && x < HX && y >= 0 && y < SY && z >= -HZ && z < HZ;
const gi = (x, y, z) => (x + HX) + SX * (y + SY * (z + HZ));
const at = (x, y, z) => inB(x, y, z) ? grid[gi(x, y, z)] - 1 : -1;
const NB = [];
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
  const m = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
  if (m === 1 || m === 2) NB.push([dx, dy, dz]);
}

function voxelTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 420; i++) { const v = irnd(195, 255); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(irnd(0, 15) * 4, irnd(0, 15) * 4, 4, 4); }
  x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = 4; x.strokeRect(0, 0, 64, 64);
  x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(2, 2, 60, 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const cube = new THREE.BoxGeometry(1, 1, 1);
const solidMat = new THREE.MeshStandardMaterial({ map: voxelTexture(), roughness: 0.78, metalness: 0.04 });
const glowMat = new THREE.MeshBasicMaterial({ map: solidMat.map });

let W = null;       // the loaded world
const dummy = new THREE.Object3D();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const tmpC = new THREE.Color();

let build;          // list being filled by a map generator
let sidCount = 0;
const newS = () => ++sidCount;
function put(x, y, z, color, sid, glow = 0) {
  x = Math.round(x); y = Math.round(y); z = Math.round(z);
  if (inB(x, y, z)) build.set(gi(x, y, z), { x, y, z, color, sid, glow });
}
function box(x, y, z, w, h, d, color, sid, glow = 0) {
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) put(x + i, y + j, z + k, color, sid, glow);
}
// hollow building with floors and a window pattern
function tower(x, z, w, h, d, o) {
  const s = newS();
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) for (let k = 0; k < d; k++) {
    const edge = i === 0 || k === 0 || i === w - 1 || k === d - 1;
    const floor = y % (o.floor || 5) === (o.floor || 5) - 1 || y === h - 1;
    if (!edge && !floor) continue;
    let color = o.wall, glow = 0;
    const along = (i === 0 || i === w - 1) ? k : i;
    if (edge && !floor && y % (o.floor || 5) >= 1 && y % (o.floor || 5) <= 2 && along % 3 !== 0) {
      color = o.glass; if (Math.random() < (o.lit ?? 0.14)) { color = o.light || 0xffd27a; glow = 1; }
    }
    if (floor && edge && o.trim) { color = o.trim; glow = o.trimGlow || 0; }
    if (!edge) color = o.inner || 0x6a6470;
    put(x + i, y, z + k, color, s, glow);
  }
  if (h > 8) box(x + 2, h, z + 2, 2, 2, 2, 0x55555f, s);
  return s;
}
function house(x, z, w, h, d, wall, roof, o = {}) {
  const s = newS();
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) for (let k = 0; k < d; k++) {
    if (!(i === 0 || k === 0 || i === w - 1 || k === d - 1)) continue;
    const corner = (i === 0 || i === w - 1) && (k === 0 || k === d - 1);
    let color = corner ? (o.corner || wall) : wall, glow = 0;
    if (y === 0 && o.base) color = o.base;
    const mid = Math.floor(w / 2);
    if (k === d - 1 && (i === mid || i === mid - 1) && y < 3) color = o.door || 0x6b3f22;
    else if (!corner && (y === 2 || y === 3) && ((i + k) % 3 !== 0)) { color = o.glass || 0x9fd8ff; if (Math.random() < 0.2) glow = 1; }
    put(x + i, y, z + k, color, s, glow);
  }
  for (let r = 0; r <= Math.floor((d + 2) / 2); r++) {
    const zz0 = z - 1 + r, zz1 = z + d - r;
    if (zz0 > zz1) break;
    for (let i = -1; i <= w; i++) { put(x + i, h + r, zz0, roof, s); put(x + i, h + r, zz1, roof, s); }
    for (let k = zz0 + 1; k < zz1; k++) { put(x, h + r, k, wall, s); put(x + w - 1, h + r, k, wall, s); }
  }
  if (o.chimney) box(x + 1, h, z + 2, 2, Math.floor(d / 2) + 2, 2, o.chimney, s);
  return s;
}
function palm(x, z, h = 9) {
  const s = newS();
  for (let y = 0; y < h; y++) put(x + (y > h * 0.6 ? 1 : 0), y, z, y % 2 ? 0x9a6b3c : 0x7d5530, s);
  const tx = x + 1, c = 0x2fae55;
  put(tx, h, z, c, s);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let r = 1; r <= 4; r++) put(tx + dx * r, h + (r < 3 ? 1 : 3 - r + 1), z + dz * r, r % 2 ? c : 0x49c96a, s);
  }
  put(tx + 1, h - 1, z, 0x6b4a1f, s); put(tx - 1, h - 1, z, 0x6b4a1f, s);
}
function tree(x, z, leaf = 0x3f9e3a, trunk = 0x6e4a2a, r = 2) {
  const s = newS(), th = irnd(3, 4);
  for (let y = 0; y < th + 1; y++) put(x, y, z, trunk, s);
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++)
    if (dx * dx + dy * dy * 1.4 + dz * dz <= r * r + 1) put(x + dx, th + r + dy - 1, z + dz, leaf, s);
}
function car(x, z, color, alongX = true) {
  const s = newS();
  const b = (a, y, c, col, g = 0) => alongX ? put(x + a, y, z + c, col, s, g) : put(x + c, y, z + a, col, s, g);
  for (let a = 0; a < 5; a++) for (let c = 0; c < 3; c++) {
    b(a, 0, c, (a === 1 || a === 3) && c !== 1 ? 0x15151a : color);
    b(a, 1, c, color, 0);
    if (a >= 1 && a <= 3) b(a, 2, c, a === 2 ? color : 0x9fd8ff);
  }
  b(4, 1, 0, 0xfff2b0, 1); b(4, 1, 2, 0xfff2b0, 1); b(0, 1, 0, 0xff3020, 1); b(0, 1, 2, 0xff3020, 1);
}
function lamp(x, z, color = 0xffe0a0) {
  const s = newS();
  for (let y = 0; y < 6; y++) put(x, y, z, 0x2c2c34, s);
  put(x, 6, z, color, s, 1); put(x + 1, 5, z, color, s, 1);
}
const FONT = { S: '111100111001111', U: '101101101101111', N: '101111111111101', E: '111100111100111', T: '111010010010010' };
function sign(text, x, y, z, color) {
  const s = newS();
  box(x - 1, 0, z, 1, y, 1, 0x555560, s); box(x + text.length * 4 - 1, 0, z, 1, y, 1, 0x555560, s);
  box(x - 1, y - 1, z, text.length * 4 + 1, 1, 1, 0x555560, s);
  [...text].forEach((ch, n) => { for (let i = 0; i < 15; i++) if (FONT[ch][i] === '1') put(x + n * 4 + i % 3, y + 4 - Math.floor(i / 3), z, color, s); });
}

/* ---------------- the five places ---------------- */
const MAPS = [
  { id: 'liberty', name: 'Freedom City', blurb: 'Skyscrapers, yellow cabs, crowded blocks', coins: 900,
    sky: [0x1d2c5c, 0xe58a5a], sun: [0xffc08a, 2.4, [-60, 55, 40]], fog: 0x8a6a7a,
    ground(g) { g.fill(0x34343c, -48, -48, 96, 96);
      for (const c of [-15, 15]) { g.fill(0x1f1f26, c - 4, -48, 8, 96); g.fill(0x1f1f26, -48, c - 4, 96, 8);
        for (let k = -46; k < 46; k += 5) { g.fill(0xe8c33a, c - .15, k, .3, 2.5); g.fill(0xe8c33a, k, c - .15, 2.5, .3); } } },
    make() {
      const walls = [0x9a5a45, 0x8d8f9c, 0xb7a68a, 0x5d6478, 0x7a4038, 0xc9c2b4];
      for (const bx of [-30, 0, 30]) for (const bz of [-30, 0, 30]) {
        if (bx === 0 && bz === 30) continue;
        const h = bx === 0 && bz === 0 ? 40 : irnd(13, 27), w = irnd(9, 11), d = irnd(9, 11);
        tower(bx - (w >> 1), bz - (d >> 1), w, h, d, { wall: pickOne(walls), glass: 0x35507a, trim: 0xd8d0c0 });
        if (bx === 0 && bz === 0) { const s = sidCount; box(-1, h + 2, -1, 2, 9, 2, 0xc8ccd8, s); put(0, h + 11, 0, 0xff3030, s, 1); }
      }
      for (const [x, z] of [[-18, 3], [-13, -28], [12, -6], [17, 26], [-32, -17], [22, 13], [-6, 14], [28, -17]]) car(x, z, 0xffc400, Math.abs(z - 15) < 4 || Math.abs(z + 15) < 4);
      for (const x of [-21, -9, 9, 21]) for (const z of [-21, -9, 9, 21]) lamp(x, z);
      for (let x = -7; x <= 7; x += 7) { tree(x, 27); tree(x, 36); }
    } },
  { id: 'miami', name: 'Miami Beach', blurb: 'Pastel hotels, neon, palms and the ocean', coins: 800,
    sky: [0x3a2a7a, 0xff8fa0], sun: [0xffb090, 2.5, [50, 40, 55]], fog: 0xd08aa8, water: true,
    ground(g) { g.fill(0xe8cf96, -48, -48, 96, 96); g.fill(0x2a2a34, -48, 0, 96, 9); g.fill(0xd9c8c0, -48, -3, 96, 3); g.fill(0xd9c8c0, -48, 9, 96, 3);
      for (let k = -46; k < 46; k += 6) g.fill(0xffffff, k, 4.3, 3, .35); },
    make() {
      const pastel = [0xff9ec4, 0x8ff0d0, 0xffc79a, 0xa9d4ff, 0xfff0a0];
      const neon = [0xff2ea6, 0x22f0ff, 0xb14cff, 0x3dff8a, 0xff8a1f];
      let x = -43;
      for (let i = 0; i < 6; i++) {
        const w = irnd(10, 12), h = irnd(11, 20);
        tower(x, -20, w, h, 10, { wall: pastel[i % 5], glass: 0x3a7fa8, trim: neon[i % 5], trimGlow: 1, floor: 4 });
        const s = sidCount; box(x + (w >> 1) - 1, h, -11, 2, 5, 1, neon[(i + 2) % 5], s, 1);
        x += w + 4;
      }
      for (let px = -42; px <= 42; px += 9) { palm(px, -2, irnd(8, 11)); palm(px + 4, 10, irnd(8, 11)); }
      for (const [px, pz, c] of [[-30, 18, 0xff5555], [0, 22, 0xffd23f], [28, 17, 0x4fd6ff]]) {
        const s = newS();
        for (const [a, b] of [[0, 0], [5, 0], [0, 4], [5, 4]]) box(px + a, 0, pz + b, 1, 3, 1, 0xffffff, s);
        box(px - 1, 3, pz - 1, 8, 1, 7, 0xffffff, s);
        for (const [a, b] of [[0, 0], [5, 0], [0, 4], [5, 4]]) box(px + a, 4, pz + b, 1, 3, 1, c, s);
        box(px - 1, 7, pz - 1, 8, 1, 7, c, s);
      }
      const pier = newS();
      for (let z = 14; z < 46; z++) { box(12, 2, z, 5, 1, 1, 0x9a6b3c, pier); if (z % 5 === 0) { box(12, 0, z, 1, 2, 1, 0x6e4a2a, pier); box(16, 0, z, 1, 2, 1, 0x6e4a2a, pier); } }
      box(10, 3, 39, 9, 5, 6, 0xff9ec4, pier); box(10, 8, 39, 9, 1, 6, 0x22f0ff, pier, 1);
      for (const [a, b, c] of [[-20, 3, 0xff2ea6], [8, 2, 0x22f0ff], [30, 5, 0xffffff], [-38, 2, 0xff8a1f]]) car(a, b, c);
    } },
  { id: 'block', name: 'Block Village', blurb: 'Cube cottages, farms and a tall chapel', coins: 700,
    sky: [0x3f86f0, 0xbfe4ff], sun: [0xffffff, 2.7, [40, 70, 30]], fog: 0xaed4f4,
    ground(g) { for (let x = -48; x < 48; x++) for (let z = -48; z < 48; z++) g.fill(pickOne([0x5aa63c, 0x63b243, 0x529a36, 0x6cbb4a]), x, z, 1, 1);
      g.fill(0xb59a68, -3, -48, 6, 96); g.fill(0xb59a68, -48, -3, 96, 6); },
    make() {
      const roofs = [0x8a3b2a, 0x5b4330, 0x3d5b8a];
      for (const [x, z] of [[-26, -26], [-13, -15], [10, -28], [24, -14], [-30, 9], [-15, 24], [13, 12], [28, 27]])
        house(x, z, irnd(8, 10), 6, irnd(7, 9), pickOne([0xb98a52, 0xa9784a, 0xd8c9a0]), pickOne(roofs), { base: 0x80808a, corner: 0x5f452c, chimney: 0x6d6d75 });
      const s = tower(6, 26, 7, 22, 7, { wall: 0x8a8a92, glass: 0xffc95c, trim: 0x6f6f78, inner: 0x77777f, lit: 0.3, floor: 7 });
      for (let r = 0; r < 4; r++) box(5 + r + 1, 22 + r, 25 + r + 1, 7 - r * 2, 1, 7 - r * 2, 0x5b4330, s);
      box(9, 26, 29, 1, 5, 1, 0xffd23f, s, 1); box(8, 29, 29, 3, 1, 1, 0xffd23f, s, 1);
      const well = newS();
      box(-9, 0, 7, 5, 2, 5, 0x80808a, well); box(-8, 1, 8, 3, 1, 3, 0x3aa0ff, well);
      for (const [a, b] of [[-9, 7], [-5, 7], [-9, 11], [-5, 11]]) box(a, 2, b, 1, 3, 1, 0x6e4a2a, well);
      box(-9, 5, 7, 5, 1, 5, 0x8a3b2a, well);
      for (const [fx, fz] of [[30, -38], [-42, -8], [30, 4]]) {
        const f = newS();
        for (let i = 0; i < 9; i++) for (let k = 0; k < 9; k++) put(fx + i, 0, fz + k, i % 3 === 1 ? 0x3a8ee0 : i % 3 ? 0xe2c14a : 0x6b4426, f);
        for (let i = 0; i < 9; i += 3) for (let k = 0; k < 9; k++) put(fx + i + 2, 1, fz + k, pickOne([0xe8c84a, 0xc9d34a]), f);
      }
      for (const [x, z] of [[-40, -40], [-28, -41], [0, -40], [40, -30], [40, 12], [-41, 36], [-28, 40], [-3, 40], [22, 40], [40, 42], [-40, 20], [17, -3], [-18, -3], [-5, -22]]) tree(x, z);
    } },
  { id: 'santos', name: 'Sunset Hills', blurb: 'Mansions, pools and a giant hilltop sign', coins: 850,
    sky: [0x274a9a, 0xffb36b], sun: [0xffc27a, 2.8, [-55, 35, 50]], fog: 0xd9a07a,
    ground(g) { g.fill(0xc2a06a, -48, -48, 96, 96); g.fill(0x25252d, -48, -5, 96, 10);
      for (let k = -46; k < 46; k += 6) g.fill(0xe8c33a, k, -.2, 3, .4); g.fill(0x6f9a45, -46, 8, 92, 36); g.fill(0x8a6f48, -48, -48, 96, 16); },
    make() {
      sign('SUNSET', -12, 9, -40, 0xf6f6f6);
      for (const [x, z] of [[-40, 12], [-10, 16], [20, 11]]) {
        house(x, z, 14, 7, 10, 0xf2ece0, 0xc4552f, { door: 0x3a2a20, glass: 0x6fc8f0 });
        house(x + 15, z + 2, 6, 5, 7, 0xf2ece0, 0xc4552f);
        const p = newS();
        for (let i = 0; i < 10; i++) for (let k = 0; k < 7; k++) {
          const edge = i === 0 || k === 0 || i === 9 || k === 6;
          put(x + 2 + i, 0, z + 15 + k, edge ? 0xffffff : 0x25c8ff, p, edge ? 0 : 1);
        }
      }
      tower(-34, -28, 11, 24, 11, { wall: 0x3a4a62, glass: 0x5fa8d8, trim: 0xc0c8d8, floor: 4, lit: 0.2 });
      tower(-8, -27, 10, 18, 10, { wall: 0xd8c8b0, glass: 0x3a607a, trim: 0x9a6a4a, floor: 4 });
      tower(20, -29, 11, 30, 11, { wall: 0x2e3444, glass: 0x6a8ac0, trim: 0xffb36b, floor: 5, lit: 0.22 });
      for (let x = -42; x <= 42; x += 12) { palm(x, -8, irnd(11, 14)); palm(x + 5, 6, irnd(11, 14)); }
      for (const [a, b, c] of [[-30, -3, 0xd92020], [-4, 1, 0x1f9e6a], [24, -3, 0x2255dd], [36, 1, 0x151515]]) car(a, b, c);
    } },
  { id: 'toon', name: 'Toon Colony', blurb: 'A bright cartoon neighbourhood', coins: 650,
    sky: [0x22aef5, 0xd7f6ff], sun: [0xfff6d8, 2.8, [35, 60, 55]], fog: 0xbfeaff,
    ground(g) { g.fill(0x7ed957, -48, -48, 96, 96); g.fill(0x8a8fa8, -48, -6, 96, 12); g.fill(0xf4e0b0, -48, -8, 96, 2); g.fill(0xf4e0b0, -48, 6, 96, 2);
      for (let k = -46; k < 46; k += 7) g.fill(0xffffff, k, -.3, 4, .6); },
    make() {
      const walls = [0xffd93d, 0x4fc3f7, 0xff8a65, 0xba8cff, 0x7be495, 0xff6fae];
      let n = 0;
      for (const z of [-24, 14]) for (const x of [-38, -18, 4, 26]) {
        house(x, z, irnd(10, 12), irnd(6, 8), 9, walls[n % 6], pickOne([0xe53935, 0x8e44ad, 0x1e88e5]), { corner: 0xffffff, door: 0x7a3f1d, chimney: n % 2 ? 0xc0573f : 0 });
        for (let i = -2; i < 14; i++) { const f = newS(); if (i === 4 || i === 5) continue; const fz = z < 0 ? -11 : 10; put(x + i, 0, fz, 0xffffff, f); put(x + i, 1, fz, 0xffffff, f); }
        n++;
      }
      const t = newS();
      for (const [a, b] of [[-33, 30], [-27, 30], [-33, 36], [-27, 36]]) box(a, 0, b, 1, 14, 1, 0x8890a8, t);
      box(-34, 14, 29, 9, 7, 9, 0xff5252, t); box(-33, 21, 30, 7, 1, 7, 0xffffff, t);
      for (const [x, z] of [[-42, -38], [-22, -37], [0, -36], [20, -39], [40, -37], [-42, 26], [-18, 38], [22, 34], [40, 38], [-24, -13], [20, 10]]) tree(x, z, 0x35c759, 0x9c6b3f, 3);
      for (const [a, b, c] of [[-28, -4, 0xff3b30], [6, 1, 0x30a0ff], [30, -4, 0xffcc00]]) car(a, b, c);
    } }
];

/* ---------------- environment ---------------- */
const envGroup = new THREE.Group();
scene.add(envGroup);
let water = null;
function setEnvironment(m) {
  while (envGroup.children.length) {
    const c = envGroup.children.pop();
    c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose();
  }
  water = null;
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const x = c.getContext('2d'), k = 1024 / 96;
  const g = { fill(col, px, pz, w, d) { x.fillStyle = '#' + col.toString(16).padStart(6, '0'); x.fillRect((px + 48) * k, (pz + 48) * k, w * k + .6, d * k + .6); } };
  m.ground(g);
  for (let i = 0; i < 5000; i++) { x.fillStyle = Math.random() < .5 ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.06)'; x.fillRect(rnd(1024), rnd(1024), rnd(7, 2), rnd(7, 2)); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(96, 96), new THREE.MeshStandardMaterial({ map: tex, roughness: .95 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  const avg = x.getImageData(20, 20, 1, 1).data;
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(avg[0] / 320, avg[1] / 320, avg[2] / 320, THREE.SRGBColorSpace), roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.06;
  envGroup.add(ground, outer);
  // distant scenery for depth (not destructible)
  const far = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: new THREE.Color(m.fog).multiplyScalar(.55), roughness: 1 }), 90);
  for (let i = 0; i < 90; i++) {
    const a = i / 90 * Math.PI * 2 + rnd(.05), r = rnd(190, 120);
    const h = m.id === 'liberty' ? rnd(55, 14) : m.id === 'block' ? rnd(16, 4) : rnd(24, 5);
    dummy.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r); dummy.scale.set(rnd(18, 7), h, rnd(18, 7)); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
    far.setMatrixAt(i, dummy.matrix);
  }
  envGroup.add(far);
  if (m.water) {
    water = new THREE.Mesh(new THREE.PlaneGeometry(600, 270, 120, 60), new THREE.MeshStandardMaterial({ color: 0x1590b8, roughness: .15, metalness: .5, transparent: true, opacity: .9 }));
    water.rotation.x = -Math.PI / 2; water.position.set(0, .12, 27 + 135);
    envGroup.add(water);
  }
  skyMat.uniforms.top.value.set(m.sky[0]); skyMat.uniforms.mid.value.set(m.sky[1]);
  sun.color.set(m.sun[0]); sun.intensity = m.sun[1]; sun.position.set(...m.sun[2]);
  skyMat.uniforms.sunDir.value.copy(sun.position).normalize(); skyMat.uniforms.sunCol.value.set(m.sun[0]);
  scene.fog.color.set(m.fog);
}

/* ---------------- load a world ---------------- */
function unloadWorld() {
  if (!W) return;
  scene.remove(W.solid, W.glow); W.solid.dispose(); W.glow.dispose();
  W = null;
}
function loadWorld(m) {
  unloadWorld(); clearFx();
  setEnvironment(m);
  build = new Map(); sidCount = 0;
  m.make();
  grid.fill(0);
  const list = [...build.values()];
  list.forEach((v, i) => grid[gi(v.x, v.y, v.z)] = i + 1);
  // drop anything that would start floating
  const ok = supported(list);
  list.forEach((v, i) => { if (!ok[i]) grid[gi(v.x, v.y, v.z)] = 0; });
  const vox = list.filter((v, i) => ok[i]);
  const nGlow = vox.filter(v => v.glow).length;
  const solid = new THREE.InstancedMesh(cube, solidMat, vox.length - nGlow);
  const glow = new THREE.InstancedMesh(cube, glowMat, nGlow);
  solid.castShadow = solid.receiveShadow = true;
  solid.frustumCulled = glow.frustumCulled = false;
  const bySid = new Map();
  let a = 0, b = 0;
  vox.forEach((v, i) => {
    grid[gi(v.x, v.y, v.z)] = i + 1;
    v.alive = true; v.frozen = false;
    v.mesh = v.glow ? glow : solid; v.slot = v.glow ? b++ : a++;
    dummy.position.set(v.x + .5, v.y + .5, v.z + .5); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    v.mesh.setMatrixAt(v.slot, dummy.matrix);
    tmpC.set(v.color).multiplyScalar(v.glow ? 1.28 : rnd(1.07, .9));
    v.r = tmpC.r; v.g = tmpC.g; v.b = tmpC.b;
    v.mesh.setColorAt(v.slot, tmpC);
    if (!bySid.has(v.sid)) bySid.set(v.sid, []);
    bySid.get(v.sid).push(i);
  });
  scene.add(solid, glow);
  W = { map: m, vox, solid, glow, bySid, total: vox.length, gone: 0, dirty: false, checkAt: 0, matDirty: true, colDirty: true };
}
// flood fill from the ground; returns a flag per voxel
function supported(list) {
  const ok = new Uint8Array(list.length), q = [];
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    if (v.y === 0 && v.alive !== false) { ok[i] = 1; q.push(i); }
  }
  while (q.length) {
    const v = list[q.pop()];
    for (const [dx, dy, dz] of NB) {
      const j = at(v.x + dx, v.y + dy, v.z + dz);
      if (j >= 0 && !ok[j]) { ok[j] = 1; q.push(j); }
    }
  }
  return ok;
}
function takeVoxel(i) {             // remove from the static world without effects
  const v = W.vox[i];
  if (!v.alive) return null;
  v.alive = false;
  grid[gi(v.x, v.y, v.z)] = 0;
  v.mesh.setMatrixAt(v.slot, ZERO);
  W.gone++; W.matDirty = true; W.dirty = true;
  return v;
}
function breakVoxel(i, vel, debrisChance = 1) {
  const v = takeVoxel(i);
  if (!v) return;
  if (Math.random() < debrisChance) spawnDebris(v.x + .5, v.y + .5, v.z + .5, v, vel, v.frozen);
}
function tint(v, r, g, b) {
  v.r = r; v.g = g; v.b = b;
  v.mesh.setColorAt(v.slot, tmpC.setRGB(r, g, b));
  W.colDirty = true;
}
function collapseCheck() {
  const ok = supported(W.vox);
  const seen = new Uint8Array(W.vox.length);
  for (let i = 0; i < W.vox.length; i++) {
    if (!W.vox[i].alive || ok[i] || seen[i]) continue;
    const comp = [i]; seen[i] = 1;
    for (let h = 0; h < comp.length; h++) {
      const v = W.vox[comp[h]];
      for (const [dx, dy, dz] of NB) {
        const j = at(v.x + dx, v.y + dy, v.z + dz);
        if (j >= 0 && !seen[j] && !ok[j]) { seen[j] = 1; comp.push(j); }
      }
    }
    if (comp.length < 14) comp.forEach(j => breakVoxel(j, new V3(rnd(2, -2), rnd(1, -1), rnd(2, -2))));
    else spawnChunk(comp);
  }
  W.dirty = false;
}

/* ---------------- falling chunks ---------------- */
const chunks = [];
function spawnChunk(ids) {
  const data = ids.map(i => takeVoxel(i)).filter(Boolean);
  if (!data.length) return;
  const c = new V3();
  data.forEach(v => c.add(new V3(v.x + .5, v.y + .5, v.z + .5)));
  c.divideScalar(data.length);
  const mesh = new THREE.InstancedMesh(cube, solidMat, data.length);
  mesh.castShadow = true; mesh.frustumCulled = false;
  const local = data.map((v, i) => {
    const p = new V3(v.x + .5, v.y + .5, v.z + .5).sub(c);
    dummy.position.copy(p); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tmpC.setRGB(v.r, v.g, v.b));
    return p;
  });
  mesh.position.copy(c);
  scene.add(mesh);
  const push = slash && performance.now() - slash.time < 500 ? slash.dir : null;
  chunks.push({ mesh, local, data, t: 0, ghost: push ? 1.15 : .45, frozen: data.every(v => v.frozen),
    vel: push ? push.clone().multiplyScalar(6.5).setY(2.5) : new V3(rnd(.6, -.6), 0, rnd(.6, -.6)),
    spin: push ? new V3(push.z, 0, -push.x).multiplyScalar(.9) : new V3(rnd(.35, -.35), rnd(.2, -.2), rnd(.35, -.35)) });
}
const tmpV = new V3();
function updateChunks(dt) {
  for (let n = chunks.length - 1; n >= 0; n--) {
    const c = chunks[n];
    if (c.frozen) continue;
    c.t += dt;
    c.vel.y -= (c.t < c.ghost ? 9 : 16) * dt;
    c.mesh.position.addScaledVector(c.vel, dt);
    c.mesh.rotation.x += c.spin.x * dt; c.mesh.rotation.y += c.spin.y * dt; c.mesh.rotation.z += c.spin.z * dt;
    c.mesh.updateMatrixWorld();
    let hit = null;
    const step = Math.max(1, Math.floor(c.local.length / 70));
    for (let i = 0; i < c.local.length; i += step) {
      tmpV.copy(c.local[i]).applyMatrix4(c.mesh.matrixWorld);
      if (tmpV.y < .4 || (c.t > c.ghost && at(Math.floor(tmpV.x), Math.floor(tmpV.y - .4), Math.floor(tmpV.z)) >= 0)) { hit = tmpV.clone(); break; }
    }
    if (hit || c.t > 8) shatterChunk(n, hit);
  }
}
function shatterChunk(n, hit) {
  const c = chunks[n];
  c.mesh.updateMatrixWorld();
  const chance = Math.min(1, 280 / c.local.length);
  c.local.forEach((p, i) => {
    if (Math.random() > chance) return;
    tmpV.copy(p).applyMatrix4(c.mesh.matrixWorld);
    spawnDebris(tmpV.x, Math.max(.5, tmpV.y), tmpV.z, c.data[i], new V3(c.vel.x + rnd(6, -6), rnd(7, 1), c.vel.z + rnd(6, -6)), c.frozen);
  });
  const p = hit || c.mesh.position;
  const size = Math.min(5, 1.5 + Math.cbrt(c.local.length) * .35);
  for (let i = 0; i < 40; i++) smoke.spawn(p.x + rnd(size * 2, -size * 2), rnd(3, .5), p.z + rnd(size * 2, -size * 2), rnd(5, -5), rnd(2), rnd(5, -5), [.55, .5, .45], rnd(5, 2), rnd(2.4, 1.2));
  if (c.frozen) sfx.shatter(); else sfx.boom(1);
  shake(Math.min(.8, c.local.length / 700), p);
  scene.remove(c.mesh); c.mesh.dispose();
  chunks.splice(n, 1);
  if (hit && !c.frozen) damage(hit, Math.min(3.2, size * .7), { quiet: true });
}

/* ---------------- debris and particles ---------------- */
const MAXD = isTouch ? 1400 : 3200;
const debrisMesh = new THREE.InstancedMesh(cube, new THREE.MeshStandardMaterial({ roughness: .8 }), MAXD);
debrisMesh.frustumCulled = false; debrisMesh.castShadow = true;
scene.add(debrisMesh);
const deb = Array.from({ length: MAXD }, () => ({ on: false, p: new V3(), v: new V3(), r: new THREE.Euler(), s: 1, life: 0, rest: false }));
let debNext = 0;
for (let i = 0; i < MAXD; i++) { debrisMesh.setMatrixAt(i, ZERO); debrisMesh.setColorAt(i, tmpC.set(0xffffff)); }
function spawnDebris(x, y, z, col, vel, ice) {
  const i = debNext; debNext = (debNext + 1) % MAXD;
  const d = deb[i];
  d.on = true; d.rest = false; d.p.set(x, y, z); d.v.copy(vel || tmpV.set(0, 0, 0));
  d.r.set(rnd(3), rnd(3), rnd(3)); d.s = rnd(.85, .35); d.life = rnd(16, 8);
  if (ice) tmpC.setRGB(.55, .82, 1); else tmpC.setRGB(Math.min(col.r, 1), Math.min(col.g, 1), Math.min(col.b, 1));
  debrisMesh.setColorAt(i, tmpC);
  debrisMesh.instanceColor.needsUpdate = true;
}
function updateDebris(dt) {
  for (let i = 0; i < MAXD; i++) {
    const d = deb[i];
    if (!d.on) continue;
    d.life -= dt;
    if (d.life <= 0) { d.on = false; debrisMesh.setMatrixAt(i, ZERO); continue; }
    if (!d.rest) {
      d.v.y -= 22 * dt;
      d.p.addScaledVector(d.v, dt);
      d.r.x += d.v.z * dt; d.r.z -= d.v.x * dt;
      const floor = d.s / 2;
      if (d.p.y < floor) {
        d.p.y = floor; d.v.y *= -.32; d.v.x *= .65; d.v.z *= .65;
        if (Math.abs(d.v.y) < 1.2 && Math.abs(d.v.x) + Math.abs(d.v.z) < 1.4) d.rest = true;
      }
    }
    dummy.position.copy(d.p); dummy.rotation.copy(d.r); dummy.scale.setScalar(d.s * Math.min(1, d.life)); dummy.updateMatrix();
    debrisMesh.setMatrixAt(i, dummy.matrix);
  }
  debrisMesh.instanceMatrix.needsUpdate = true;
}
function particleSystem(max, additive) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max);
  const attr = (n, a, k) => g.setAttribute(n, new THREE.BufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage));
  attr('position', pos, 3); attr('col', col, 3); attr('size', size, 1); attr('alpha', alpha, 1);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { scale: { value: innerHeight * pixelRatio / 2 } },
    vertexShader: `attribute float size,alpha; attribute vec3 col; uniform float scale; varying vec3 c; varying float a;
      void main(){ c=col; a=alpha; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=min(size*scale/max(1.,-mv.z),600.); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 c; varying float a; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard; gl_FragColor=vec4(c,a*(1.-d*d)); }`
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; scene.add(pts);
  const P = Array.from({ length: max }, () => ({ life: 0 }));
  let next = 0;
  return {
    mat,
    spawn(x, y, z, vx, vy, vz, c, s, life, grav = 0, drag = 1.5) {
      const i = next; next = (next + 1) % max;
      Object.assign(P[i], { x, y, z, vx, vy, vz, s, life, max: life, grav, drag });
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    },
    update(dt) {
      for (let i = 0; i < max; i++) {
        const p = P[i];
        if (p.life <= 0) { alpha[i] = 0; size[i] = 0; continue; }
        p.life -= dt;
        const k = Math.max(0, 1 - p.drag * dt);
        p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const f = Math.max(0, p.life / p.max);
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        size[i] = p.s * (additive ? .4 + f * .6 : 1.6 - f * .8);
        alpha[i] = f * (additive ? 1 : .6);
      }
      for (const n in g.attributes) g.attributes[n].needsUpdate = true;
    },
    clear() { P.forEach(p => p.life = 0); }
  };
}
const fire = particleSystem(2600, true);
const smoke = particleSystem(1800, false);

const flashes = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffa040, 0, 45, 1.6); scene.add(l); return l; });
let flashN = 0;
function flash(p, power, color = 0xffa040) {
  const l = flashes[flashN = (flashN + 1) % 4];
  l.position.copy(p); l.position.y += 1.5; l.color.set(color); l.intensity = power;
}
const rings = [];
function ring(p, r) {
  const m = new THREE.Mesh(new THREE.RingGeometry(.85, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffe0b0, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.copy(p);
  scene.add(m); rings.push({ m, t: 0, r });
}
const tracers = [];
function tracer(a, b, color = 0xffe08a, width = .05) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(cube, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.5), transparent: true }));
  m.position.copy(a).lerp(b, .5); m.lookAt(b); m.scale.set(width, width, len);
  scene.add(m); tracers.push({ m, t: .09 });
}
let shakeAmt = 0;
function shake(a, p) {
  const d = p ? camera.position.distanceTo(p) : 0;
  shakeAmt = Math.min(1.4, shakeAmt + a * clamp(1.3 - d / 90, .2, 1));
}

/* ---------------- damage ---------------- */
let frozenBurst = 0;
function damage(p, radius, opt = {}) {
  if (!W) return;
  const R = Math.ceil(radius * 1.4);
  const cx = Math.floor(p.x), cy = Math.floor(p.y), cz = Math.floor(p.z);
  const hits = [], scorch = [];
  let ice = null;
  for (let x = cx - R; x <= cx + R; x++) for (let y = Math.max(0, cy - R); y <= cy + R; y++) for (let z = cz - R; z <= cz + R; z++) {
    const i = at(x, y, z);
    if (i < 0) continue;
    const d = Math.hypot(x + .5 - p.x, y + .5 - p.y, z + .5 - p.z);
    if (d <= radius) { hits.push(i); if (W.vox[i].frozen) ice = W.vox[i]; }
    else if (d <= radius * 1.35 && radius > 2) scorch.push(i);
  }
  const chance = Math.min(1, 170 / Math.max(1, hits.length));
  for (const i of hits) {
    const v = W.vox[i];
    tmpV.set(v.x + .5 - p.x, v.y + .5 - p.y, v.z + .5 - p.z).normalize().multiplyScalar(rnd(13, 4) * (opt.force || 1));
    tmpV.y += rnd(7, 2);
    breakVoxel(i, tmpV.clone(), chance);
  }
  for (const i of scorch) { const v = W.vox[i]; if (!v.glow && !v.frozen) tint(v, v.r * .45, v.g * .42, v.b * .4); }
  if (hits.length && !opt.quiet) sfx.crunch();
  if (ice) shatterIce(p, Math.max(7, radius * 2));
}
function shatterIce(p, r) {
  const hits = W.vox.map((v, i) => v.alive && v.frozen && Math.hypot(v.x - p.x, v.y - p.y, v.z - p.z) < r ? i : -1).filter(i => i >= 0);
  if (!hits.length) return;
  const chance = Math.min(1, 260 / hits.length);
  hits.forEach(i => breakVoxel(i, new V3(rnd(7, -7), rnd(9), rnd(7, -7)), chance));
  for (let i = 0; i < 60; i++) fire.spawn(p.x + rnd(3, -3), p.y + rnd(3, -3), p.z + rnd(3, -3), rnd(12, -12), rnd(10, -3), rnd(12, -12), [.5, .85, 1.4], rnd(.8, .25), rnd(1, .4), 8);
  sfx.shatter(); shake(.35, p);
}
function explode(p, radius) {
  damage(p, radius, { force: 1 + radius / 12 });
  const n = Math.round(14 + radius * 9);
  for (let i = 0; i < n; i++) {
    const dir = new V3(rnd(1, -1), rnd(1, -.6), rnd(1, -1)).normalize().multiplyScalar(rnd(radius * 4));
    fire.spawn(p.x, p.y, p.z, dir.x, dir.y, dir.z, pickOne([[2.6, 1.3, .25], [2.2, .6, .08], [3, 2.4, .9]]), rnd(radius * .95, .6), rnd(.65, .2), -2, 3);
    if (i % 2) smoke.spawn(p.x + dir.x * .1, p.y + dir.y * .1, p.z + dir.z * .1, dir.x * .5, Math.abs(dir.y) * .5 + rnd(3), dir.z * .5, pickOne([[.16, .15, .16], [.32, .29, .27], [.5, .45, .4]]), rnd(radius * 1.1, 1), rnd(2.8, 1.1), -.8, 1.6);
  }
  for (let i = 0; i < n / 2; i++) fire.spawn(p.x, p.y, p.z, rnd(28, -28), rnd(24, -4), rnd(28, -28), [3, 1.7, .5], .22, rnd(1.1, .4), 22, .6);
  flash(p, 60 * radius);
  ring(p, radius * 2.2);
  shake(radius * .11, p);
  sfx.boom(radius / 4);
  // blast wave moves loose rubble and sets off TNT
  for (const d of deb) if (d.on && d.p.distanceToSquared(p) < radius * radius * 4) { d.rest = false; d.v.addScaledVector(tmpV.copy(d.p).sub(p).normalize(), radius * 2); d.v.y += rnd(8, 3); }
  for (const t of tnts) if (!t.fuse && t.m.position.distanceTo(p) < radius + 3) t.fuse = rnd(.25, .08);
  for (let i = chunks.length - 1; i >= 0; i--) if (chunks[i] && chunks[i].mesh.position.distanceTo(p) < radius + 2) shatterChunk(i, null);
}

/* ---------------- aiming ---------------- */
function raycast(o, d, max = 220) {
  let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
  const sx = Math.sign(d.x) || 1, sy = Math.sign(d.y) || 1, sz = Math.sign(d.z) || 1;
  const dx = Math.abs(1 / (d.x || 1e-9)), dy = Math.abs(1 / (d.y || 1e-9)), dz = Math.abs(1 / (d.z || 1e-9));
  let tx = (sx > 0 ? x + 1 - o.x : o.x - x) * dx, ty = (sy > 0 ? y + 1 - o.y : o.y - y) * dy, tz = (sz > 0 ? z + 1 - o.z : o.z - z) * dz;
  let t = 0; const n = new V3();
  while (t <= max) {
    const i = at(x, y, z);
    if (i >= 0) return { i, dist: t, point: o.clone().addScaledVector(d, t + .05), normal: n };
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += dx; n.set(-sx, 0, 0); }
    else if (ty < tz) { y += sy; t = ty; ty += dy; n.set(0, -sy, 0); }
    else { z += sz; t = tz; tz += dz; n.set(0, 0, -sz); }
    if (y < 0 && sy < 0) return { i: -1, dist: t, point: o.clone().addScaledVector(d, t), normal: new V3(0, 1, 0) };
  }
  return { i: -1, dist: max, point: o.clone().addScaledVector(d, max), normal: new V3(0, 1, 0), sky: true };
}
function rayChunk(o, d) {
  let best = null;
  chunks.forEach((c, n) => {
    c.mesh.updateMatrixWorld();
    const step = Math.max(1, Math.floor(c.local.length / 150));
    for (let i = 0; i < c.local.length; i += step) {
      tmpV.copy(c.local[i]).applyMatrix4(c.mesh.matrixWorld).sub(o);
      const t = tmpV.dot(d);
      if (t > 0 && tmpV.lengthSq() - t * t < 2.2 && (!best || t < best.dist)) best = { n, dist: t, c, point: o.clone().addScaledVector(d, t) };
    }
  });
  return best;
}

/* ---------------- skins and models ---------------- */
const PALETTE = ['#ff3d2e', '#ff9f1c', '#ffd60a', '#35c759', '#22d3ee', '#3b82f6', '#8b5cf6', '#ff4fa3', '#ffffff', '#9aa0b0', '#2b2b35', '#000000'];
const skinTextures = new Map();
function pixelTexture(px) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  const x = c.getContext('2d');
  px.forEach((col, i) => { x.fillStyle = col; x.fillRect(i % 16, Math.floor(i / 16), 1, 1); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}
function skinMaterial(skin, fallback) {
  if (!skin) return new THREE.MeshStandardMaterial({ color: fallback, roughness: .5, metalness: .45 });
  const tex = pixelTexture(skin.px);
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: .7, metalness: .05 });
  if (skin.finish === 'metal') Object.assign(m, { roughness: .25, metalness: .75 });
  if (skin.finish === 'neon') { m.emissive.set(0xffffff); m.emissiveMap = tex; m.emissiveIntensity = 1.1; }
  return m;
}
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .55, metalness: .4, ...o });
const lit = (c, k = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
function part(group, w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); group.add(m); return m;
}
function tube(group, r, len, mat, x = 0, y = 0, z = 0, r2 = r) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, len, 14), mat);
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); group.add(m); return m;
}
function ratModel(bodyMat) {
  const g = new THREE.Group();
  const fur = bodyMat || std(0x6d625c, { roughness: .95, metalness: 0 }), pink = std(0xf29aa6, { metalness: 0 }), white = std(0xffffff, { metalness: 0 });
  const ball = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); g.add(m); return m; };
  ball(.5, fur, 0, .5, .1, 1, .9, 1.4);
  ball(.34, fur, 0, .66, -.7, 1, 1, 1.15);
  ball(.09, pink, 0, .6, -1.12);
  for (const s of [-1, 1]) {
    ball(.2, fur, s * .28, .98, -.6, 1, 1, .35); ball(.13, pink, s * .28, .98, -.65, 1, 1, .3);
    ball(.07, lit(0xff2010), s * .16, .77, -.99);
    for (const z of [-.3, .5]) ball(.14, pink, s * .34, .1, z, 1, .7, 1.4);
  }
  const jaw = new THREE.Group(); jaw.position.set(0, .48, -.72); g.add(jaw);
  part(jaw, .3, .09, .36, fur, 0, -.02, -.18);
  part(g, .07, .15, .05, white, -.045, .46, -1.04); part(g, .07, .15, .05, white, .045, .46, -1.04);
  const curve = new THREE.CatmullRomCurve3([new V3(0, .45, .7), new V3(.1, .2, 1.2), new V3(-.25, .25, 1.7), new V3(.1, .6, 2)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, .06, 8), pink));
  g.userData.jaw = jaw;
  return g;
}

const WEAPONS = [
  { id: 'pistol', name: 'Pistol', icon: '🔫', key: '1', cd: .22, color: 0x4a4e5c, tip: 'Quick, small holes.' },
  { id: 'shotgun', name: 'Shotgun', icon: '💥', key: '2', cd: .7, color: 0x6a4630, tip: 'Wide blast of pellets.' },
  { id: 'sniper', name: 'Sniper', icon: '🎯', key: '3', cd: 1, color: 0x3d5240, tip: 'Pierces straight through. Right-click or ALT to scope.' },
  { id: 'minigun', name: 'Minigun', icon: '🌀', key: '4', cd: .055, auto: true, color: 0x555a68, tip: 'Hold to shred.' },
  { id: 'rpg', name: 'RPG', icon: '🚀', key: '5', cd: 1.1, color: 0x5c6b35, tip: 'One big rocket.' },
  { id: 'rockets', name: 'Rocket launcher', icon: '🎆', key: '6', cd: 1.5, color: 0x39506e, tip: 'Four rockets at once.' },
  { id: 'grenade', name: 'Grenade', icon: '💣', key: '7', cd: .6, color: 0x3f6b34, tip: 'Bounces, then explodes.' },
  { id: 'tnt', name: 'TNT', icon: '🧨', key: '8', cd: .25, color: 0xc7271b, tip: 'Click to stick charges. Press E, right-click or ALT to detonate.' },
  { id: 'air', name: 'Air strike', icon: '✈️', key: '9', cd: 6, color: 0x8a8f9c, tip: 'Mark a spot. Bombs rain down.' },
  { id: 'nuke', name: 'Mini nuke', icon: '☢️', key: '0', cd: 18, color: 0xb9a21c, tip: 'Huge. Long reload.' },
  { id: 'sword', name: 'Block sword', icon: '🗡️', key: 'z', cd: 1.1, custom: true, color: 0x9b5cff, tip: 'Slices whatever you aim at in half.' },
  { id: 'freeze', name: 'Freeze coil', icon: '❄️', key: 'x', cd: .06, auto: true, custom: true, color: 0x1c7fa8, tip: 'Hold to freeze. Then shoot the ice to shatter it.' },
  { id: 'rat', name: 'Hungry rat', icon: '🐀', key: 'v', cd: 3, custom: true, color: 0x6d625c, tip: 'Aim at something. The rat eats all of it.' }
];

function weaponModel(id) {
  const g = new THREE.Group();
  const w = WEAPONS.find(w => w.id === id), skin = save.skins[id];
  const body = skinMaterial(skin, w.color), dark = std(0x1c1d24), steel = std(0xaab0c0, { metalness: .8, roughness: .25 });
  if (id === 'pistol') { part(g, .11, .13, .5, body); part(g, .1, .26, .13, dark, 0, -.17, .16).rotation.x = .25; tube(g, .032, .12, steel, 0, .02, -.3); }
  if (id === 'shotgun') { part(g, .14, .15, .4, body, 0, 0, .1); tube(g, .045, .75, steel, -.04, .04, -.45); tube(g, .045, .75, steel, .05, .04, -.45); part(g, .13, .09, .26, body, 0, -.07, -.4); part(g, .11, .14, .36, body, 0, -.08, .42).rotation.x = .2; }
  if (id === 'sniper') { part(g, .11, .14, .6, body); tube(g, .028, .8, steel, 0, .02, -.68); tube(g, .06, .36, dark, 0, .15, -.05); tube(g, .075, .06, body, 0, .15, -.24); part(g, .1, .16, .3, body, 0, -.05, .42); part(g, .07, .18, .1, dark, 0, -.15, .08); }
  if (id === 'minigun') { const barrels = new THREE.Group(); for (let i = 0; i < 6; i++) tube(barrels, .028, .7, steel, Math.cos(i / 6 * Math.PI * 2) * .09, Math.sin(i / 6 * Math.PI * 2) * .09, -.35); tube(barrels, .13, .05, dark, 0, 0, -.6); g.add(barrels); g.userData.spin = barrels; part(g, .3, .3, .42, body, 0, 0, .18); part(g, .16, .22, .22, dark, -.22, -.1, .14); part(g, .07, .1, .26, dark, 0, .23, .18); }
  if (id === 'rpg') { tube(g, .085, .95, body, 0, 0, -.1); tube(g, .12, .16, dark, 0, 0, .42, .09); tube(g, .001, .26, std(0x6b7a3a), 0, 0, -.83, .14); tube(g, .14, .12, std(0x6b7a3a), 0, 0, -.65, .085); part(g, .06, .2, .08, dark, 0, -.15, 0); part(g, .06, .2, .08, dark, 0, -.15, -.3); }
  if (id === 'rockets') { part(g, .36, .36, .7, body, 0, 0, -.1); for (const x of [-.09, .09]) for (const y of [-.09, .09]) { tube(g, .062, .05, dark, x, y, -.47); tube(g, .001, .1, lit(0xff5030, 1.4), x, y, -.5, .04); } part(g, .08, .2, .1, dark, 0, -.26, .06); }
  if (id === 'grenade') { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(.14, 1), body); m.scale.y = 1.2; g.add(m); part(g, .09, .07, .09, steel, 0, .19, 0); part(g, .03, .14, .03, steel, .07, .17, 0); }
  if (id === 'tnt') { for (const x of [-.11, 0, .11]) { const s = tube(g, .055, .38, body, x, 0, 0); s.rotation.set(0, 0, 0); } part(g, .36, .07, .13, dark); part(g, .012, .14, .012, lit(0xffc040), 0, .26, 0); }
  if (id === 'air') { part(g, .22, .14, .3, body); part(g, .16, .01, .2, lit(0x40ff90, 1.2), 0, .08, 0); tube(g, .012, .3, steel, .08, .1, -.2); part(g, .04, .04, .04, lit(0xff3030), -.06, .1, -.1); }
  if (id === 'nuke') { tube(g, .1, .7, dark, 0, 0, 0); const n = new THREE.Mesh(new THREE.SphereGeometry(.19, 20, 14), body); n.position.z = -.45; n.scale.z = 1.3; g.add(n); tube(g, .195, .04, dark, 0, 0, -.45); part(g, .36, .02, .14, body, 0, 0, -.2); part(g, .02, .36, .14, body, 0, 0, -.2); part(g, .07, .2, .09, dark, 0, -.18, .1); }
  if (id === 'sword') {
    const blade = new THREE.Group(), edge = lit(0xc9a0ff, 1.5);
    for (let i = 0; i < 13; i++) { part(blade, .09, .09, .09, body, 0, .2 + i * .09, 0); if (i < 12) { part(blade, .09, .09, .07, edge, -.09, .2 + i * .09, 0); part(blade, .09, .09, .07, edge, .09, .2 + i * .09, 0); } }
    part(blade, .09, .09, .07, edge, 0, 1.37, 0); part(blade, .46, .09, .12, std(0xffc93c, { metalness: .8 }), 0, .11, 0); part(blade, .08, .24, .08, dark, 0, -.06, 0); part(blade, .12, .09, .12, std(0xffc93c), 0, -.21, 0);
    g.add(blade); g.userData.blade = blade;
  }
  if (id === 'freeze') { tube(g, .08, .4, body, 0, 0, .1); tube(g, .03, .55, steel, 0, 0, -.35); for (let i = 0; i < 5; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(.1 - i * .008, .018, 8, 22), lit(0x50d8ff, 1.3)); t.position.z = -.14 - i * .11; g.add(t); } const o = new THREE.Mesh(new THREE.IcosahedronGeometry(.06, 1), lit(0xa0f0ff)); o.position.z = -.66; g.add(o); part(g, .07, .2, .09, dark, 0, -.15, .16); }
  if (id === 'rat') { const r = ratModel(skin ? body : null); r.scale.setScalar(.24); r.position.y = -.1; g.add(r); }
  return g;
}

function characterModel() {
  const g = new THREE.Group();
  const skin = save.skins.hero;
  const hoodie = skinMaterial(skin, 0x8a1c2c);
  if (!skin) Object.assign(hoodie, { roughness: .9, metalness: 0 });
  const flesh = std(0xd9a074, { metalness: 0, roughness: .8 }), pants = std(0x232433, { metalness: 0 }), black = std(0x0a0508, { metalness: 0 }), white = std(0xffffff, { metalness: 0 });
  for (const s of [-1, 1]) { part(g, .42, 1.1, .45, pants, s * .24, .65, 0); part(g, .46, .22, .66, black, s * .24, .11, .08); }
  const torso = new THREE.Group(); torso.position.y = 1.2; g.add(torso);
  part(torso, 1.05, 1.15, .6, hoodie, 0, .58, 0);
  const arms = [-1, 1].map(s => {
    const a = new THREE.Group(); a.position.set(s * .68, 1.05, 0); torso.add(a);
    part(a, .3, .95, .34, hoodie, 0, -.42, 0); part(a, .27, .25, .3, flesh, 0, -1, 0);
    a.rotation.z = s * .12; return a;
  });
  const head = new THREE.Group(); head.position.y = 1.2; torso.add(head);
  part(head, .74, .74, .68, flesh, 0, .42, 0);
  part(head, .9, .2, .84, hoodie, 0, .89, -.02); part(head, .9, .9, .18, hoodie, 0, .44, -.42);
  for (const s of [-1, 1]) {
    part(head, .12, .9, .72, hoodie, s * .43, .44, -.05);
    part(head, .15, .07, .04, lit(0xff2a10, 3), s * .18, .52, .35);
    part(head, .26, .07, .07, black, s * .19, .64, .36).rotation.z = s * .38;
  }
  const mouth = new THREE.Group(); mouth.position.set(0, .24, .35); head.add(mouth);
  part(mouth, .4, .2, .03, black);
  part(mouth, .36, .045, .04, white, 0, .075, .005); part(mouth, .28, .03, .04, white, 0, -.082, .005);
  mouth.scale.y = .35;
  g.traverse(o => o.castShadow = true);
  g.userData = { torso, head, mouth, arms };
  return g;
}

/* ---------------- view model (weapon in hand) ---------------- */
const vmScene = new THREE.Scene();
const vmCam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .02, 10);
vmScene.add(new THREE.HemisphereLight(0xdfe8ff, 0x50402f, 1.8));
const vmSun = new THREE.DirectionalLight(0xfff0dd, 2); vmSun.position.set(-1, 2, 1); vmScene.add(vmSun);
const vmHolder = new THREE.Group(); vmScene.add(vmHolder);
const muzzle = new THREE.Mesh(new THREE.IcosahedronGeometry(.09, 0), lit(0xffc860, 3));
muzzle.visible = false; vmScene.add(muzzle);
let vm = null, recoil = 0, swing = 0;

/* ---------------- game state ---------------- */
let state = 'menu', cur = 0, cooldown = {}, firing = false, spin = 0, elapsed = 0, winTimer = 0, won = false, scoped = false;
const player = { pos: new V3(0, 8, 46), yaw: 0, pitch: 0, vel: new V3() };
const keys = {};
const cursor = new THREE.Vector2();
const projectiles = [], tnts = [], rats = [], strikes = [], freezeQueue = [];
let slash = null;

function selectWeapon(n) {
  cur = (n + WEAPONS.length) % WEAPONS.length;
  const w = WEAPONS[cur];
  [...$('hot').children].forEach((b, i) => b.classList.toggle('sel', i === cur));
  $('hot').children[cur]?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  vmHolder.clear(); vm = weaponModel(w.id); vmHolder.add(vm);
  scoped = false; recoil = .5; swing = 0;
  $('tip').textContent = `${w.name}: ${w.tip}  ·  WASD move · Space/C up/down · ${document.pointerLockElement ? 'mouse looks, Esc frees it' : 'right-drag or arrows look'}`;
}
WEAPONS.forEach((w, i) => {
  const b = document.createElement('button');
  b.className = 'w' + (w.custom ? ' custom' : '');
  b.innerHTML = `<i>${w.icon}</i>${w.name}`;
  b.onclick = e => { e.stopPropagation(); selectWeapon(i); b.blur(); };
  $('hot').appendChild(b);
});

let toastT = 0;
function toast(text, time = 1.6) { $('toast').textContent = text; $('toast').style.opacity = 1; toastT = time; }

function clearFx() {
  for (const list of [projectiles, tnts, rats]) { list.forEach(o => scene.remove(o.m)); list.length = 0; }
  chunks.forEach(c => { scene.remove(c.mesh); c.mesh.dispose(); }); chunks.length = 0;
  rings.forEach(r => scene.remove(r.m)); rings.length = 0;
  tracers.forEach(r => scene.remove(r.m)); tracers.length = 0;
  strikes.length = 0; freezeQueue.length = 0;
  deb.forEach((d, i) => { d.on = false; debrisMesh.setMatrixAt(i, ZERO); });
  debrisMesh.instanceMatrix.needsUpdate = true;
  fire.clear(); smoke.clear(); flashes.forEach(l => l.intensity = 0);
  shakeAmt = 0; slash = null;
}

/* ---------------- firing ---------------- */
function aimRay() {
  camera.updateMatrixWorld();
  const rc = new THREE.Raycaster();
  rc.setFromCamera(document.pointerLockElement || isTouch ? new THREE.Vector2() : cursor, camera);
  return rc.ray;
}
function muzzlePos() {
  return new V3(.3, -.25, -.9).applyQuaternion(camera.quaternion).add(camera.position);
}
function hitscan(ray, dir, radius, pierce = 0) {
  const ch = rayChunk(ray.origin, dir);
  let h = raycast(ray.origin, dir);
  if (ch && ch.dist < h.dist) {
    if (ch.c.frozen || pierce) shatterChunk(ch.n, null);
    return ch.point;
  }
  const first = h.point.clone();
  for (let k = 0; k <= pierce; k++) {
    if (h.sky) break;
    const p = h.point;
    damage(p, radius);
    for (let i = 0; i < 5; i++) fire.spawn(p.x, p.y, p.z, rnd(9, -9), rnd(9, -2), rnd(9, -9), [2.5, 1.5, .4], .22, rnd(.35, .1), 16);
    smoke.spawn(p.x, p.y, p.z, rnd(1, -1), rnd(2), rnd(1, -1), [.6, .55, .5], rnd(1.6, .8), .9);
    if (k === pierce) break;
    h = raycast(p, dir, 80);
  }
  return first;
}
function projectile(type, mesh, pos, vel, extra) {
  mesh.position.copy(pos); scene.add(mesh);
  projectiles.push({ type, m: mesh, vel, life: 7, t: 0, ...extra });
}
function rocketMesh(k = 1) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.ConeGeometry(.22 * k, 1 * k, 10), std(0x8a9460)); b.rotation.x = Math.PI / 2; g.add(b);
  part(g, .25 * k, .25 * k, .25 * k, lit(0xffa030, 3), 0, 0, -.55 * k);
  return g;
}
function fireWeapon() {
  const w = WEAPONS[cur];
  if ((cooldown[w.id] || 0) > 0 || won) return;
  const ray = aimRay(), dir = ray.direction.clone(), mz = muzzlePos();
  const target = raycast(ray.origin, dir);
  cooldown[w.id] = w.cd;
  if (w.id === 'pistol') { tracer(mz, hitscan(ray, dir, 1.45)); sfx.pistol(); recoil = .6; }
  if (w.id === 'shotgun') {
    for (let i = 0; i < 11; i++) {
      const d = dir.clone().add(new V3(rnd(.07, -.07), rnd(.07, -.07), rnd(.07, -.07))).normalize();
      tracer(mz, hitscan({ origin: ray.origin }, d, 1.15), 0xffc060, .03);
    }
    sfx.shotgun(); recoil = 1.2; shake(.18);
  }
  if (w.id === 'sniper') { tracer(mz, hitscan(ray, dir, 1.8, 9), 0x9fffd0, .09); sfx.sniper(); recoil = 1.3; shake(.2); }
  if (w.id === 'minigun') {
    if (spin < .8) { cooldown[w.id] = .03; return; }
    const d = dir.clone().add(new V3(rnd(.018, -.018), rnd(.018, -.018), rnd(.018, -.018))).normalize();
    tracer(mz, hitscan(ray, d, 1.15), 0xffd070, .035); sfx.minigun(); recoil = .35; shake(.035);
  }
  if (w.id === 'rpg') { const aim = target.point.clone().sub(mz).normalize(); projectile('rpg', rocketMesh(1.2), mz, aim.multiplyScalar(48), { radius: 5.5 }); sfx.rocket(); recoil = 1.4; }
  if (w.id === 'rockets') {
    for (let i = 0; i < 4; i++) {
      const goal = target.point.clone().add(new V3(rnd(5, -5), rnd(4, -3), rnd(5, -5)));
      const v = goal.clone().sub(mz).normalize().add(new V3((i % 2 ? .35 : -.35), (i < 2 ? .3 : -.05), 0).applyQuaternion(camera.quaternion)).normalize().multiplyScalar(30);
      projectile('homing', rocketMesh(.75), mz, v, { radius: 3.6, goal });
    }
    sfx.rocket(); recoil = 1.2;
  }
  if (w.id === 'grenade') { const m = weaponModel('grenade'); m.scale.setScalar(1.8); projectile('grenade', m, mz, dir.clone().multiplyScalar(30).add(new V3(0, 6, 0)), { radius: 5, life: 2.2 }); sfx.throw(); recoil = 1; }
  if (w.id === 'tnt') {
    if (target.sky) { cooldown.tnt = 0; return; }
    const m = weaponModel('tnt'); m.scale.setScalar(2.4);
    const p = ray.origin.clone().addScaledVector(dir, target.dist).addScaledVector(target.normal, .55);
    m.position.copy(p); scene.add(m); tnts.push({ m, fuse: 0, vy: 0 });
    sfx.place(); recoil = .7; toast(`${tnts.length} TNT placed. Press E to detonate`, 1.2);
  }
  if (w.id === 'air') {
    if (target.sky) { cooldown.air = 0; toast('Aim at the ground or a building'); return; }
    const along = new V3(dir.x, 0, dir.z).normalize();
    for (let i = 0; i < 8; i++) strikes.push({ t: .7 + i * .16, p: target.point.clone().addScaledVector(along, (i - 3.5) * 4).add(new V3(rnd(3, -3), 0, rnd(3, -3))) });
    ring(target.point, 6); sfx.beep(); toast('AIR STRIKE INCOMING');
  }
  if (w.id === 'nuke') {
    const m = weaponModel('nuke'); m.scale.setScalar(2.2);
    projectile('nuke', m, mz, target.point.clone().sub(mz).normalize().multiplyScalar(26), { radius: 12.5 });
    sfx.rocket(); recoil = 1.6;
  }
  if (w.id === 'sword') {
    swing = .5; sfx.sword();
    if (target.i < 0) return;
    cutInHalf(W.vox[target.i], target.point);
  }
  if (w.id === 'freeze') {
    const ch = rayChunk(ray.origin, dir);
    let p = target.point;
    if (ch && ch.dist < target.dist) { freezeChunk(ch.c); p = ch.point; }
    else if (target.i >= 0) queueFreeze(W.vox[target.i].sid, p);
    tracer(mz, p, 0x60e0ff, .07);
    tracer(mz.clone().add(new V3(rnd(.15, -.15), rnd(.15, -.15), rnd(.15, -.15))), p.clone().add(new V3(rnd(.6, -.6), rnd(.6, -.6), rnd(.6, -.6))), 0xa0f0ff, .02);
    for (let i = 0; i < 4; i++) fire.spawn(p.x, p.y, p.z, rnd(5, -5), rnd(5, -3), rnd(5, -5), [.4, .8, 1.3], rnd(.7, .2), rnd(.6, .2), 3);
    for (const d of deb) if (d.on && d.p.distanceToSquared(p) < 9) { d.rest = true; d.life = 5; }
    sfx.freeze();
  }
  if (w.id === 'rat') {
    if (target.i < 0) { cooldown.rat = 0; toast('Aim at something tasty'); return; }
    if (rats.length >= 3) { toast('Three rats is plenty'); return; }
    const m = ratModel(save.skins.rat ? skinMaterial(save.skins.rat, 0x6d625c) : null);
    m.position.copy(mz); scene.add(m);
    rats.push({ m, sid: W.vox[target.i].sid, from: mz.clone(), aim: target.point.clone(), t: 0, bite: 0, eaten: 0, list: null, done: 0 });
    sfx.squeak(); recoil = 1;
  }
}
function detonate() {
  if (!tnts.length) return;
  sfx.beep();
  tnts.forEach((t, i) => t.fuse = .15 + i * .09);
}
function cutInHalf(v, point) {
  const ids = W.bySid.get(v.sid).filter(i => W.vox[i].alive);
  if (!ids.length) return;
  let lo = 99, hi = 0;
  ids.forEach(i => { lo = Math.min(lo, W.vox[i].y); hi = Math.max(hi, W.vox[i].y); });
  const side = Math.random() < .5 ? -1 : 1;
  const right = new V3(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
  const flat = hi - lo < 2;
  const n = flat ? right.clone() : right.clone().multiplyScalar(.3 * side).add(new V3(0, 1, 0)).normalize();
  const p = point.clone();
  if (!flat) p.y = clamp(p.y, Math.min(2.4, hi), Math.max(2.4, hi - 1));
  const gone = ids.filter(i => { const a = W.vox[i]; return Math.abs((a.x + .5 - p.x) * n.x + (a.y + .5 - p.y) * n.y + (a.z + .5 - p.z) * n.z) < .85; });
  const downhill = flat ? right : right.clone().multiplyScalar(side).normalize();
  slash = { dir: downhill, time: performance.now() };
  gone.forEach(i => { const a = W.vox[i]; breakVoxel(i, new V3(rnd(4, -4), rnd(4), rnd(4, -4)), .3); fire.spawn(a.x + .5, a.y + .5, a.z + .5, rnd(3, -3), rnd(2, -1), rnd(3, -3), [2.2, 1.2, 3], rnd(1.4, .7), rnd(.9, .4), 0); });
  const tan = new V3().crossVectors(n, new V3().crossVectors(right, n)).normalize();
  tracer(p.clone().addScaledVector(tan, -16), p.clone().addScaledVector(tan, 16), 0xc080ff, .22);
  flash(p, 250, 0xa050ff); shake(.4, p);
  collapseCheck();
}
function queueFreeze(sid, p) {
  if (freezeQueue.some(q => q.sid === sid)) return;
  const ids = W.bySid.get(sid).filter(i => W.vox[i].alive && !W.vox[i].frozen);
  if (!ids.length) return;
  const d = i => (W.vox[i].x - p.x) ** 2 + (W.vox[i].y - p.y) ** 2 + (W.vox[i].z - p.z) ** 2;
  ids.sort((a, b) => d(b) - d(a));
  freezeQueue.push({ sid, ids });
}
function freezeChunk(c) {
  if (c.frozen) return;
  c.frozen = true;
  c.data.forEach((v, i) => { v.frozen = true; c.mesh.setColorAt(i, tmpC.setRGB(.5, .8, 1)); });
  c.mesh.instanceColor.needsUpdate = true;
  toast('FROZEN IN MID-AIR');
}

/* ---------------- per-frame simulation ---------------- */
function updateWeaponsWorld(dt) {
  for (let n = freezeQueue.length - 1; n >= 0; n--) {
    const q = freezeQueue[n];
    let count = Math.max(6, Math.ceil(420 * dt));
    while (count-- > 0 && q.ids.length) {
      const v = W.vox[q.ids.pop()];
      if (!v.alive) continue;
      v.frozen = true;
      const k = rnd(1.15, .85), g = v.glow ? 1.5 : 1;
      tint(v, .42 * k * g, .72 * k * g, 1 * k * g);
    }
    if (!q.ids.length) freezeQueue.splice(n, 1);
  }
  for (let n = projectiles.length - 1; n >= 0; n--) {
    const p = projectiles[n], pos = p.m.position;
    p.t += dt; p.life -= dt;
    if (p.type === 'homing') {
      const want = tmpV.copy(p.goal).sub(pos);
      if (p.t > .12) p.vel.lerp(want.normalize().multiplyScalar(52), Math.min(1, dt * (2 + p.t * 9)));
    }
    if (p.type === 'grenade') p.vel.y -= 25 * dt;
    if (p.type === 'bomb') p.vel.y -= 30 * dt;
    let hit = false;
    const steps = Math.max(1, Math.ceil(p.vel.length() * dt / .5));
    for (let s = 0; s < steps && !hit; s++) {
      const prev = pos.clone();
      pos.addScaledVector(p.vel, dt / steps);
      const solid = pos.y < .2 || at(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)) >= 0;
      if (!solid) continue;
      if (p.type === 'grenade') {
        const fy = prev.y < .2 || pos.y < .2 || at(Math.floor(prev.x), Math.floor(pos.y), Math.floor(prev.z)) >= 0;
        const fx = at(Math.floor(pos.x), Math.floor(prev.y), Math.floor(prev.z)) >= 0;
        pos.copy(prev);
        if (fy) p.vel.y *= -.45; else if (fx) p.vel.x *= -.45; else p.vel.z *= -.45;
        p.vel.multiplyScalar(.8);
        break;
      }
      hit = true;
    }
    if (p.type === 'grenade') { p.m.rotation.x += dt * 7; p.m.rotation.z += dt * 4; }
    else {
      p.m.lookAt(tmpV.copy(pos).add(p.vel));
      smoke.spawn(pos.x, pos.y, pos.z, rnd(1, -1), rnd(1, -1), rnd(1, -1), [.75, .72, .7], p.type === 'nuke' ? 2.2 : .9, .8);
      fire.spawn(pos.x, pos.y, pos.z, rnd(1, -1), rnd(1, -1), rnd(1, -1), [2.4, 1.1, .2], .8, .15);
    }
    if (p.type === 'homing' && pos.distanceTo(p.goal) < 1.2) hit = true;
    if (hit || p.life <= 0) {
      scene.remove(p.m); projectiles.splice(n, 1);
      if (p.type === 'nuke') nukeBlast(pos.clone(), p.radius);
      else if (hit || p.type === 'grenade') explode(pos.clone(), p.radius);
    }
  }
  for (let n = strikes.length - 1; n >= 0; n--) {
    const s = strikes[n];
    s.t -= dt;
    if (s.t > 0) continue;
    strikes.splice(n, 1);
    projectile('bomb', rocketMesh(1.4), new V3(s.p.x, 56, s.p.z), new V3(0, -30, 0), { radius: 5.2 });
  }
  for (let n = tnts.length - 1; n >= 0; n--) {
    const t = tnts[n], p = t.m.position;
    // unsupported charges fall
    const held = p.y <= .7 || [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].some(([x, y, z]) => at(Math.floor(p.x + x * .7), Math.floor(p.y + y * .7), Math.floor(p.z + z * .7)) >= 0);
    if (!held) { t.vy -= 22 * dt; p.y = Math.max(.6, p.y + t.vy * dt); } else t.vy = 0;
    if (t.fuse > 0) {
      t.fuse -= dt;
      if (t.fuse <= 0) { scene.remove(t.m); tnts.splice(n, 1); explode(p.clone(), 6); }
    }
  }
  updateRats(dt);
}
function nukeBlast(p, r) {
  explode(p, r);
  flash(p, 3000, 0xfff0c0);
  shake(1.4);
  for (let i = 0; i < 160; i++) {
    const a = rnd(Math.PI * 2), top = i > 80;
    const rad = top ? rnd(9) : rnd(2.5);
    smoke.spawn(p.x + Math.cos(a) * rad, p.y + (top ? rnd(6, 1) : rnd(3)), p.z + Math.sin(a) * rad, Math.cos(a) * (top ? 5 : 1), top ? rnd(17, 12) : rnd(13, 3), Math.sin(a) * (top ? 5 : 1), pickOne([[.45, .3, .2], [.25, .2, .18], [.7, .45, .25]]), rnd(9, 4), rnd(4.5, 2.5), 0, .9);
    if (i % 2) fire.spawn(p.x + Math.cos(a) * rad * .6, p.y + rnd(4), p.z + Math.sin(a) * rad * .6, Math.cos(a) * 3, rnd(14, 6), Math.sin(a) * 3, [2.6, 1.1, .2], rnd(6, 2), rnd(1.6, .7), 0, .9);
  }
  sfx.boom(5); setTimeout(() => sfx.boom(4), 250);
}
function updateRats(dt) {
  for (let n = rats.length - 1; n >= 0; n--) {
    const r = rats[n], m = r.m;
    r.t += dt;
    const size = Math.min(5.5, 1.8 + r.eaten / 180);
    m.userData.jaw.rotation.x = .1 + Math.abs(Math.sin(r.t * 16)) * .7;
    if (r.done) {
      r.done += dt;
      m.scale.setScalar(Math.max(0, size * (1.25 - r.done * .5)));
      if (r.done > 2.4) { scene.remove(m); rats.splice(n, 1); }
      continue;
    }
    if (r.t < .6) {                                   // leap at the target
      const k = r.t / .6;
      m.position.lerpVectors(r.from, r.aim, k); m.position.y += Math.sin(k * Math.PI) * 6;
      m.scale.setScalar(.4 + k * 1.4);
      m.lookAt(r.from.x, m.position.y, r.from.z);
      continue;
    }
    if (!r.list) {
      const d = i => (W.vox[i].x - r.aim.x) ** 2 + (W.vox[i].y - r.aim.y) ** 2 + (W.vox[i].z - r.aim.z) ** 2;
      r.list = W.bySid.get(r.sid).filter(i => W.vox[i].alive).sort((a, b) => d(b) - d(a));
      r.total = r.list.length;
    }
    r.bite -= dt;
    if (r.bite <= 0) {
      r.bite = .09;
      let count = Math.ceil(Math.max(5, r.total / 34)), last = null;
      while (count > 0 && r.list.length) {
        const i = r.list.pop(), v = W.vox[i];
        if (!v.alive) continue;
        takeVoxel(i); last = v; count--; r.eaten++;
        if (Math.random() < .25) spawnDebris(v.x + .5, v.y + .5, v.z + .5, v, new V3(rnd(5, -5), rnd(6), rnd(5, -5)), v.frozen);
      }
      if (last) { r.goal = new V3(last.x + .5, last.y + .5, last.z + .5); if (Math.random() < .6) sfx.chomp(); }
      if (!r.list.length) { r.done = .01; sfx.burp(); toast('BURP'); }
    }
    if (r.goal) {
      const to = tmpV.copy(r.goal); to.y = Math.max(0, to.y - size * .35);
      if (to.distanceToSquared(m.position) > .4) { const old = m.position.clone(); m.position.lerp(to, Math.min(1, dt * 7)); if (Math.hypot(old.x - m.position.x, old.z - m.position.z) > .02) m.lookAt(old.x, m.position.y, old.z); }
    }
    m.scale.setScalar(size * (1 + Math.sin(r.t * 18) * .05));
  }
}

/* ---------------- progress and winning ---------------- */
const GOAL = .93;
function updateProgress(dt) {
  const frac = W.gone / W.total, shown = Math.min(100, Math.floor(frac / GOAL * 100));
  $('ptext').textContent = `${W.map.name} · ${shown}% destroyed · ● ${W.map.coins}+ coins at 100%`;
  $('fill').style.width = shown + '%';
  if (!won && frac >= GOAL) {
    won = true; winTimer = 3.2; firing = false;
    toast('TOTAL DESTRUCTION!', 3);
    const left = W.vox.filter(v => v.alive);
    for (let i = 0; i < 9 && left.length; i++) { const v = pickOne(left); setTimeout(() => { if (state === 'play') explode(new V3(v.x, v.y, v.z), 7); }, i * 170); }
  }
  if (won && (winTimer -= dt) <= 0) {
    W.vox.forEach((v, i) => { if (v.alive) breakVoxel(i, new V3(rnd(6, -6), rnd(8), rnd(6, -6)), .4); });
    startCutscene();
  }
}

/* ---------------- cutscene ---------------- */
let cine = null;
function startCutscene() {
  state = 'cine';
  const reward = W.map.coins + Math.max(0, Math.round((420 - elapsed) * 1.2));
  save.coins += reward; save.cleared[W.map.id] = true; persist();
  document.exitPointerLock?.();
  $('hud').classList.remove('on'); $('scope').style.display = 'none'; camera.fov = 50; camera.updateProjectionMatrix();
  const hero = characterModel(), group = new THREE.Group();
  hero.scale.setScalar(1.5);
  for (let i = 0; i < 260; i++) {       // rubble mound to stand on
    const a = rnd(Math.PI * 2), r = Math.sqrt(Math.random()) * 8;
    const m = new THREE.Mesh(cube, std(pickOne([0x55505a, 0x77695c, 0x8a4a38, 0x33303a]), { metalness: 0, roughness: .95 }));
    const s = rnd(1.5, .5); m.scale.setScalar(s); m.position.set(Math.cos(a) * r, rnd(Math.max(.1, 2.2 - r * .32)), Math.sin(a) * r); m.rotation.set(rnd(3), rnd(3), rnd(3)); m.castShadow = true; group.add(m);
  }
  part(group, 3, 2.9, 2.4, std(0x35313c, { metalness: 0 }), 0, 1.45, 0);
  hero.position.y = 2.9; group.add(hero);
  const ruins = new THREE.InstancedMesh(cube, new THREE.MeshStandardMaterial({ roughness: .95 }), 1800);
  ruins.castShadow = ruins.receiveShadow = true;
  for (let i = 0; i < 1800; i++) {      // what is left of the place
    const v = pickOne(W.vox), sc = rnd(1.3, .4);
    const x = v.x + rnd(3, -3), z = v.z + rnd(3, -3), clear = Math.hypot(x, z) > 9 && !(Math.abs(x) < 7 && z > 0 && z < 24);
    dummy.position.set(x, rnd(.9, .1), z); dummy.rotation.set(rnd(3), rnd(3), rnd(3)); dummy.scale.setScalar(clear ? sc : 0); dummy.updateMatrix();
    ruins.setMatrixAt(i, dummy.matrix);
    ruins.setColorAt(i, tmpC.set(v.color).multiplyScalar(.55));
  }
  group.add(ruins);
  skyMat.uniforms.top.value.set(0x12040a); skyMat.uniforms.mid.value.set(0xa8301a); skyMat.uniforms.sunCol.value.set(0xff6020);
  scene.fog.color.set(0x5a1a14); sun.color.set(0xff9060); sun.intensity = 1.5;
  const red = new THREE.PointLight(0xff2a10, 20, 22, 1.5); red.position.set(0, 3.6, 4); group.add(red);
  const rim = new THREE.PointLight(0x5060ff, 60, 22, 1.5); rim.position.set(-4, 9, -3); group.add(rim);
  scene.add(group);
  cine = { t: 0, hero, group, reward, laughed: false, ha: 0 };
  show('cine');
}
function updateCutscene(dt) {
  const c = cine;
  c.t += dt;
  const u = c.hero.userData, t = c.t;
  if (Math.random() < .7) { const a = rnd(Math.PI * 2), r = rnd(34, 11); fire.spawn(Math.cos(a) * r, rnd(1.5), Math.sin(a) * r, rnd(1, -1), rnd(6, 2), rnd(1, -1), [2.6, rnd(1.2, .4), .1], rnd(3.5, 1), rnd(1.4, .6), -2, .5); smoke.spawn(Math.cos(a) * r, 3, Math.sin(a) * r, rnd(1, -1), rnd(4, 2), rnd(1, -1), [.12, .1, .1], rnd(7, 3), rnd(3.5, 2), -.5, .4); }
  const face = 2.9 + 3.05 * 1.5 - .6;
  const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const look = new V3(0, face, 0);
  if (t < 2.6) {
    const k = ease(t / 2.6), a = Math.PI * (1.05 - k * .75);
    camera.position.set(Math.sin(a) * (26 - k * 12), 13 - k * 5, Math.cos(a) * (26 - k * 12));
  } else if (t < 6.6) {
    const k = ease((t - 2.6) / 1.1);
    camera.position.set(Math.sin(Math.PI * .3 * (1 - k)) * 14, 8 + (face - 8.6) * k, 14 - 8.6 * k - (t - 2.6) * .12);
  } else {
    const k = ease((t - 6.6) / 2);
    camera.position.set(k * 3, face - .6 - k * 2.4, 5 + k * 10);
    look.y = face + k * .4;
  }
  camera.lookAt(look);
  if (t > 3 && !c.laughed) { c.laughed = true; evilLaugh(); }
  const lt = t - 3.05;
  let open = 0;
  LAUGH.forEach(([a, , len], i) => {
    if (lt >= a && lt < a + len) {
      open = Math.sin((lt - a) / len * Math.PI);
      if (c.ha <= i) {
        c.ha = i + 1;
        const s = document.createElement('span');
        s.textContent = i === LAUGH.length - 1 ? 'HAAAAA!' : i % 7 ? 'HA' : 'MWA';
        s.style.cssText = `left:${i % 2 ? rnd(30, 6) : rnd(84, 62)}%;top:${rnd(66, 18)}%;font-size:${i === LAUGH.length - 1 ? 90 : rnd(66, 34)}px;rotate:${rnd(18, -18)}deg`;
        $('haha').appendChild(s);
        setTimeout(() => s.remove(), 1200);
      }
    }
  });
  u.mouth.scale.y = .35 + open * 1.25;
  u.head.rotation.x = -ease((t - 3.6) / 2) * .32 - open * .12;
  u.torso.position.y = 1.2 + open * .09;
  u.torso.rotation.x = -ease((t - 5) / 1.5) * .12;
  const raise = ease((t - 6.2) / 1);
  u.arms[0].rotation.z = -.12 - raise * 2.35; u.arms[1].rotation.z = .12 + raise * 2.35;
  if (t > 8.6) endCutscene();
}
function endCutscene() {
  if (!cine) return;
  scene.remove(cine.group);
  state = 'result';
  $('haha').innerHTML = '';
  $('rinfo').textContent = `${W.map.name} is rubble. Time: ${Math.floor(elapsed / 60)}m ${Math.floor(elapsed % 60)}s`;
  $('earned').textContent = `+${cine.reward} coins`;
  cine = null;
  sfx.coin();
  show('result');
}

/* ---------------- screens ---------------- */
function show(id) {
  for (const s of ['menu', 'maps', 'design', 'cine', 'result', 'off']) $(s).classList.toggle('on', s === id);
}
let mapIndex = 0, designReturn = 'maps';
let thumbsMade = false;
function makeThumbs() {
  if (thumbsMade) return;
  thumbsMade = true;
  const W0 = innerWidth, H0 = innerHeight;
  composer.setPixelRatio(1); composer.setSize(400, 250); renderer.setPixelRatio(1); renderer.setSize(400, 250, false);
  camera.aspect = 1.6; camera.fov = 50; camera.updateProjectionMatrix();
  MAPS.forEach((m, i) => {
    loadWorld(m);
    camera.position.set(52, 46, 74); camera.lookAt(0, 5, 0); sky.position.copy(camera.position);
    scene.fog.near = 130; scene.fog.far = 340;
    renderer.shadowMap.needsUpdate = true;
    composer.render();
    $('cards').children[i].querySelector('img').src = renderer.domElement.toDataURL('image/jpeg', .85);
  });
  scene.fog.near = 80; scene.fog.far = 260;
  renderer.setPixelRatio(pixelRatio); composer.setPixelRatio(pixelRatio);
  resize(W0, H0);
}
function openMenu() {
  state = 'menu'; show('menu'); $('hud').classList.remove('on');
  document.exitPointerLock?.();
  loadWorld(MAPS[0]);
  camera.fov = 60; camera.updateProjectionMatrix();
}
function openMaps() {
  audioInit();
  state = 'maps'; $('hud').classList.remove('on'); $('scope').style.display = 'none';
  document.exitPointerLock?.();
  firing = false;
  makeThumbs();
  camera.clearViewOffset();
  persist(); show('maps');
}
function startMap(i) {
  audioInit();
  mapIndex = i;
  loadWorld(MAPS[i]);
  state = 'play'; show(null); $('hud').classList.add('on');
  player.pos.set(0, 20, 52); player.yaw = 0; player.pitch = -.22; player.vel.set(0, 0, 0);
  cooldown = {}; elapsed = 0; won = false; firing = false; spin = 0;
  cursor.set(0, 0); $('cross').style.left = '50%'; $('cross').style.top = '50%';
  camera.fov = 72; camera.updateProjectionMatrix();
  selectWeapon(4);
  toast(`DESTROY ${MAPS[i].name.toUpperCase()}`, 2);
  lockPointer();
}
MAPS.forEach((m, i) => {
  const b = document.createElement('button');
  b.className = 'card';
  b.innerHTML = `<img alt="Preview of ${m.name}"><div><b>${m.name}</b><span>${m.blurb} · ● ${m.coins}+</span></div>`;
  b.onclick = () => startMap(i);
  $('cards').appendChild(b);
});
$('bStart').onclick = openMaps;
$('bQuit').onclick = () => {
  state = 'off'; show('off');
  try { ac?.suspend(); } catch (e) {}
  setTimeout(() => window.close(), 800);
};
$('bReturn').onclick = () => { audioInit(); openMenu(); };
$('bBack').onclick = openMenu;
$('bExit').onclick = openMaps;
$('bMute').onclick = () => { muted = !muted; if (master) master.gain.value = muted ? 0 : .7; $('bMute').textContent = muted ? '🔇' : '🔊'; $('bMute').blur(); };
$('skip').onclick = endCutscene;
$('rMaps').onclick = openMaps;
$('rAgain').onclick = () => startMap(mapIndex);
$('rSkins').onclick = () => openDesign('result');
$('bSkins').onclick = () => openDesign('maps');

/* ---------------- skin lab ---------------- */
const design = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(40, 1, .05, 50), obj: null, target: 'hero', px: [], finish: 'matte', color: '#ff3d2e', drag: null, rot: .6 };
design.scene.background = new THREE.Color(0x15111f);
design.scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x403040, 1.8));
for (const [c, i, x, y, z] of [[0xffffff, 2.2, 2, 3, 4], [0xff3d2e, 2.5, -4, 1, -2], [0x22d3ee, 2, 4, 0, -3]]) { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); design.scene.add(l); }
const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.15, .18, 48), std(0x2a2440, { metalness: .7, roughness: .3 }));
design.scene.add(pedestal);
const FINISHES = [['matte', 'Matte', 0], ['metal', 'Metallic', 100], ['neon', 'Neon glow', 200]];
const BASE_COST = 250;
const skinCost = () => BASE_COST + FINISHES.find(f => f[0] === design.finish)[2];
const TEMPLATES = {
  Fill: (x, y, c) => c,
  Stripes: (x, y, c) => ((x + y) >> 2) % 2 ? c : '#2b2b35',
  Checker: (x, y, c) => ((x >> 2) + (y >> 2)) % 2 ? c : '#ffffff',
  Camo: null,
  Flames: (x, y, c) => { const h = 8 + Math.sin(x * 1.1) * 3 + Math.sin(x * .5 + 2) * 2; return y > h + 3 ? '#ffd60a' : y > h ? '#ff9f1c' : y > h - 3 ? c : '#2b2b35'; },
  Skull: (x, y, c) => ['.....######.....', '...##########...', '..############..', '..############..', '..##..####..##..', '..#....##....#..', '..##..####..##..', '..######.#####..', '...####...###...', '....########....', '....#.#..#.#....', '....########....'][y - 2]?.[x] === '#' ? '#ffffff' : c
};
const paint = $('paint'), pctx = paint.getContext('2d');
function drawPaint() {
  design.px.forEach((c, i) => { pctx.fillStyle = c; pctx.fillRect(i % 16 * 16, Math.floor(i / 16) * 16, 16, 16); });
  pctx.strokeStyle = 'rgba(255,255,255,.08)';
  for (let i = 0; i <= 256; i += 16) { pctx.beginPath(); pctx.moveTo(i, 0); pctx.lineTo(i, 256); pctx.moveTo(0, i); pctx.lineTo(256, i); pctx.stroke(); }
}
function preview(draft = true) {
  if (design.obj) design.scene.remove(design.obj);
  const id = design.target, old = save.skins[id];
  if (draft) save.skins[id] = { px: design.px, finish: design.finish };
  const model = id === 'hero' ? characterModel() : weaponModel(id);
  if (draft) { if (old) save.skins[id] = old; else delete save.skins[id]; }
  if (id === 'sword') model.rotation.z = -.35;
  const holder = new THREE.Group(); holder.add(model);
  const b = new THREE.Box3().setFromObject(model), size = b.getSize(new V3()), mid = b.getCenter(new V3());
  const k = 2.2 / Math.max(size.x, size.y, size.z);
  model.position.sub(mid);
  holder.scale.setScalar(k);
  design.obj = holder; design.scene.add(holder);
  pedestal.position.y = -size.y * k / 2 - .25;
  $('save').textContent = `Save & equip (● ${skinCost()})`;
}
function loadDesignTarget(id) {
  design.target = id;
  const s = save.skins[id];
  design.px = s ? s.px.slice() : Array.from({ length: 256 }, (_, i) => TEMPLATES.Stripes(i % 16, Math.floor(i / 16), design.color));
  design.finish = s?.finish || 'matte';
  $('sname').value = s?.name || '';
  [...$('finishes').children].forEach(b => b.classList.toggle('sel', b.dataset.f === design.finish));
  $('msg').textContent = s ? `Equipped: ${s.name}` : 'Using the default look. Nothing costs coins until you save.';
  drawPaint(); preview(!!s);
}
function setColor(c) {
  design.color = c;
  document.querySelectorAll('.sw').forEach(b => b.classList.toggle('sel', b.dataset.c === c));
  $('pick').value = c;
}
function paintAt(e) {
  const r = paint.getBoundingClientRect();
  const x = Math.floor((e.clientX - r.left) / r.width * 16), y = Math.floor((e.clientY - r.top) / r.height * 16);
  if (x < 0 || y < 0 || x > 15 || y > 15) return;
  design.px[y * 16 + x] = design.color; drawPaint();
}
paint.addEventListener('pointerdown', e => { paint.setPointerCapture(e.pointerId); design.painting = true; paintAt(e); });
paint.addEventListener('pointermove', e => design.painting && paintAt(e));
for (const ev of ['pointerup', 'pointercancel']) paint.addEventListener(ev, () => { if (design.painting) { design.painting = false; preview(); } });
[['hero', 'Your character (stars in the cutscene)'], ...WEAPONS.map(w => [w.id, w.name])].forEach(([v, n]) => $('target').add(new Option(n, v)));
$('target').onchange = e => loadDesignTarget(e.target.value);
PALETTE.forEach(c => {
  const b = document.createElement('button'); b.className = 'sw'; b.style.background = c; b.dataset.c = c; b.setAttribute('aria-label', 'Colour ' + c);
  b.onclick = () => setColor(c); $('swatches').insertBefore(b, $('pick'));
});
$('pick').oninput = e => setColor(e.target.value);
Object.keys(TEMPLATES).forEach(name => {
  const b = document.createElement('button'); b.className = 'chip'; b.textContent = name;
  b.onclick = () => {
    if (name === 'Camo') {
      design.px = Array(256).fill('#3f5a32');
      for (let n = 0; n < 24; n++) { const cx = irnd(0, 15), cy = irnd(0, 15), c = pickOne([design.color, '#2b2b35', '#8a7a4a']); for (let i = 0; i < 256; i++) if (Math.hypot(i % 16 - cx, Math.floor(i / 16) - cy) < rnd(3, 1.4)) design.px[i] = c; }
    } else design.px = Array.from({ length: 256 }, (_, i) => TEMPLATES[name](i % 16, Math.floor(i / 16), design.color));
    drawPaint(); preview();
  };
  $('templates').appendChild(b);
});
FINISHES.forEach(([f, n, extra]) => {
  const b = document.createElement('button'); b.className = 'chip'; b.dataset.f = f; b.textContent = extra ? `${n} +${extra}` : n;
  b.onclick = () => { design.finish = f; [...$('finishes').children].forEach(x => x.classList.toggle('sel', x === b)); preview(); };
  $('finishes').appendChild(b);
});
$('save').onclick = () => {
  const cost = skinCost();
  if (save.coins < cost) { $('msg').textContent = `You need ${cost - save.coins} more coins. Destroy a place to earn them.`; return; }
  save.coins -= cost;
  save.skins[design.target] = { px: design.px.slice(), finish: design.finish, name: $('sname').value.trim() || 'My skin' };
  persist(); sfx.coin(); preview(false);
  $('msg').textContent = `Equipped: ${save.skins[design.target].name}`;
};
$('unequip').onclick = () => { delete save.skins[design.target]; persist(); preview(false); $('msg').textContent = 'Back to the default look.'; };
$('bDone').onclick = () => { if (designReturn === 'result') { state = 'result'; show('result'); } else openMaps(); };
function openDesign(from) {
  audioInit(); designReturn = from; state = 'design'; persist(); show('design'); setColor(design.color);
  loadDesignTarget($('target').value);
}

/* ---------------- input ---------------- */
const cv = $('gl');
function lockPointer() {
  if (isTouch) return;
  try { cv.requestPointerLock()?.catch?.(() => {}); } catch (e) {}
}
let looking = null;
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  if (state === 'design') { design.drag = e.clientX; return; }
  if (state !== 'play') return;
  audioInit();
  if (e.pointerType === 'touch') { looking = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; }
  if (!document.pointerLockElement) { setCursor(e); if (e.button === 0) lockPointer(); }
  if (e.button === 2) {
    const id = WEAPONS[cur].id;
    if (id === 'sniper') scoped = !scoped;
    else if (id === 'tnt' && tnts.length) detonate();
    if (!document.pointerLockElement) looking = { id: e.pointerId, x: e.clientX, y: e.clientY };
    return;
  }
  firing = true; fireWeapon();
});
function setCursor(e) {
  cursor.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  $('cross').style.left = e.clientX + 'px'; $('cross').style.top = e.clientY + 'px';
}
function turn(dx, dy) {
  const k = scoped ? .0008 : .0026;
  player.yaw -= dx * k; player.pitch = clamp(player.pitch - dy * k, -1.45, 1.45);
}
addEventListener('pointermove', e => {
  if (state === 'design' && design.drag !== null) { design.rot += (e.clientX - design.drag) * .01; design.drag = e.clientX; return; }
  if (state !== 'play') return;
  if (document.pointerLockElement) { turn(e.movementX, e.movementY); return; }
  if (looking && looking.id === e.pointerId) { turn((e.clientX - looking.x) * 1.6, (e.clientY - looking.y) * 1.6); looking.x = e.clientX; looking.y = e.clientY; }
  if (e.pointerType === 'mouse') setCursor(e);
});
addEventListener('pointerup', e => {
  design.drag = null;
  if (looking && looking.id === e.pointerId) looking = null;
  if (e.pointerType !== 'touch' && e.button === 0) firing = false;
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) { cursor.set(0, 0); $('cross').style.left = '50%'; $('cross').style.top = '50%'; }
  else firing = false;
  if (state === 'play') selectWeapon(cur);
});
addEventListener('wheel', e => { if (state === 'play') selectWeapon(cur + Math.sign(e.deltaY)); }, { passive: true });
addEventListener('keydown', e => {
  if (e.target.matches?.('input,select')) return;
  const k = e.key.toLowerCase();
  if (state === 'cine' && (k === 'escape' || k === 'enter')) return endCutscene();
  if (state !== 'play') return;
  keys[k] = true;
  if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
  const i = WEAPONS.findIndex(w => w.key === k);
  if (i >= 0 && !e.repeat) selectWeapon(i);
  if (k === 'e') detonate();
  if (k === 'f') { firing = true; if (!e.repeat) fireWeapon(); }
  if (k === 'm') $('bMute').click();
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys[k] = false; if (k === 'f') firing = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; firing = false; });

// touch controls
const joy = { x: 0, y: 0, id: null };
function joyMove(e) {
  const r = $('joy').getBoundingClientRect();
  let x = (e.clientX - r.left - r.width / 2) / 45, y = (e.clientY - r.top - r.height / 2) / 45;
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  joy.x = x; joy.y = y; $('knob').style.transform = `translate(${x * 36}px,${y * 36}px)`;
}
$('joy').addEventListener('pointerdown', e => { joy.id = e.pointerId; $('joy').setPointerCapture(e.pointerId); joyMove(e); });
$('joy').addEventListener('pointermove', e => e.pointerId === joy.id && joyMove(e));
for (const ev of ['pointerup', 'pointercancel']) $('joy').addEventListener(ev, () => { joy.id = null; joy.x = joy.y = 0; $('knob').style.transform = ''; });
function hold(id, down, up) {
  $(id).addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); $(id).setPointerCapture(e.pointerId); down(); });
  for (const ev of ['pointerup', 'pointercancel']) $(id).addEventListener(ev, up);
}
hold('tFire', () => { firing = true; fireWeapon(); }, () => firing = false);
hold('tUp', () => keys[' '] = true, () => keys[' '] = false);
hold('tDown', () => keys.c = true, () => keys.c = false);
hold('tAlt', () => { const id = WEAPONS[cur].id; if (id === 'sniper') scoped = !scoped; if (id === 'tnt') detonate(); }, () => {});

/* ---------------- player movement ---------------- */
const blocked = (x, y, z) => [-.35, .35].some(a => [-.35, .35].some(b => [-1.2, 0, .3].some(c => at(Math.floor(x + a), Math.floor(y + c), Math.floor(z + b)) >= 0)));
function updatePlayer(dt) {
  if (keys.arrowleft) player.yaw += 1.8 * dt;
  if (keys.arrowright) player.yaw -= 1.8 * dt;
  if (keys.arrowup) player.pitch = Math.min(1.45, player.pitch + 1.3 * dt);
  if (keys.arrowdown) player.pitch = Math.max(-1.45, player.pitch - 1.3 * dt);
  const f = (keys.w ? 1 : 0) - (keys.s ? 1 : 0) - joy.y, s = (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + joy.x;
  const up = (keys[' '] ? 1 : 0) - (keys.c || keys.control ? 1 : 0);
  const sp = keys.shift ? 30 : 17;
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  const want = new V3((-sin * f + cos * s) * sp, up * 13, (-cos * f - sin * s) * sp);
  player.vel.lerp(want, Math.min(1, dt * 10));
  const p = player.pos;
  const stuck = blocked(p.x, p.y, p.z);
  for (const a of ['x', 'y', 'z']) {
    const old = p[a];
    p[a] += player.vel[a] * dt;
    if (!stuck && blocked(p.x, p.y, p.z)) { p[a] = old; if (a !== 'y') { p.y += 9 * dt; } }
  }
  p.x = clamp(p.x, -70, 70); p.z = clamp(p.z, -70, 70); p.y = clamp(p.y, 1.8, 62);
  camera.position.copy(p);
  camera.rotation.set(player.pitch, player.yaw, 0);
}

/* ---------------- main loop ---------------- */
function resize(w = innerWidth, h = innerHeight) {
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = vmCam.aspect = w / h; camera.updateProjectionMatrix(); vmCam.updateProjectionMatrix();
  fire.mat.uniforms.scale.value = smoke.mat.uniforms.scale.value = h * pixelRatio / 2;
}
addEventListener('resize', () => resize());
let last = performance.now(), clock = 0, frame = 0, slowFrames = 0, menuBoom = 2;
function loop(now) {
  requestAnimationFrame(loop);
  step(Math.min(.05, (now - last) / 1000), now - last);
  last = now;
}
function step(dt, ms = 16) {
  if (state === 'off') return;
  clock += dt; frame++;
  // lower the resolution on slower machines
  if (state === 'play' && ms > 34) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1);
  if (slowFrames > 60 && pixelRatio > .75) { pixelRatio = Math.max(.75, pixelRatio - .25); renderer.setPixelRatio(pixelRatio); composer.setPixelRatio(pixelRatio); resize(); slowFrames = 0; }

  if (state === 'design') {
    const w = innerWidth, h = innerHeight, narrow = w <= 760;
    design.cam.aspect = w / h;
    design.cam.setViewOffset(w, h, narrow ? 0 : Math.min(420, w) / 2, narrow ? h * .31 : 0, w, h);
    design.cam.position.set(0, .7, narrow ? Math.max(8, 4.6 * h / w) : 5.4); design.cam.lookAt(0, -.1, 0);
    if (design.drag === null) design.rot += dt * .6;
    if (design.obj) design.obj.rotation.y = design.rot;
    renderer.setRenderTarget(null); renderer.render(design.scene, design.cam);
    return;
  }
  if (state === 'menu' || state === 'maps') {
    const a = clock * .09;
    camera.position.set(Math.sin(a) * 66, 30, Math.cos(a) * 66); camera.lookAt(0, 11, 0);
    if (state === 'menu' && W && (menuBoom -= dt) <= 0) {
      menuBoom = rnd(2.4, 1);
      const alive = W.vox.filter(v => v.alive && v.y > 3);
      if (W.gone / W.total > .45 || !alive.length) loadWorld(pickOne(MAPS));
      else { const v = pickOne(alive); explode(new V3(v.x, v.y, v.z), rnd(5.5, 3)); }
    }
    if (state === 'maps') return;
  }
  if (state === 'play') {
    elapsed += dt;
    for (const k in cooldown) cooldown[k] -= dt;
    updatePlayer(dt);
    const w = WEAPONS[cur];
    spin = clamp(spin + (firing && w.id === 'minigun' ? dt * 3 : -dt * 2), 0, 1);
    if (firing && w.auto) fireWeapon();
    const zoom = scoped && w.id === 'sniper';
    $('scope').style.display = zoom ? 'block' : 'none';
    const fov = zoom ? 22 : 72;
    if (Math.abs(camera.fov - fov) > .1) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix(); }
    const cd = cooldown[w.id] || 0;
    $('cross').style.opacity = cd > .4 ? .35 : 1;
  }
  if (W && state !== 'result') {
    updateWeaponsWorld(dt);
    if (W.dirty && clock > W.checkAt) { collapseCheck(); W.checkAt = clock + .18; }
    updateChunks(dt);
    if (state === 'play') updateProgress(dt);
  }
  if (state === 'cine') updateCutscene(dt);
  updateDebris(dt); fire.update(dt); smoke.update(dt);
  for (const l of flashes) l.intensity *= Math.exp(-dt * 11);
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]; r.t += dt * 2.6;
    r.m.scale.setScalar(1 + r.t * r.r); r.m.material.opacity = Math.max(0, 1 - r.t) * .7;
    if (r.t >= 1) { scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); rings.splice(i, 1); }
  }
  for (let i = tracers.length - 1; i >= 0; i--) {
    const r = tracers[i]; r.t -= dt; r.m.material.opacity = Math.max(0, r.t / .09);
    if (r.t <= 0) { scene.remove(r.m); r.m.material.dispose(); tracers.splice(i, 1); }
  }
  if (water) {
    const p = water.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * .25 + clock * 1.6) * .06 + Math.cos(p.getY(i) * .4 + clock * 2.1) * .05);
    p.needsUpdate = true; water.geometry.computeVertexNormals();
  }
  if (W) {
    if (W.matDirty) { W.solid.instanceMatrix.needsUpdate = W.glow.instanceMatrix.needsUpdate = true; W.matDirty = false; }
    if (W.colDirty) { if (W.solid.instanceColor) W.solid.instanceColor.needsUpdate = true; if (W.glow.instanceColor) W.glow.instanceColor.needsUpdate = true; W.colDirty = false; }
  }
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').style.opacity = 0;

  const off = new V3();
  if (shakeAmt > .001) { off.set(rnd(1, -1), rnd(1, -1), rnd(1, -1)).multiplyScalar(shakeAmt * .55); camera.position.add(off); shakeAmt *= Math.exp(-dt * 6); }
  sky.position.copy(camera.position);
  if (frame % 3 === 0) renderer.shadowMap.needsUpdate = true;
  composer.render();
  camera.position.sub(off);

  if (state === 'play' && vm) {
    recoil = Math.max(0, recoil - dt * 6); swing = Math.max(0, swing - dt);
    const id = WEAPONS[cur].id, moving = player.vel.lengthSq() > 4 ? 1 : .25;
    const narrow = innerWidth < innerHeight;
    vmHolder.scale.setScalar(.72);
    vmHolder.position.set(narrow ? .2 : .44, -.37 + Math.sin(clock * 9) * .012 * moving, -.95 + recoil * .1);
    vmHolder.rotation.set(recoil * .12, .06, 0);
    if (vm.userData.spin) vm.userData.spin.rotation.z += spin * dt * 30;
    if (vm.userData.blade) {
      const k = swing > 0 ? 1 - swing / .5 : 0, s = swing > 0 ? Math.sin(k * Math.PI) : 0;
      vm.userData.blade.rotation.set(-.35 - s * .6, -.3, -.25 + (swing > 0 ? Math.sin(k * Math.PI * .5) * 1.9 * (k < .7 ? 1 : (1 - k) / .3) : 0));
      vmHolder.position.x -= s * .5;
    }
    if (id === 'grenade' || id === 'rat') vmHolder.position.z += .1;
    if (id === 'rat') vmHolder.rotation.y = .5;
    vmHolder.visible = !(scoped && id === 'sniper') && !(cooldown.grenade > .25 && id === 'grenade');
    muzzle.visible = recoil > .25 && ['pistol', 'shotgun', 'sniper', 'minigun'].includes(id) && vmHolder.visible;
    muzzle.position.copy(vmHolder.position).add(tmpV.set(0, .03, id === 'pistol' ? -.42 : id === 'sniper' ? -1.1 : -.8));
    muzzle.rotation.set(rnd(3), rnd(3), rnd(3)); muzzle.scale.setScalar(rnd(1.3, .6));
    renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, vmCam); renderer.autoClear = true;
  }
}

/* ---------------- boot ---------------- */
function boot(hot) {
  if (hot && hot.save) Object.assign(save, hot.save);
  persist(); resize(); openMenu();
  $('loading').textContent = 'WASD + mouse on computer · touch controls on phone';
  window.__ready = true;
  // small handle for testing
  window.__game = { step, startMap, openMaps, openDesign, selectWeapon, fireWeapon, detonate, explode, player, keys, cursor, save, V3, MAPS, WEAPONS,
    get W() { return W; }, get state() { return state; }, get chunks() { return chunks.length; }, get rats() { return rats.length; }, get tnt() { return tnts.length; } };
  requestAnimationFrame(t => { last = t; requestAnimationFrame(loop); });
}
window.claude?.hot?.snapshot(() => ({ save }));
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data ?? {});
