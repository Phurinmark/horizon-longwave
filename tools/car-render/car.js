import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Original hot-hatch, metres. x = length (front +x), y = up, z = width.
const W = 1280, H = 720;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(26, W / H, 0.1, 100);
camera.position.set(0, 2.1, 10.2);
camera.lookAt(0, 0.55, 0);

const key = new THREE.DirectionalLight(0xfff6ee, 2.6);
key.position.set(1.5, 8, 2.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -4; key.shadow.camera.right = 4; key.shadow.camera.top = 4; key.shadow.camera.bottom = -4;
key.shadow.radius = 8; key.shadow.blurSamples = 20;
scene.add(key);
const rim = new THREE.DirectionalLight(0xc8d8ff, 1.4); rim.position.set(-6, 3.5, -5); scene.add(rim);
const fillL = new THREE.DirectionalLight(0xffffff, 0.5); fillL.position.set(5, 1.5, 6); scene.add(fillL);
scene.add(new THREE.HemisphereLight(0xffffff, 0x222222, 0.25));

// floor: shadow only (transparent elsewhere) + soft contact blob
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShadowMaterial({ opacity: 0.55 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
{
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  var blobTex = new THREE.CanvasTexture(c);
}

const car = new THREE.Group(); scene.add(car);
const blob = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 2.4), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
blob.rotation.x = -Math.PI / 2; blob.position.y = 0.002; car.add(blob);

const M = {
  paint: new THREE.MeshPhysicalMaterial({ color: 0xd8160f, metalness: 0.15, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.05 }),
  white: new THREE.MeshPhysicalMaterial({ color: 0xf2f2f2, metalness: 0.1, roughness: 0.35, clearcoat: 0.5 }),
  lens: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.0, roughness: 0.05, emissive: 0xf4f7ff, emissiveIntensity: 0.6, clearcoat: 1 }),
  plate: new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.6 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x07090b, metalness: 0.2, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.4 }),
  black: new THREE.MeshPhysicalMaterial({ color: 0x0c0c0d, metalness: 0.3, roughness: 0.35, clearcoat: 0.6 }),
  matte: new THREE.MeshStandardMaterial({ color: 0x0a0a0b, metalness: 0.1, roughness: 0.85 }),
  tyre: new THREE.MeshStandardMaterial({ color: 0x141415, metalness: 0.0, roughness: 0.9 }),
  rim: new THREE.MeshStandardMaterial({ color: 0xe9e9ea, metalness: 0.2, roughness: 0.45 }),
  rimFace: new THREE.MeshStandardMaterial({ color: 0xf4f4f5, metalness: 0.15, roughness: 0.4 }),
  rimGap: new THREE.MeshStandardMaterial({ color: 0x3a3a3f, metalness: 0.3, roughness: 0.6 }),
  disc: new THREE.MeshStandardMaterial({ color: 0x8a8a8f, metalness: 0.9, roughness: 0.45 }),
  caliper: new THREE.MeshPhysicalMaterial({ color: 0xd8141c, metalness: 0.2, roughness: 0.35, clearcoat: 1 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xe8e8ea, metalness: 1, roughness: 0.12 }),
  head: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.2, roughness: 0.05, emissive: 0xdfeaff, emissiveIntensity: 0.9, clearcoat: 1 }),
  tail: new THREE.MeshPhysicalMaterial({ color: 0x7a0508, metalness: 0.1, roughness: 0.1, emissive: 0xff1a1a, emissiveIntensity: 0.55, clearcoat: 1 }),
  seam: new THREE.MeshStandardMaterial({ color: 0x2a0204, roughness: 0.6 }),
  liner: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1, side: THREE.DoubleSide }),
};

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
// piecewise-smooth curve through [x,y] keys
const curve = keys => x => {
  if (x <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (x <= keys[i][0]) {
    const [x0, y0] = keys[i - 1], [x1, y1] = keys[i];
    return lerp(y0, y1, smooth((x - x0) / (x1 - x0)));
  }
  return keys[keys.length - 1][1];
};

const XR = -2.0, XF = 2.02;              // body ends
const WR = -1.26, WF = 1.30, WY = 0.335; // wheel centres
const AR = 0.43;                          // arch radius
const top = curve([[XR, 0.8], [-1.97, 0.9], [-1.9, 0.93], [0.95, 0.94], [1.3, 0.87], [1.7, 0.785], [1.92, 0.71], [XF, 0.6]]);
const sill = curve([[XR, 0.34], [-1.86, 0.25], [1.82, 0.22], [XF, 0.32]]);
const bottom = x => {
  for (const wx of [WR, WF]) { const d = x - wx; if (Math.abs(d) < AR) return Math.max(sill(x), WY + Math.sqrt(AR * AR - d * d) * 0.98); }
  return sill(x);
};
const halfW = curve([[XR, 0.76], [-1.92, 0.86], [-1.5, 0.915], [-1.0, 0.90], [0.9, 0.89], [1.35, 0.905], [1.75, 0.86], [1.96, 0.74], [XF, 0.6]]);

function superSection(a, b, n, i, m) {
  const t = (i / m) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
  return [a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), b * Math.sign(s) * Math.pow(Math.abs(s), 2 / n)];
}

function loft(xs, sectionAt, m, mat, closeEnds = true, matFn = null) {
  const pos = [], idx = [];
  xs.forEach(x => { for (let i = 0; i < m; i++) { const [z, y] = sectionAt(x, i, m); pos.push(x, y, z); } });
  const n = xs.length;
  const buckets = {};
  for (let k = 0; k < n - 1; k++) for (let i = 0; i < m; i++) {
    const a = k * m + i, b = k * m + (i + 1) % m, c = (k + 1) * m + i, d = (k + 1) * m + (i + 1) % m;
    let g = 0;
    if (matFn) { const cx = (pos[a*3]+pos[d*3])/2, cy = (pos[a*3+1]+pos[d*3+1])/2, cz = (pos[a*3+2]+pos[d*3+2])/2; g = matFn(cx, cy, cz); }
    (buckets[g] ||= []).push(a, c, b, b, c, d);
  }
  const groups = [];
  for (const g of Object.keys(buckets)) { groups.push([idx.length, buckets[g].length, +g]); idx.push(...buckets[g]); }
  if (closeEnds) for (const [k, flip] of [[0, false], [n - 1, true]]) {
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < m; i++) { cx += pos[(k * m + i) * 3]; cy += pos[(k * m + i) * 3 + 1]; cz += pos[(k * m + i) * 3 + 2]; }
    const ci = pos.length / 3; pos.push(cx / m, cy / m, cz / m);
    for (let i = 0; i < m; i++) { const a = k * m + i, b = k * m + (i + 1) % m; flip ? idx.push(ci, b, a) : idx.push(ci, a, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  if (Array.isArray(mat)) { for (const [st, ct, mi] of groups) g.addGroup(st, ct, mi); const capStart = groups.reduce((t, x) => t + x[1], 0); if (idx.length > capStart) g.addGroup(capStart, idx.length - capStart, 0); }
  const mesh = new THREE.Mesh(g, mat); mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}

const range = (a, b, n) => Array.from({ length: n }, (_, i) => lerp(a, b, i / (n - 1)));
// dense sampling, extra near arches and ends
let xs = range(XR, XF, 260);

// lower body: rounded-box sections, slightly flatter bottom
car.add(loft(xs, (x, i, m) => {
  const yb = bottom(x), yt = top(x), a = halfW(x);
  const [z, y] = superSection(a, (yt - yb) / 2, 3.8, i, m);
  const yy = (yt + yb) / 2 + y;
  // shoulder: pull the upper sides in a touch for a sculpted waist
  const k = (yy - yb) / Math.max(0.01, yt - yb);
  return [z * (1 - 0.06 * Math.pow(Math.max(0, k - 0.55) / 0.45, 2)), yy];
}, 72, M.paint));

// greenhouse
const roof = curve([[-1.88, 0.95], [-1.76, 1.13], [-1.56, 1.27], [-1.2, 1.345], [-0.4, 1.395], [0.05, 1.38], [1.0, 0.96]]);
const gx = range(-1.88, 1.0, 150);
const gBase = 0.92;
const ghSection = (x, i, m, grow = 1) => {
  const yr = roof(x), a = halfW(x) * 0.86 * grow, h = Math.max(0.02, yr - gBase);
  let [z, y] = superSection(a, h, 2.9, i, m);
  if (y < 0) y = 0;               // flat at the beltline
  const t = y / h;
  return [z * lerp(1, 0.7, t), gBase + y];
};
car.add(loft(gx, (x, i, m) => ghSection(x, i, m), 96, [M.paint, M.glass, M.black], true, (x, y, z) => {
  const h = roof(x) - gBase, t = (y - gBase) / Math.max(0.01, h);
  const wy = halfW(x) * 0.86 * lerp(1, 0.7, Math.min(1, t)), zr = Math.abs(z) / wy;
  if (x > 0.14 && zr < 0.8 && t > 0.06) return 1;                       // windscreen
  if (x < -1.47 && zr < 0.74 && t > 0.1) return 1;           // hatch glass
  if (zr > 0.72 && t > 0.07 && t < 0.83 && x > -1.38 && x < 0.98) {      // side glass
    if (x > -0.4 && x < -0.3) return 2;                                 // B pillar
    return 1;
  }
  if (t < 0.07) return 2;                                               // window seal
  return 0;
}));
// arches: liners + flares
for (const wx of [WR, WF]) {
  const liner = new THREE.Mesh(new THREE.CylinderGeometry(0.405, 0.405, 2 * (halfW(wx) - 0.06), 40, 1, true, Math.PI / 2, Math.PI), M.liner);
  liner.rotation.set(Math.PI / 2, 0, 0); liner.position.set(wx, WY, 0); car.add(liner);
  for (const s of [-1, 1]) {
    const fl = new THREE.Mesh(new THREE.TorusGeometry(AR + 0.025, 0.07, 14, 48, Math.PI * 1.04), M.paint);
    fl.position.set(wx, WY - 0.02, s * (halfW(wx) - 0.02)); fl.scale.set(1, 1, 1.1);
    fl.rotation.z = -0.01; fl.castShadow = true; car.add(fl);
  }
}

// wheels
function wheel() {
  const w = new THREE.Group();
  const R = 0.335, rimR = 0.215, Wd = 0.24;
  const prof = [];
  for (let i = 0; i <= 20; i++) { const a = -Math.PI / 2 + Math.PI * i / 20; prof.push(new THREE.Vector2(R - 0.035 + Math.cos(a) * 0.035, Math.sin(a) * Wd / 2)); }
  prof.unshift(new THREE.Vector2(rimR, -Wd / 2 + 0.01)); prof.push(new THREE.Vector2(rimR, Wd / 2 - 0.01));
  const tyre = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), M.tyre); tyre.rotation.x = Math.PI / 2; tyre.castShadow = true; w.add(tyre);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, Wd - 0.03, 48, 1, true), M.rim); barrel.rotation.x = Math.PI / 2; w.add(barrel);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR - 0.006, 0.008, 8, 64), M.chrome); lip.position.z = Wd / 2 - 0.02; w.add(lip);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 40), M.disc); disc.rotation.x = Math.PI / 2; disc.position.z = 0.0; w.add(disc);
  const cal = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.06), M.caliper); cal.position.set(-0.1, 0.1, 0.035); cal.rotation.z = 0.8; w.add(cal);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.05, 24), M.rimFace); hub.rotation.x = Math.PI / 2; hub.position.z = Wd / 2 - 0.05; w.add(hub);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(rimR - 0.01, rimR - 0.01, 0.012, 48), M.rimGap); face.rotation.x = Math.PI / 2; face.position.z = Wd / 2 - 0.07; w.add(face);
  for (let k = 0; k < 6; k++) {    // 6 chunky spokes over a white dish
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.19, 0.035), M.rimFace);
    const ang = k * (Math.PI * 2 / 6);
    sp.position.set(Math.sin(ang) * 0.14, Math.cos(ang) * 0.14, Wd / 2 - 0.045); sp.rotation.z = -ang; w.add(sp);
  }
  for (let k = 0; k < 5; k++) { const n = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 8), M.chrome); const a = k * Math.PI * 2 / 5 + Math.PI / 5; n.rotation.x = Math.PI / 2; n.position.set(Math.sin(a) * 0.035, Math.cos(a) * 0.035, Wd / 2 - 0.02); w.add(n); }
  return w;
}
for (const wx of [WR, WF]) for (const s of [-1, 1]) {
  const w = wheel(); w.position.set(wx, WY, s * (halfW(wx) - 0.13)); if (s < 0) w.rotation.y = Math.PI;
  if (wx === WF) w.rotation.y += s * 0.0; car.add(w);
}

const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz); m.castShadow = true; car.add(m); return m;
};
const sphere = new THREE.SphereGeometry(1, 40, 24);
// headlights (swept, sit into the nose corners)
for (const s of [-1, 1]) {
  add(sphere, M.glass, 1.9, 0.668, s * 0.53, 0, s * 0.45, -0.1, 0.1, 0.038, 0.19);
  add(new THREE.BoxGeometry(0.03, 0.012, 0.24), M.head, 1.96, 0.655, s * 0.53, 0, s * 0.45, -0.1);   // DRL strip
  // tail lights
  add(sphere, M.tail, -1.975, 0.875, s * 0.55, 0, s * -0.3, 0, 0.05, 0.05, 0.17);
  // mirrors
  add(sphere, M.paint, 0.84, 1.0, s * 0.9, 0, 0, 0, 0.09, 0.05, 0.07);
  add(new THREE.BoxGeometry(0.05, 0.025, 0.12), M.black, 0.86, 0.965, s * 0.82);
  // side skirts
  add(new THREE.BoxGeometry(1.62, 0.05, 0.05), M.black, 0.02, 0.235, s * (halfW(0) - 0.0));
  // door shut lines + handles
  for (const lx of [-0.4, 0.78]) add(new THREE.BoxGeometry(0.006, 0.6, 0.004), M.seam, lx, 0.61, s * (halfW(lx) + 0.0005));
  for (const hx of [-0.6, 0.5]) add(new THREE.BoxGeometry(0.16, 0.025, 0.02), M.black, hx, 0.86, s * (halfW(hx) * 0.97 + 0.004));
  // rally wing: struts and big end plates
  add(new THREE.BoxGeometry(0.05, 0.16, 0.025), M.black, -1.66, 1.36, s * 0.36, 0, 0, -0.3);
  add(new THREE.BoxGeometry(0.36, 0.2, 0.018), M.paint, -1.66, 1.43, s * 0.7, 0, 0, 0.12);
  // mud flaps behind each wheel
  for (const wx of [WR, WF]) add(new THREE.BoxGeometry(0.012, 0.2, 0.24), wx === WR ? M.paint : M.black, wx - 0.46, 0.15, s * (halfW(wx) - 0.13));
  // exhausts
  add(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 24, 1, true), M.chrome, -1.99, 0.33, s * 0.13, 0, 0, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.034, 0.034, 0.161, 24), M.matte, -1.99, 0.33, s * 0.13, 0, 0, Math.PI / 2);
}
add(new THREE.BoxGeometry(0.05, 0.016, 1.18), M.tail, -1.985, 0.93, 0);          // rear light bar
add(new THREE.BoxGeometry(0.2, 0.025, 1.12), M.black, -1.56, 1.335, 0, 0, 0, 0.12); // roof spoiler lip
add(new THREE.BoxGeometry(0.34, 0.03, 1.4), M.black, -1.68, 1.47, 0, 0, 0, 0.1);       // main wing
add(new THREE.BoxGeometry(0.34, 0.06, 0.24), M.black, -0.05, 1.42, 0, 0, 0, -0.05);   // roof scoop
add(new THREE.CylinderGeometry(0.006, 0.01, 0.3, 8), M.black, -0.45, 1.53, 0.22);    // aerial
for (const zz of [-0.22, 0.22]) add(new THREE.BoxGeometry(0.22, 0.02, 0.08), M.black, 1.45, 0.86, zz, 0, 0, -0.18);   // bonnet vents
// spotlight pod: four round lamps on a bar across the bumper
add(new THREE.BoxGeometry(0.05, 0.05, 0.98), M.black, 2.07, 0.47, 0);
for (let k = 0; k < 4; k++) {
  const z = -0.39 + k * 0.26;
  add(new THREE.CylinderGeometry(0.105, 0.11, 0.1, 32), M.chrome, 2.13, 0.49, z, 0, 0, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.09, 0.09, 0.102, 32), M.lens, 2.135, 0.49, z, 0, 0, Math.PI / 2);
}
add(new THREE.BoxGeometry(0.012, 0.09, 0.36), M.plate, 2.045, 0.3, 0);              // blank plate
add(new THREE.BoxGeometry(0.2, 0.03, 1.62), M.black, 2.0, 0.2, 0);                // front splitter
add(new THREE.BoxGeometry(0.1, 0.18, 1.0), M.matte, 1.985, 0.43, 0);              // lower grille
add(new THREE.BoxGeometry(0.08, 0.05, 0.7), M.matte, 1.975, 0.6, 0);             // upper grille
for (let k = 0; k < 7; k++) add(new THREE.BoxGeometry(0.02, 0.006, 0.98), M.black, 2.035, 0.36 + k * 0.024, 0); // mesh slats
add(new THREE.BoxGeometry(0.1, 0.07, 1.1), M.matte, -1.95, 0.33, 0);              // diffuser
for (const zz of [-0.35, 0.35]) add(new THREE.BoxGeometry(0.11, 0.07, 0.012), M.black, -1.955, 0.32, zz);

car.position.x = 0;
window.render = (deg) => {
  car.rotation.y = THREE.MathUtils.degToRad(deg);
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL('image/png');
};
window.ready = true;
