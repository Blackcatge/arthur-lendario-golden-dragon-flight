// Arthur Lendário — Golden Dragon Flight
// Arthur streams live through the Recording Crystal while riding the golden dragon:
// thread the 8 Crystal rings over a sunset valley and land in Camelot's courtyard.
// Everything is drawn in code (Three.js vendored under ../vendor), no network, no assets.
'use strict';

/* ============================== setup ============================== */
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
let seed = (parseInt(params.get('seed') || '7', 10) || 7) >>> 0;
function rand() { // mulberry32, deterministic world per seed
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); // capped: AAA look, light GPU
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd98a72, 520, 2800); // sunset haze swallowing the far ridges
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 6000);
function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

/* ============================== world shape ============================== */
// The valley runs north (-Z) from the start to Camelot. A river meanders down its floor.
const riverX = z => Math.sin(z * 0.0016) * 130 + Math.sin(z * 0.00045 + 1.7) * 90;
function noise2(x, z) {
  return Math.sin(x * 0.011 + z * 0.007) * 0.5 + Math.sin(x * 0.004 - z * 0.013) * 0.35
       + Math.sin((x + z) * 0.023) * 0.15;
}
const CASTLE = new THREE.Vector3(0, 26, -1080);   // keep centre; courtyard pad sits south of it
const PAD = new THREE.Vector3(0, 26, -905);       // landing courtyard
function terrainH(x, z) {
  const dRiver = Math.abs(x - riverX(z));
  const wall = Math.pow(smooth(150, 780, dRiver), 1.6) * 330;          // valley walls
  const ridge = (noise2(x, z) * 0.5 + 0.5) * smooth(180, 700, dRiver) * 150;
  const floor = 6 + noise2(x * 2.1, z * 2.1) * 3.5 + smooth(60, 170, dRiver) * 26;
  let h = floor + wall + ridge;
  h -= smooth(46, 4, dRiver) * 7;                                       // river carved in
  const dCastle = Math.hypot(x - CASTLE.x, z - (CASTLE.z + 90));
  h = lerp(24, h, smooth(150, 330, dCastle));                           // Camelot plateau
  const dStart = Math.hypot(x, z - 720);
  h = lerp(10, h, smooth(120, 300, dStart));                            // gentle start bowl
  return h;
}

/* ============================== sky & light ============================== */
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(4200, 32, 18),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: new THREE.Vector3(-0.32, 0.10, -1).normalize() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position);' +
      ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'varying vec3 vDir; uniform vec3 sunDir;',
      'void main(){',
      '  float h = clamp(vDir.y, -0.08, 1.0);',
      '  vec3 zen = vec3(0.13,0.16,0.42);',
      '  vec3 mid = vec3(0.62,0.34,0.62);',
      '  vec3 hor = vec3(1.0,0.55,0.30);',
      '  vec3 col = mix(hor, mid, smoothstep(0.0,0.22,h));',
      '  col = mix(col, zen, smoothstep(0.18,0.65,h));',
      '  float s = max(dot(normalize(vDir), sunDir), 0.0);',
      '  col += vec3(1.0,0.62,0.28) * pow(s, 18.0) * 0.55;',   // wide sunset glow
      '  col += vec3(1.0,0.80,0.45) * pow(s, 220.0) * 1.6;',   // sun disc
      '  col += vec3(1.0,0.95,0.85) * pow(s, 1400.0) * 2.4;',  // hot core
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
  }));
scene.add(sky);

const sun = new THREE.DirectionalLight(0xffa860, 1.95);
sun.position.set(-320, 190, -900);
sun.castShadow = true;
sun.shadow.mapSize.set(1536, 1536);
sun.shadow.camera.left = -190; sun.shadow.camera.right = 190;
sun.shadow.camera.top = 190; sun.shadow.camera.bottom = -190;
sun.shadow.camera.near = 50; sun.shadow.camera.far = 2200;
sun.shadow.bias = -0.0006;
scene.add(sun); scene.add(sun.target);
scene.add(new THREE.HemisphereLight(0x7f9fe8, 0x4a2e24, 0.52));
const fill = new THREE.DirectionalLight(0x8fd8ff, 0.55); // cool bounce from behind the camera side
fill.position.set(520, 190, 920); scene.add(fill);

/* ============================== terrain ============================== */
{
  const SIZE = 4600, SEG = 300;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(0x33702b), cMeadow = new THREE.Color(0x598c36);
  const cForest = new THREE.Color(0x21502c), cRock = new THREE.Color(0x66536a);
  const cSnow = new THREE.Color(0xf4ecff), cSand = new THREE.Color(0xc29458);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i) - 200;
    const h = terrainH(x, z);
    pos.setY(i, h); pos.setZ(i, z);
    const slope = Math.abs(terrainH(x + 14, z) - h) + Math.abs(terrainH(x, z + 14) - h);
    c.copy(cGrass).lerp(cMeadow, clamp(noise2(x * 3, z * 3) * 0.5 + 0.5, 0, 1));
    c.lerp(cForest, smooth(40, 130, h) * 0.8);
    c.lerp(cSand, smooth(26, 8, Math.abs(x - riverX(z))) * 0.75);
    c.lerp(cRock, smooth(10, 55, slope) * 0.85);
    c.lerp(cRock, smooth(190, 300, h) * 0.65);
    c.lerp(cSnow, smooth(300, 410, h));
    const shade = 0.98 + noise2(x * 2.2, z * 2.2) * 0.035; // soft mottling, no facet sparkle
    colors[i * 3] = c.r * shade; colors[i * 3 + 1] = c.g * shade; colors[i * 3 + 2] = c.b * shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.95, metalness: 0.0 }));
  ground.receiveShadow = true;
  scene.add(ground);
}

/* river: a ribbon following the valley floor, catching the sunset */
{
  const pts = [];
  for (let z = 1150; z >= -1250; z -= 25) pts.push(z);
  const verts = [], idx = [];
  pts.forEach((z, i) => {
    const x = riverX(z), w = 17 + Math.sin(z * 0.01) * 4;
    const y = terrainH(x, z) + 1.6;
    verts.push(x - w, y, z, x + w, y, z);
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const river = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    color: 0x2e7fb8, roughness: 0.12, metalness: 0.55,
    emissive: 0x903c14, emissiveIntensity: 0.55 }));
  scene.add(river);
}

/* ============================== nature dressing (instanced) ============================== */
const dummy = new THREE.Object3D();
function scatter(count, accept) {
  const out = [];
  let guard = count * 30;
  while (out.length < count && guard-- > 0) {
    const x = (rand() * 2 - 1) * 1500, z = 1150 - rand() * 2500;
    const h = terrainH(x, z);
    if (accept(x, z, h)) out.push([x, h, z]);
  }
  return out;
}
{ // pine forest: two instanced meshes, ~1100 trees for one draw call each
  const spots = scatter(1100, (x, z, h) =>
    h > 9 && h < 215 && Math.abs(x - riverX(z)) > 34 &&
    Math.hypot(x - CASTLE.x, z - CASTLE.z) > 240 && Math.hypot(x, z - 720) > 90);
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.55, 0.9, 5, 10),
    new THREE.MeshStandardMaterial({ color: 0x5d3d24, roughness: 1 }), spots.length);
  const crown = new THREE.InstancedMesh(
    new THREE.SphereGeometry(4.6, 14, 11),
    new THREE.MeshStandardMaterial({ color: 0x1e5a2c, roughness: 0.9 }), spots.length);
  const crown2 = new THREE.InstancedMesh(
    new THREE.SphereGeometry(3.2, 13, 10),
    new THREE.MeshStandardMaterial({ color: 0x2a7a3a, roughness: 0.9 }), spots.length);
  spots.forEach(([x, h, z], i) => {
    const s = 0.75 + rand() * 1.15, rot = rand() * Math.PI * 2;
    dummy.position.set(x, h + 2.2 * s, z); dummy.rotation.set(0, rot, 0);
    dummy.scale.setScalar(s); dummy.updateMatrix(); trunk.setMatrixAt(i, dummy.matrix);
    dummy.position.y = h + 9.5 * s; dummy.scale.set(s, s * 1.55, s); dummy.updateMatrix();
    crown.setMatrixAt(i, dummy.matrix);
    dummy.position.y = h + 15.5 * s; dummy.scale.set(s, s * 1.5, s); dummy.updateMatrix();
    crown2.setMatrixAt(i, dummy.matrix); dummy.scale.setScalar(s);
  });
  crown.castShadow = false; // instanced shadows are the costly kind
  { const c = new THREE.Color();
    spots.forEach((_, i) => {
      c.setHSL(0.36 + rand() * 0.05, 0.5 + rand() * 0.25, 0.2 + rand() * 0.13);
      crown.setColorAt(i, c);
      c.offsetHSL(0.01, 0, 0.05); crown2.setColorAt(i, c);
    });
    crown.instanceColor.needsUpdate = true; crown2.instanceColor.needsUpdate = true; }
  scene.add(trunk, crown, crown2);
}
{ // boulders on the slopes
  const spots = scatter(240, (x, z, h) => h > 14 && Math.abs(x - riverX(z)) > 26);
  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(3.2, 1),
    new THREE.MeshStandardMaterial({ color: 0x8a7d88, roughness: 1 }), spots.length);
  spots.forEach(([x, h, z], i) => {
    dummy.position.set(x, h + 0.6, z);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.scale.set(0.5 + rand() * 1.8, 0.4 + rand() * 1.1, 0.5 + rand() * 1.8);
    dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix);
  });
  scene.add(rocks);
}
const clouds = [];
{ // sunset clouds: flattened instanced puffs drifting slowly
  const puffs = [];
  for (let i = 0; i < 46; i++) {
    const cx = (rand() * 2 - 1) * 1900, cy = 470 + rand() * 320, cz = 900 - rand() * 3000;
    const n = 3 + Math.floor(rand() * 4);
    for (let j = 0; j < n; j++)
      puffs.push([cx + (rand() * 2 - 1) * 70, cy + (rand() * 2 - 1) * 12, cz + (rand() * 2 - 1) * 34,
                  30 + rand() * 48]);
  }
  const cloudMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffc4a8, emissive: 0xb85a44, emissiveIntensity: 0.22,
      roughness: 1, transparent: true, opacity: 0.5 }), puffs.length);
  puffs.forEach(([x, y, z, s], i) => {
    dummy.position.set(x, y, z); dummy.rotation.set(0, rand() * 3, 0);
    dummy.scale.set(s, s * 0.42, s * 0.66); dummy.updateMatrix();
    cloudMesh.setMatrixAt(i, dummy.matrix);
  });
  scene.add(cloudMesh); clouds.push(cloudMesh);
}

/* ============================== village ============================== */
const chimneySmoke = [];
{
  // Houses are four InstancedMeshes (walls, roofs, doors, chimneys) + instanced
  // lit windows: the whole village costs 5 draw calls instead of ~340.
  const houseData = [];
  for (let i = 0; i < 34; i++) {
    const z = 260 - i * 19 - rand() * 12;
    const side = i % 2 === 0 ? 1 : -1;
    const x = riverX(z) + side * (52 + rand() * 95);
    const h = terrainH(x, z);
    if (h > 80) continue;
    houseData.push({ x, y: h - 0.4, z, rot: rand() * Math.PI * 2,
      w: 11 + rand() * 7, d: 10 + rand() * 6, hh: 7 + rand() * 4,
      wall: rand() > 0.5 ? 0xf0dfc2 : 0xe3c9a8,
      roof: rand() > 0.35 ? 0xa84a32 : 0x6e4a8f });
  }
  const n = houseData.length;
  const wallsIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ roughness: 0.9 }), n);
  const roofsIM = new THREE.InstancedMesh(new THREE.ConeGeometry(0.78, 6.5, 12),
    new THREE.MeshStandardMaterial({ roughness: 0.85 }), n);
  const doorsIM = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 3.6, 0.3),
    new THREE.MeshStandardMaterial({ color: 0x5d3d24, roughness: 1 }), n);
  const chimIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 4.4, 1.6),
    new THREE.MeshStandardMaterial({ color: 0x9a8a90, roughness: 1 }), n);
  const winMats = [];
  const col = new THREE.Color();
  houseData.forEach((hs, i) => {
    const cos = Math.cos(hs.rot), sin = Math.sin(hs.rot);
    const place = (lx, ly, lz) => [hs.x + lx * cos + lz * sin, hs.y + ly, hs.z - lx * sin + lz * cos];
    dummy.rotation.set(0, hs.rot, 0);
    dummy.position.set(hs.x, hs.y + hs.hh / 2, hs.z);
    dummy.scale.set(hs.w, hs.hh, hs.d); dummy.updateMatrix();
    wallsIM.setMatrixAt(i, dummy.matrix); wallsIM.setColorAt(i, col.setHex(hs.wall));
    dummy.position.set(hs.x, hs.y + hs.hh + 3.2, hs.z);
    dummy.rotation.set(0, hs.rot + Math.PI / 4, 0);
    dummy.scale.set(hs.w, 1, hs.d); // cone radius 0.78 -> 0.78*w by 0.78*d footprint
    dummy.updateMatrix();
    roofsIM.setMatrixAt(i, dummy.matrix); roofsIM.setColorAt(i, col.setHex(hs.roof));
    dummy.rotation.set(0, hs.rot, 0); dummy.scale.setScalar(1);
    dummy.position.set(...place(0, 1.8, hs.d / 2 + 0.1)); dummy.updateMatrix();
    doorsIM.setMatrixAt(i, dummy.matrix);
    dummy.position.set(...place(hs.w * 0.28, hs.hh + 4.6, 0)); dummy.updateMatrix();
    chimIM.setMatrixAt(i, dummy.matrix);
    for (let wn = 0; wn < 4; wn++) {
      const face = wn % 2 === 0 ? 1 : -1;
      const lx = (rand() * 2 - 1) * hs.w * 0.32, ly = 2.6 + rand() * (hs.hh - 3.6);
      dummy.position.set(...place(lx, ly, face * (hs.d / 2 + 0.06)));
      dummy.rotation.set(0, hs.rot + (face < 0 ? Math.PI : 0), 0);
      dummy.scale.setScalar(1); dummy.updateMatrix();
      winMats.push(dummy.matrix.clone());
    }
    if (i % 3 === 0) chimneySmoke.push(new THREE.Vector3(
      hs.x + cos * hs.w * 0.28, hs.y + hs.hh + 7.2, hs.z - sin * hs.w * 0.28));
  });
  wallsIM.castShadow = true; wallsIM.receiveShadow = true; roofsIM.castShadow = true;
  const winsIM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 1.9),
    new THREE.MeshStandardMaterial({ color: 0xffc766, emissive: 0xffa63d, emissiveIntensity: 2.2 }),
    winMats.length);
  winMats.forEach((m, i) => winsIM.setMatrixAt(i, m));
  scene.add(wallsIM, roofsIM, doorsIM, chimIM, winsIM);
  // a stone bridge over the river
  const bz = -60, bx = riverX(bz);
  const bridge = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xa79aa4, roughness: 0.95 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(86, 2.4, 9), stone);
  deck.position.y = 9; deck.castShadow = true; bridge.add(deck);
  for (const px of [-30, 0, 30]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(6, 12, 8), stone);
    pier.position.set(px, 3, 0); bridge.add(pier);
  }
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(86, 1.6, 0.8), stone);
    rail.position.set(0, 11.4, s * 4.1); bridge.add(rail);
  }
  bridge.position.set(bx, terrainH(bx, bz), bz);
  scene.add(bridge);
}

/* ============================== Camelot ============================== */
const torchFlames = [];
function bannerTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 192;
  const g = cv.getContext('2d');
  g.fillStyle = '#b01e2e'; g.fillRect(0, 0, 128, 192);
  g.strokeStyle = '#ffd76a'; g.lineWidth = 7; g.strokeRect(9, 9, 110, 174);
  g.fillStyle = '#ffd76a';
  g.beginPath(); // golden dragon-ish crest: a bold winged diamond, drawn in code
  g.moveTo(64, 34); g.lineTo(88, 78); g.lineTo(64, 122); g.lineTo(40, 78); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(40, 78); g.lineTo(14, 56); g.lineTo(30, 96); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(88, 78); g.lineTo(114, 56); g.lineTo(98, 96); g.closePath(); g.fill();
  g.fillStyle = '#274b9f'; g.beginPath(); g.arc(64, 78, 13, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding;
  return tex;
}
{
  const castle = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xb8aab4, roughness: 0.92 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x8d7f92, roughness: 0.95 });
  const roofBlue = new THREE.MeshStandardMaterial({ color: 0x274b9f, roughness: 0.6,
    emissive: 0x0d1c4a, emissiveIntensity: 0.5 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2b83d, roughness: 0.32, metalness: 0.75 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb84d, emissiveIntensity: 2.6 });
  const box = (w, h, d, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || stone);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; castle.add(m); return m;
  };
  // curtain walls + gatehouse facing the courtyard (south, +Z side)
  box(210, 34, 10, 0, 17, 96); box(210, 34, 10, 0, 17, -96);
  box(10, 34, 202, -105, 17, 0); box(10, 34, 202, 105, 17, 0);
  const battlementMats = [], castleWinMats = [];
  for (let i = -9; i <= 9; i++) { // battlements, instanced below
    if (Math.abs(i) > 1) battlementMats.push([i * 11, 37, 96]);
    battlementMats.push([i * 11, 37, -96]);
  }
  box(34, 52, 16, -26, 26, 100); box(34, 52, 16, 26, 26, 100); // gate towers base
  const gate = box(22, 30, 6, 0, 15, 102, new THREE.MeshStandardMaterial({ color: 0x2a1a30, roughness: 1 }));
  gate.castShadow = false;
  // the keep
  box(86, 96, 70, 0, 48, -18);
  box(96, 10, 80, 0, 100, -18, stoneDark);
  const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(62, 44, 12), roofBlue);
  keepRoof.position.set(0, 127, -18); keepRoof.rotation.y = Math.PI / 4;
  keepRoof.scale.set(1, 1, 0.82); keepRoof.castShadow = true; castle.add(keepRoof);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.2, 26, 14), gold);
  spire.position.set(0, 160, -18); castle.add(spire);
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(4.6, 1),
    new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x37b6ff, emissiveIntensity: 1.6,
      roughness: 0.2, metalness: 0.1 }));
  orb.position.set(0, 178, -18); castle.add(orb); castle.userData.orb = orb;
  // corner towers with blue conical roofs
  for (const [tx, tz, th] of [[-105, 96, 74], [105, 96, 74], [-105, -96, 88], [105, -96, 88],
                              [-52, -52, 118], [52, -52, 118], [-26, 100, 84], [26, 100, 84]]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(13, 15, th, 24), stone);
    tower.position.set(tx, th / 2, tz); tower.castShadow = true; tower.receiveShadow = true;
    castle.add(tower);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(17.5, 34, 24), roofBlue);
    cone.position.set(tx, th + 17, tz); cone.castShadow = true; castle.add(cone);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(2.1, 16, 12), gold);
    tip.position.set(tx, th + 35.5, tz); castle.add(tip);
    for (let wn = 0; wn < 3; wn++) {
      const a = Math.atan2(-tz, -tx) + (rand() - 0.5) * 0.9; // face roughly south/outward
      dummy.position.set(tx + Math.sin(a + Math.PI) * 13.6, th * (0.45 + wn * 0.2),
                         tz + Math.cos(a + Math.PI) * 13.6);
      dummy.scale.set(3.4, 5.4, 1);
      dummy.lookAt(dummy.position.x * 2 - tx, dummy.position.y, dummy.position.z * 2 - tz + 400);
      dummy.updateMatrix();
      castleWinMats.push(dummy.matrix.clone());
    }
  }
  // keep windows in a lit grid on the south face
  for (let r = 0; r < 5; r++) for (let col = -3; col <= 3; col++) {
    if (rand() < 0.22) continue;
    dummy.position.set(col * 11.5, 24 + r * 16, 17.4);
    dummy.rotation.set(0, 0, 0); dummy.scale.set(4.6, 7.5, 1); dummy.updateMatrix();
    castleWinMats.push(dummy.matrix.clone());
  }
  const battlementsIM = new THREE.InstancedMesh(new THREE.BoxGeometry(6, 6, 4), stoneDark,
    battlementMats.length);
  battlementMats.forEach(([bx, by, bz], i) => {
    dummy.position.set(bx, by, bz); dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1); dummy.updateMatrix();
    battlementsIM.setMatrixAt(i, dummy.matrix);
  });
  battlementsIM.castShadow = true; castle.add(battlementsIM);
  const castleWinsIM = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), winMat,
    castleWinMats.length);
  castleWinMats.forEach((m, i) => castleWinsIM.setMatrixAt(i, m));
  castle.add(castleWinsIM);
  // banners on the gatehouse and keep
  const bTex = bannerTexture();
  const bMat = new THREE.MeshStandardMaterial({ map: bTex, side: THREE.DoubleSide, roughness: 0.9 });
  for (const [bx, by, bz, s] of [[-26, 40, 108.6, 1], [26, 40, 108.6, 1], [0, 74, 17.6, 1.7]]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(13 * s, 20 * s, 6, 8), bMat);
    banner.position.set(bx, by, bz); castle.add(banner);
    torchFlames.push({ banner, base: banner.geometry.attributes.position.array.slice() });
  }
  castle.position.copy(CASTLE).setY(24);
  scene.add(castle);
  scene.userData.castleOrb = orb;

  // landing courtyard: stone disc, red carpet, torches, glowing target ring
  const court = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(46, 50, 4, 28),
    new THREE.MeshStandardMaterial({ color: 0x9c8fa0, roughness: 0.9 }));
  disc.position.y = -2; disc.receiveShadow = true; court.add(disc);
  const carpet = new THREE.Mesh(new THREE.BoxGeometry(17, 0.5, 96),
    new THREE.MeshStandardMaterial({ color: 0x9c1626, roughness: 0.95 }));
  carpet.position.set(0, 0.28, 16); carpet.receiveShadow = true; court.add(carpet);
  const trim = new THREE.Mesh(new THREE.TorusGeometry(30, 0.85, 6, 44),
    new THREE.MeshStandardMaterial({ color: 0xffd76a, emissive: 0xffa63d, emissiveIntensity: 1.1,
      roughness: 0.35, metalness: 0.6 }));
  trim.rotation.x = Math.PI / 2; trim.position.y = 0.5; court.add(trim);
  court.userData.trim = trim;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 1 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    const tx = Math.cos(a) * 41, tz = Math.sin(a) * 41;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 9, 14), poleMat);
    pole.position.set(tx, 4.5, tz); pole.castShadow = true; court.add(pole);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 0.9, 1.4, 14),
      new THREE.MeshStandardMaterial({ color: 0x6e5a3a, roughness: 0.6, metalness: 0.6 }));
    bowl.position.set(tx, 9.4, tz); court.add(bowl);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(1.45, 4.6, 12),
      new THREE.MeshStandardMaterial({ color: 0xffb84d, emissive: 0xff7a1e, emissiveIntensity: 3.2,
        transparent: true, opacity: 0.92 }));
    flame.position.set(tx, 12.2, tz); court.add(flame);
    torchFlames.push({ flame, phase: rand() * 9 });
  }
  const courtLight = new THREE.PointLight(0xff9a4d, 1.5, 190, 1.6);
  courtLight.position.set(0, 26, 0); court.add(courtLight);
  court.position.copy(PAD);
  scene.add(court);
  scene.userData.courtTrim = trim;
}

/* ============================== the golden dragon + Arthur ============================== */
const MAT = {
  gold: new THREE.MeshStandardMaterial({ color: 0xdd982e, roughness: 0.38, metalness: 0.55 }),
  goldBright: new THREE.MeshStandardMaterial({ color: 0xf2bc4a, roughness: 0.3, metalness: 0.62 }),
  belly: new THREE.MeshStandardMaterial({ color: 0xf6e3b8, roughness: 0.55, metalness: 0.25 }),
  membrane: new THREE.MeshStandardMaterial({ color: 0x9c3d10, roughness: 0.8, metalness: 0.05,
    side: THREE.DoubleSide, transparent: true, opacity: 0.97,
    emissive: 0x6e2806, emissiveIntensity: 0.4 }),
  horn: new THREE.MeshStandardMaterial({ color: 0xf3ead2, roughness: 0.5 }),
  armor: new THREE.MeshStandardMaterial({ color: 0xd9a83e, roughness: 0.3, metalness: 0.78 }),
  armorBlue: new THREE.MeshStandardMaterial({ color: 0x2e4a7a, roughness: 0.5, metalness: 0.35 }),
  cape: new THREE.MeshStandardMaterial({ color: 0x8e1a28, roughness: 0.92, side: THREE.DoubleSide }),
  skin: new THREE.MeshStandardMaterial({ color: 0xe8b48c, roughness: 0.75 }),
  hair: new THREE.MeshStandardMaterial({ color: 0x33200f, roughness: 0.95 }),
  leather: new THREE.MeshStandardMaterial({ color: 0x5d3d24, roughness: 0.95 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xc9d4e2, roughness: 0.28, metalness: 0.85 }),
};
function part(geo, mat, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.castShadow = true;
  (parent || dragon).add(m); return m;
}
// The dragon faces -Z (its head at -Z), Arthur sits amidships, cape streaming to +Z.
const dragon = new THREE.Group();
const dragonBody = new THREE.Group(); dragon.add(dragonBody);
{
  const body = part(new THREE.SphereGeometry(3.1, 24, 18), MAT.gold, 0, 0, 0.6, dragonBody);
  body.scale.set(0.92, 0.88, 2.15);
  const chest = part(new THREE.SphereGeometry(2.9, 24, 18), MAT.goldBright, 0, 0.25, -3.4, dragonBody);
  chest.scale.set(0.95, 0.95, 1.25);
  const belly = part(new THREE.SphereGeometry(2.7, 12, 10), MAT.belly, 0, -1.15, -0.6, dragonBody);
  belly.scale.set(0.78, 0.72, 2.0);
  for (let i = 0; i < 6; i++) { // belly plates
    const plate = part(new THREE.TorusGeometry(2.15 - i * 0.12, 0.22, 5, 14, Math.PI), MAT.belly,
      0, -0.7, -4.6 + i * 1.75, dragonBody);
    plate.rotation.z = Math.PI; plate.rotation.y = 0; plate.scale.set(1, 0.82, 1);
  }
  // neck: tapering segments rising to the head
  const neckPts = [[0, 0.9, -6.2, 2.15], [0, 1.9, -8.4, 1.8], [0, 2.8, -10.4, 1.5], [0, 3.4, -12.1, 1.28]];
  for (const [x, y, z, r] of neckPts) {
    const seg = part(new THREE.SphereGeometry(r, 12, 10), MAT.gold, x, y, z, dragonBody);
    seg.scale.set(0.9, 0.95, 1.35);
  }
  // dorsal spikes from head to tail
  for (let i = 0; i < 15; i++) {
    const t = i / 14, z = -12.4 + t * 24, y = 4.6 - Math.sin(t * Math.PI) * -0.4 - t * 2.6;
    const spike = part(new THREE.ConeGeometry(0.34 - t * 0.12, 1.45 - Math.abs(t - 0.35) * 1.2, 12),
      MAT.horn, 0, Math.max(y, 1.2), z, dragonBody);
    spike.rotation.x = 0.5;
  }
  // tail: chained segments with a spade tip, animated in the loop
  dragon.userData.tail = [];
  let parent = dragonBody, pz = 6.4;
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Group(); seg.position.set(0, -i * 0.13, i === 0 ? pz : 1.85);
    const r = 1.75 - i * 0.26;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), MAT.gold);
    mesh.scale.set(0.88, 0.82, 2.1); mesh.castShadow = true; seg.add(mesh);
    parent.add(seg); dragon.userData.tail.push(seg); parent = seg;
  }
  const spade = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.4, 12), MAT.goldBright);
  spade.position.set(0, 0.4, 3.6); spade.rotation.x = Math.PI / 2.4; spade.scale.set(1, 1, 0.32);
  spade.castShadow = true; parent.add(spade);
  // tucked legs with claws
  for (const s of [-1, 1]) for (const zz of [-3.6, 3.9]) {
    const thigh = part(new THREE.SphereGeometry(1.55, 10, 8), MAT.gold, s * 2.5, -1.7, zz, dragonBody);
    thigh.scale.set(0.8, 1.05, 1.5);
    const shin = part(new THREE.CylinderGeometry(0.55, 0.42, 3.4, 14), MAT.goldBright, s * 2.9, -3.1, zz + 0.9, dragonBody);
    shin.rotation.x = 1.15;
    for (let toe = -1; toe <= 1; toe++) {
      const claw = part(new THREE.ConeGeometry(0.24, 1.25, 12), MAT.horn,
        s * 2.9 + toe * 0.55, -3.9, zz + 2.9, dragonBody);
      claw.rotation.x = Math.PI / 2.15;
    }
  }
}
/* head */
const dragonHead = new THREE.Group();
dragonHead.position.set(0, 3.7, -13.2); dragonBody.add(dragonHead);
{
  const skull = part(new THREE.SphereGeometry(1.65, 22, 16), MAT.gold, 0, 0.25, 0, dragonHead);
  skull.scale.set(0.92, 0.9, 1.3);
  const snout = part(new THREE.SphereGeometry(1.25, 18, 13), MAT.goldBright, 0, -0.12, -2.5, dragonHead);
  snout.scale.set(0.78, 0.58, 1.55);
    const nose = part(new THREE.SphereGeometry(0.95, 10, 8), MAT.gold, 0, 0.22, -4.0, dragonHead);
  nose.scale.set(1.05, 0.75, 1.1);
  const jaw = part(new THREE.SphereGeometry(1.05, 16, 11), MAT.belly, 0, -1.02, -2.3, dragonHead);
  jaw.scale.set(0.72, 0.3, 1.55);
  dragonHead.userData.jaw = jaw;
  for (const s of [-1, 1]) {
    const horn = part(new THREE.ConeGeometry(0.4, 3.6, 12), MAT.horn, s * 1.05, 1.35, 1.3, dragonHead);
    horn.rotation.x = 1.92; horn.rotation.z = -s * 0.34;
    const ear = part(new THREE.ConeGeometry(0.85, 2.6, 12), MAT.membrane, s * 1.75, 0.55, 0.9, dragonHead);
    ear.rotation.z = s * 1.85; ear.scale.set(1, 1, 0.3);
    const eye = part(new THREE.SphereGeometry(0.34, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffc233, emissive: 0xff9500, emissiveIntensity: 2.4 }),
      s * 1.18, 0.62, -1.15, dragonHead);
    eye.castShadow = false;
    const brow = part(new THREE.BoxGeometry(0.95, 0.34, 1.15), MAT.gold, s * 1.2, 1.06, -1.2, dragonHead);
    brow.rotation.z = -s * 0.3;
    const nostril = part(new THREE.SphereGeometry(0.2, 7, 6), MAT.leather, s * 0.52, 0.42, -4.75, dragonHead);
    nostril.castShadow = false;
    for (let tooth = 0; tooth < 4; tooth++) {
      const t = part(new THREE.ConeGeometry(0.15, 0.62, 12), MAT.horn,
        s * (0.72 - tooth * 0.05), -0.92, -3.9 + tooth * 0.85, dragonHead);
      t.rotation.x = Math.PI;
    }
  }
  const crest = part(new THREE.ConeGeometry(0.5, 2.2, 12), MAT.horn, 0, 1.85, -0.4, dragonHead);
  crest.rotation.x = 0.55;
}
/* wings: scalloped membrane on a bone frame, flapped from the shoulder */
function buildWing(side) {
  const wing = new THREE.Group();
  wing.position.set(side * 2.3, 2.1, -2.6);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(side * 7.5, 2.6);            // leading edge to the wrist
  shape.lineTo(side * 16.5, 3.4);           // to the wingtip
  shape.quadraticCurveTo(side * 13.2, -2.6, side * 10.6, -1.2);  // scalloped trailing edge
  shape.quadraticCurveTo(side * 8.4, -5.6, side * 6.0, -3.8);
  shape.quadraticCurveTo(side * 4.2, -7.2, side * 2.0, -5.0);
  shape.quadraticCurveTo(side * 0.8, -2.4, 0, 0);
  const membrane = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), MAT.membrane);
  membrane.rotation.x = -Math.PI / 2 + 0.06; // lie flat: shape Y becomes -Z (backwards)
  membrane.castShadow = true;
  wing.add(membrane);
  // arm bones along the leading edge, finger struts fanning to the scallops
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.55, 8.0, 14), MAT.gold);
  arm.position.set(side * 3.7, 0.16, -0.95); arm.rotation.z = side * (Math.PI / 2 - 0.24);
  arm.castShadow = true; wing.add(arm);
  const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.32, 8.2, 14), MAT.goldBright);
  fore.position.set(side * 11.4, 0.16, -2.25); fore.rotation.z = side * (Math.PI / 2 - 0.09);
  fore.castShadow = true; wing.add(fore);
  const claw = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.7, 12), MAT.horn);
  claw.position.set(side * 7.5, 0.5, -2.1); claw.rotation.x = -0.7; wing.add(claw);
  for (const [fx, fz] of [[10.2, 0.6], [6.0, 2.2], [2.0, 3.2]]) {
    const len = Math.hypot(fx - 7.5, fz + 1.9);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, len, 14), MAT.gold);
    strut.position.set(side * (7.5 + fx) / 2, 0.1, (-1.9 + fz) / 2);
    strut.rotation.order = 'YXZ';
    strut.rotation.y = Math.atan2(fz + 1.9, side * (fx - 7.5)) * (side > 0 ? 1 : -1) * -1 + (side < 0 ? Math.PI : 0);
    strut.rotation.z = Math.PI / 2;
    wing.add(strut);
  }
  dragonBody.add(wing);
  return wing;
}
const wingL = buildWing(-1), wingR = buildWing(1);

/* Arthur: gold/blue armour, red cape, sheathed sword, seated with the reins */
const arthur = new THREE.Group();
arthur.position.set(0, 3.1, -0.4); arthur.scale.setScalar(1.24); dragonBody.add(arthur);
let capeMesh, capeBase;
{
  const saddle = part(new THREE.BoxGeometry(3.4, 0.7, 4.4), MAT.leather, 0, -0.5, 0.3, arthur);
  saddle.rotation.x = 0.06;
  const hips = part(new THREE.SphereGeometry(1.25, 16, 12), MAT.armorBlue, 0, 0.55, 0.55, arthur);
  hips.scale.set(1.05, 0.8, 1.0);
  const torso = part(new THREE.SphereGeometry(1.5, 20, 15), MAT.armorBlue, 0, 2.05, 0.25, arthur);
  torso.scale.set(1.14, 1.18, 0.9); torso.rotation.x = -0.14;
  const chestPlate = part(new THREE.SphereGeometry(1.32, 13, 11), MAT.goldBright, 0, 2.35, -0.28, arthur);
  chestPlate.scale.set(0.96, 1.12, 0.62); chestPlate.rotation.x = -0.14;
  // blue emblem with a gold star on the chest
  const emblem = part(new THREE.CylinderGeometry(0.62, 0.62, 0.22, 18), MAT.armorBlue, 0, 2.62, -1.12, arthur);
  emblem.rotation.x = Math.PI / 2 - 0.14;
  const star = part(new THREE.ConeGeometry(0.34, 0.3, 12), MAT.goldBright, 0, 2.62, -1.3, arthur);
  star.rotation.x = -Math.PI / 2 - 0.14;
  const belt = part(new THREE.TorusGeometry(1.32, 0.24, 6, 16), MAT.leather, 0, 1.02, 0.42, arthur);
  belt.rotation.x = Math.PI / 2 - 0.1; belt.scale.set(1, 0.85, 1);
  for (const s of [-1, 1]) {
    const pauldron = part(new THREE.SphereGeometry(0.94, 16, 12), MAT.armorBlue, s * 1.86, 3.22, 0.18, arthur);
    pauldron.scale.set(1, 0.82, 1);
    const upperArm = part(new THREE.CylinderGeometry(0.44, 0.38, 2.3, 14), MAT.armor, s * 2.0, 2.15, -0.35, arthur);
    upperArm.rotation.z = s * 0.42; upperArm.rotation.x = -0.55;
    const forearm = part(new THREE.CylinderGeometry(0.36, 0.3, 2.2, 14), MAT.armor, s * 1.55, 1.35, -1.85, arthur);
    forearm.rotation.x = -1.15; forearm.rotation.z = s * 0.18;
    const hand = part(new THREE.SphereGeometry(0.42, 9, 8), MAT.skin, s * 1.32, 1.28, -2.95, arthur);
    hand.scale.set(0.9, 0.75, 1.25);
    // legs gripping the dragon's flanks
    const thigh = part(new THREE.CylinderGeometry(0.58, 0.48, 2.9, 14), MAT.armor, s * 1.95, 0.15, -0.75, arthur);
    thigh.rotation.z = s * 0.78; thigh.rotation.x = -0.7;
    const shin = part(new THREE.CylinderGeometry(0.42, 0.34, 2.7, 14), MAT.armor, s * 2.85, -1.15, -0.15, arthur);
    shin.rotation.x = 0.5; shin.rotation.z = s * 0.22;
    const boot = part(new THREE.BoxGeometry(0.62, 0.5, 1.55), MAT.leather, s * 3.0, -2.35, -0.85, arthur);
    boot.rotation.x = 0.25;
  }
  // head: shoulder-length brown hair, full beard, confident grin
  const head = new THREE.Group(); head.position.set(0, 4.15, -0.05); head.scale.setScalar(1.52); arthur.add(head);
  arthur.userData.head = head;
  const skull = part(new THREE.SphereGeometry(0.98, 14, 12), MAT.skin, 0, 0.25, 0, head);
  skull.scale.set(0.92, 1.08, 0.98);
  const hairTop = part(new THREE.SphereGeometry(1.06, 14, 12), MAT.hair, 0, 0.52, 0.34, head);
  hairTop.scale.set(0.98, 1.0, 1.02);
  const faceCut = part(new THREE.SphereGeometry(0.94, 14, 12), MAT.skin, 0, 0.12, -0.34, head);
  faceCut.scale.set(0.86, 1.02, 0.9);
  for (const s of [-1, 1]) {
    const lock = part(new THREE.BoxGeometry(0.42, 2.3, 0.85), MAT.hair, s * 0.92, -0.75, 0.28, head);
    lock.rotation.z = s * 0.1;
    const eyeW = part(new THREE.SphereGeometry(0.24, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }), s * 0.37, 0.32, -1.0, head);
    eyeW.scale.set(0.95, 1.25, 0.55); eyeW.castShadow = false;
    const eye = part(new THREE.SphereGeometry(0.155, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0x9a5a18, roughness: 0.25,
        emissive: 0x5a3008, emissiveIntensity: 0.5 }), s * 0.37, 0.3, -1.12, head);
    eye.scale.set(0.95, 1.3, 0.5); eye.castShadow = false;
    const blush = part(new THREE.SphereGeometry(0.2, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf2a0a0, roughness: 0.9 }), s * 0.68, -0.12, -0.92, head);
    blush.scale.set(1, 0.62, 0.35); blush.castShadow = false;
    const brow = part(new THREE.BoxGeometry(0.42, 0.11, 0.12), MAT.hair, s * 0.37, 0.58, -1.08, head);
    brow.rotation.z = -s * 0.14;
  }
  const hairBack = part(new THREE.SphereGeometry(1.02, 12, 10), MAT.hair, 0, -0.72, 0.62, head);
  hairBack.scale.set(0.95, 1.45, 0.62);
  hairBack.rotation.x = 0.16;
  const beard = part(new THREE.SphereGeometry(0.88, 12, 10), MAT.hair, 0, -0.52, -0.52, head);
  beard.scale.set(0.9, 1.05, 0.78);
  const chinSkin = part(new THREE.SphereGeometry(0.62, 11, 9), MAT.skin, 0, -0.18, -0.78, head);
  chinSkin.scale.set(0.85, 0.8, 0.7);
  const nose = part(new THREE.ConeGeometry(0.2, 0.55, 12), MAT.skin, 0, 0.02, -1.18, head);
  nose.rotation.x = -Math.PI / 2.3;
  const grin = part(new THREE.TorusGeometry(0.34, 0.075, 5, 10, Math.PI * 0.85),
    new THREE.MeshStandardMaterial({ color: 0x8a4a3a, roughness: 0.7 }), 0, -0.34, -1.14, head);
  grin.rotation.z = Math.PI + 0.24; grin.castShadow = false;
  const circlet = part(new THREE.TorusGeometry(1.0, 0.13, 6, 20), MAT.goldBright, 0, 0.78, 0.12, head);
  circlet.rotation.x = Math.PI / 2 - 0.22;
  const gem = part(new THREE.OctahedronGeometry(0.24, 0), MAT.armorBlue, 0, 0.92, -0.92, head);
  gem.castShadow = false;
  // sheathed sword at the left hip, real proportion
  const scabbard = part(new THREE.BoxGeometry(0.34, 0.5, 4.6), MAT.leather, -1.75, 0.35, 1.15, arthur);
  scabbard.rotation.x = 0.32; scabbard.rotation.z = 0.18;
  const guard = part(new THREE.BoxGeometry(1.35, 0.2, 0.34), MAT.armorBlue, -1.98, 1.12, -0.72, arthur);
  guard.rotation.x = 0.32;
  const grip = part(new THREE.CylinderGeometry(0.17, 0.17, 1.05, 14), MAT.leather, -2.02, 1.42, -0.95, arthur);
  grip.rotation.x = 0.32 + Math.PI / 2.6;
  const pommel = part(new THREE.SphereGeometry(0.3, 9, 8), MAT.goldBright, -2.08, 1.78, -1.22, arthur);
  pommel.scale.set(1, 0.85, 1);
  // the red cape, cloth-waved every frame
  const capeGeo = new THREE.PlaneGeometry(4.6, 8.2, 8, 12);
  capeBase = capeGeo.attributes.position.array.slice();
  capeMesh = new THREE.Mesh(capeGeo, MAT.cape);
  capeMesh.position.set(0, 2.0, 1.7);
  capeMesh.rotation.x = 0.92;
  capeMesh.castShadow = true;
  arthur.add(capeMesh);
  for (const s of [-1, 1]) { // gold cape clasps
    const clasp = part(new THREE.SphereGeometry(0.3, 9, 8), MAT.goldBright, s * 1.35, 3.3, -0.72, arthur);
    clasp.scale.set(1, 1, 0.6);
  }
  // reins from Arthur's hands to the dragon's neck
  const reinMat = new THREE.LineBasicMaterial({ color: 0x3a2415 });
  for (const s of [-1, 1]) {
    const pts = [new THREE.Vector3(s * 1.32, 1.3, -2.95),
                 new THREE.Vector3(s * 1.7, 0.4, -6.4),
                 new THREE.Vector3(s * 1.35, 1.5, -10.6)];
    const rein = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), reinMat);
    arthur.add(rein);
  }
}
/* the Recording Crystal: hexagonal honeycomb sphere floating by Arthur's head,
   red live dot blinking, never in his hand */
const crystal = new THREE.Group();
{
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.12, 1),
    new THREE.MeshStandardMaterial({ color: 0x7fd4ff, emissive: 0x2fa8ff, emissiveIntensity: 1.25,
      roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88, flatShading: true }));
  const honeycomb = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 1),
    new THREE.MeshBasicMaterial({ color: 0xdff6ff, wireframe: true, transparent: true, opacity: 0.75 }));
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0),
    new THREE.MeshStandardMaterial({ color: 0xeaf9ff, emissive: 0x9fe0ff, emissiveIntensity: 2.6, flatShading: true }));
  const liveDot = new THREE.Mesh(new THREE.SphereGeometry(0.17, 9, 8),
    new THREE.MeshStandardMaterial({ color: 0xff2e4d, emissive: 0xff2e4d, emissiveIntensity: 3 }));
  liveDot.position.set(0.78, 0.88, -0.6); liveDot.scale.setScalar(1.35);
  const glow = new THREE.PointLight(0x66ccff, 1.15, 26, 1.8);
  crystal.add(shell, honeycomb, core, liveDot, glow);
  crystal.userData = { shell, honeycomb, core, liveDot };
  crystal.position.set(3.1, 7.6, -1.6);
  dragon.add(crystal);
}

/* ============================== character select ==============================
   Four riders, four mounts, one live stream:
   Arthur on the golden dragon, Merlin on a pegasus, Lenora on a dragon of
   black mist, Morgana on a translucent lilac dragon of pure magic. */
const CHARACTERS = [
  { id: 'arthur', name: 'Arthur', mount: 'Dragão Dourado',
    gold: 0xdd982e, goldBright: 0xf2bc4a, belly: 0xf6e3b8, membrane: 0x7e2c0c,
    opacity: 1, emissive: 0x6e2806, emissiveI: 0.4, trail: 0xffb84d },
  { id: 'merlin', name: 'Merlin', mount: 'Pegasus',
    gold: 0xf3ead8, goldBright: 0xffffff, belly: 0xe8dcc4, membrane: 0xf6efdd,
    opacity: 1, emissive: 0x8a7a5a, emissiveI: 0.12, trail: 0xfff2cc },
  { id: 'lenora', name: 'Lenora', mount: 'Dragão de Névoa',
    gold: 0x1a1420, goldBright: 0x2c2136, belly: 0x120e18, membrane: 0x0d0a12,
    opacity: 0.62, emissive: 0x1c1030, emissiveI: 0.5, trail: 0x241a30 },
  { id: 'morgana', name: 'Morgana', mount: 'Dragão de Magia',
    gold: 0x9a68d8, goldBright: 0xbd94f2, belly: 0xd8b8ff, membrane: 0x7e44c2,
    opacity: 0.74, emissive: 0x7a3fd0, emissiveI: 0.85, trail: 0xc99aff },
];
let currentChar = 0;
// parts only a dragon has (horns, spikes, teeth, claws): hidden on the pegasus
const dragonOnly = [];
dragonBody.traverse(o => { if (o.isMesh && o.material === MAT.horn) dragonOnly.push(o); });
// pegasus dressing: mane, feather rows on the wings, horse ears
const pegasusExtras = new THREE.Group(); pegasusExtras.visible = false; dragonBody.add(pegasusExtras);
{
  const maneMat = new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.9 });
  for (let i = 0; i < 7; i++) {
    const tuft = part(new THREE.ConeGeometry(0.55, 2.6, 12), maneMat,
      0, 4.9 - i * 0.55, -12.6 + i * 1.15, pegasusExtras);
    tuft.rotation.x = 0.85; tuft.scale.set(0.55, 1, 1);
  }
  for (const s of [-1, 1]) {
    const ear = part(new THREE.ConeGeometry(0.34, 1.5, 12), MAT.gold, s * 0.85, 2.1, -12.4, pegasusExtras);
    ear.rotation.z = -s * 0.25;
  }
}
const featherGroups = [];
for (const [wing, side] of [[wingL, -1], [wingR, 1]]) {
  const feathers = new THREE.Group(); feathers.visible = false; wing.add(feathers);
  const featherMat = new THREE.MeshStandardMaterial({ color: 0xfaf3e2, roughness: 0.85,
    side: THREE.DoubleSide });
  for (let row = 0; row < 3; row++) for (let i = 0; i < 7; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.85 - row * 0.14, 5.2 - row * 0.9, 12), featherMat);
    f.position.set(side * (2.6 + i * 1.95), 0.22 + row * 0.16, 1.4 + row * 1.15 - i * 0.32);
    f.rotation.set(Math.PI / 2 - 0.32, 0, side * 0.5);
    f.scale.set(1, 1, 0.24); f.castShadow = true; feathers.add(f);
  }
  featherGroups.push(feathers);
}
function buildRider(cfg) {
  const g = new THREE.Group();
  g.position.set(0, 3.1, -0.4); g.scale.setScalar(1.24); g.visible = false;
  dragonBody.add(g);
  const cloth = new THREE.MeshStandardMaterial({ color: cfg.cloth, roughness: 0.85 });
  const cloth2 = new THREE.MeshStandardMaterial({ color: cfg.cloth2, roughness: 0.8 });
  const skin = new THREE.MeshStandardMaterial({ color: cfg.skin, roughness: 0.72 });
  const hairM = new THREE.MeshStandardMaterial({ color: cfg.hair, roughness: 0.92 });
  const hips = part(new THREE.SphereGeometry(1.22, 16, 12), cloth2, 0, 0.55, 0.55, g);
  hips.scale.set(1.02, 0.8, 1);
  const torso = part(new THREE.SphereGeometry(1.46, 20, 15), cloth, 0, 2.05, 0.25, g);
  torso.scale.set(cfg.slim ? 0.94 : 1.1, 1.16, 0.88); torso.rotation.x = -0.14;
  const belt = part(new THREE.TorusGeometry(1.28, 0.22, 6, 16), MAT.leather, 0, 1.02, 0.42, g);
  belt.rotation.x = Math.PI / 2 - 0.1; belt.scale.set(1, 0.85, 1);
  for (const s of [-1, 1]) {
    const shoulder = part(new THREE.SphereGeometry(0.88, 14, 11), cloth2, s * 1.78, 3.2, 0.18, g);
    shoulder.scale.set(1, 0.82, 1);
    const arm = part(new THREE.CylinderGeometry(0.4, 0.34, 2.3, 14), cloth, s * 1.95, 2.15, -0.35, g);
    arm.rotation.z = s * 0.42; arm.rotation.x = -0.55;
    const fore = part(new THREE.CylinderGeometry(0.33, 0.28, 2.2, 14), cloth, s * 1.52, 1.35, -1.85, g);
    fore.rotation.x = -1.15; fore.rotation.z = s * 0.18;
    const hand = part(new THREE.SphereGeometry(0.4, 10, 8), skin, s * 1.3, 1.28, -2.95, g);
    hand.scale.set(0.9, 0.75, 1.25);
    const thigh = part(new THREE.CylinderGeometry(0.54, 0.45, 2.9, 14), cloth2, s * 1.92, 0.15, -0.75, g);
    thigh.rotation.z = s * 0.78; thigh.rotation.x = -0.7;
    const shin = part(new THREE.CylinderGeometry(0.4, 0.32, 2.7, 14), cloth2, s * 2.82, -1.15, -0.15, g);
    shin.rotation.x = 0.5; shin.rotation.z = s * 0.22;
    const boot = part(new THREE.BoxGeometry(0.6, 0.48, 1.5), MAT.leather, s * 2.98, -2.35, -0.85, g);
    boot.rotation.x = 0.25;
    const pts = [new THREE.Vector3(s * 1.3, 1.3, -2.95),
                 new THREE.Vector3(s * 1.7, 0.4, -6.4),
                 new THREE.Vector3(s * 1.35, 1.5, -10.6)];
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x3a2415 })));
  }
  const head = new THREE.Group(); head.position.set(0, 4.1, -0.05); head.scale.setScalar(1.58); g.add(head);
  g.userData.head = head;
  const skull = part(new THREE.SphereGeometry(0.96, 18, 14), skin, 0, 0.25, 0, head);
  skull.scale.set(0.9, 1.06, 0.96);
  const hairTop = part(new THREE.SphereGeometry(1.04, 18, 14), hairM, 0, 0.55, 0.36, head);
  hairTop.scale.set(0.97, 1.0, 1.0);
  const face = part(new THREE.SphereGeometry(0.92, 18, 14), skin, 0, 0.1, -0.36, head);
  face.scale.set(0.84, 1.0, 0.88);
  for (const s of [-1, 1]) {
    const eyeW = part(new THREE.SphereGeometry(0.25, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }), s * 0.36, 0.32, -0.98, head);
    eyeW.scale.set(0.95, 1.28, 0.55); eyeW.castShadow = false;
    const eye = part(new THREE.SphereGeometry(0.165, 12, 10),
      new THREE.MeshStandardMaterial({ color: cfg.eyes, roughness: 0.25,
        emissive: cfg.eyes, emissiveIntensity: (cfg.eyeGlow || 0) + 0.35 }), s * 0.36, 0.3, -1.1, head);
    eye.scale.set(0.95, 1.32, 0.5); eye.castShadow = false;
    const blush = part(new THREE.SphereGeometry(0.2, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf2a0a0, roughness: 0.9 }), s * 0.66, -0.14, -0.9, head);
    blush.scale.set(1, 0.62, 0.35); blush.castShadow = false;
    const brow = part(new THREE.BoxGeometry(0.44, 0.1, 0.12), hairM, s * 0.37, 0.68, -1.02, head);
    brow.rotation.z = -s * (cfg.hood ? 0.28 : 0.12); brow.castShadow = false;
    if (cfg.longHair) {
      for (let w = 0; w < 5; w++) {
        const wave = part(new THREE.SphereGeometry(0.42 - w * 0.03, 12, 10), hairM,
          s * (0.92 + Math.sin(w * 1.7) * 0.14), -0.35 - w * 0.62, 0.28, head);
        wave.scale.set(0.9, 1.25, 0.95);
      }
      const lock = part(new THREE.BoxGeometry(0.4, 2.6, 0.72), hairM, s * 0.88, -1.3, 0.42, head);
      lock.rotation.z = s * 0.08;
      if (cfg.hairTips) {
        const tip = part(new THREE.BoxGeometry(0.46, 0.85, 0.82),
          new THREE.MeshStandardMaterial({ color: cfg.hairTips, roughness: 0.9 }),
          s * 0.98, -2.55, 0.3, head);
        tip.rotation.z = s * 0.08;
      }
    }
  }
  const nose = part(new THREE.ConeGeometry(0.19, 0.52, 12), skin, 0, 0.02, -1.15, head);
  nose.rotation.x = -Math.PI / 2.3;
  if (cfg.beard) { // Merlin: long white beard, grave elder
    const beard = part(new THREE.ConeGeometry(0.92, 3.9, 14), hairM, 0, -1.8, -0.5, head);
    beard.rotation.x = Math.PI + 0.18; beard.scale.set(1, 1, 0.72);
    const hoodM = part(new THREE.SphereGeometry(1.28, 18, 14), cloth, 0, 0.66, 0.52, head);
    hoodM.scale.set(1.04, 1.14, 0.98);
    const hoodPeak = part(new THREE.ConeGeometry(0.62, 1.5, 12), cloth, 0, 1.85, 0.62, head);
    hoodPeak.rotation.x = 0.5;
    const staff = part(new THREE.CylinderGeometry(0.13, 0.16, 7.6, 14), MAT.leather, 2.5, 1.6, -1.4, g);
    staff.rotation.x = 0.22;
    const orb = part(new THREE.OctahedronGeometry(0.52, 0),
      new THREE.MeshStandardMaterial({ color: 0xbfeaff, emissive: 0x4db8ff, emissiveIntensity: 1.6 }),
      2.5, 5.45, -2.2, g);
    orb.castShadow = false;
  }
  if (cfg.hood) { // Lenora: hood up in mission, purple pendant at the chest
    const hood = part(new THREE.SphereGeometry(1.16, 16, 12), cloth2, 0, 0.72, 0.58, head);
    hood.scale.set(1.0, 1.08, 0.94);
    const pendant = part(new THREE.OctahedronGeometry(0.34, 0),
      new THREE.MeshStandardMaterial({ color: 0xa55eff, emissive: 0x7a2fe0, emissiveIntensity: 1.1 }),
      0, 2.72, -1.18, g);
    pendant.scale.set(0.8, 1.25, 0.55); pendant.castShadow = false;
    const lips = part(new THREE.TorusGeometry(0.26, 0.09, 5, 10, Math.PI * 0.8),
      new THREE.MeshStandardMaterial({ color: 0x8e1630, roughness: 0.55 }), 0, -0.32, -1.1, head);
    lips.rotation.z = Math.PI + 0.2; lips.castShadow = false;
    const dagger = part(new THREE.BoxGeometry(0.3, 0.42, 3.1), MAT.leather, -1.72, 0.4, 0.9, g);
    dagger.rotation.x = 0.3;
    const hilt = part(new THREE.CylinderGeometry(0.16, 0.16, 0.95, 14),
      new THREE.MeshStandardMaterial({ color: 0xb78ae0, roughness: 0.5 }), -1.9, 1.05, -0.55, g);
    hilt.rotation.x = 1.15;
  }
  if (cfg.crown) { // Morgana: crystal crown, asymmetric smirk
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.1;
      const shard = part(new THREE.ConeGeometry(0.26, 1.55 - Math.abs(i - 3) * 0.18, 12),
        new THREE.MeshStandardMaterial({ color: 0x9a4fe0, emissive: 0x6e2fc0, emissiveIntensity: 0.7 }),
        Math.sin(a) * 0.95, 1.62, -Math.cos(a) * 0.55 + 0.28, head);
      shard.rotation.z = -Math.sin(a) * 0.35; shard.castShadow = false;
    }
    const smirk = part(new THREE.TorusGeometry(0.3, 0.075, 5, 10, Math.PI * 0.65),
      new THREE.MeshStandardMaterial({ color: 0x7a2440, roughness: 0.55 }), 0.1, -0.34, -1.1, head);
    smirk.rotation.z = Math.PI + 0.55; smirk.castShadow = false;
    const orb = part(new THREE.SphereGeometry(0.62, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xc99aff, emissive: 0x8a3fe0, emissiveIntensity: 1.5,
        transparent: true, opacity: 0.82 }), -2.7, 3.4, -1.6, g);
    orb.castShadow = false; g.userData.chaosOrb = orb;
  }
  // cape / robe cloth streaming behind
  const capeGeo = new THREE.PlaneGeometry(4.4, 7.8, 8, 10);
  const cape = new THREE.Mesh(capeGeo,
    new THREE.MeshStandardMaterial({ color: cfg.cape, roughness: 0.92, side: THREE.DoubleSide }));
  cape.position.set(0, 2.0, 1.7); cape.rotation.x = 0.92; cape.castShadow = true;
  g.add(cape); g.userData.cape = cape;
  g.userData.capeBase = capeGeo.attributes.position.array.slice();
  return g;
}
const riders = {
  arthur,
  merlin: buildRider({ cloth: 0x35486b, cloth2: 0x2a3a58, cape: 0x2a3a58,
    skin: 0xe0aa7e, hair: 0xf0ead8, eyes: 0x3a7bd8, beard: true }),
  lenora: buildRider({ cloth: 0x6e1226, cloth2: 0x14101c, cape: 0x0d0a12, slim: true,
    skin: 0xf2d4c2, hair: 0x14101c, hairTips: 0x8e2432, eyes: 0x8e1630, eyeGlow: 0.35,
    longHair: true, hood: true }),
  morgana: buildRider({ cloth: 0x1c1426, cloth2: 0x5e3a8e, cape: 0x2c1c48, slim: true,
    skin: 0xf0d8c8, hair: 0x1c1226, eyes: 0x8a3fe0, eyeGlow: 0.5, longHair: true, crown: true }),
};
const spriteRiders = {};
{
  const loader = new THREE.TextureLoader();
  for (const c of CHARACTERS) {
    const tex = loader.load('assets/' + c.id + '.png');
    tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true,
      alphaTest: 0.08, side: THREE.DoubleSide, depthWrite: true });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 11.4), mat);
    plane.position.set(0, 4.55, 0.35); plane.visible = false;
    dragonBody.add(plane); spriteRiders[c.id] = plane;
  }
}
{ // leather saddle grounding the rider on the mount
  const saddle = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 16),
    new THREE.MeshStandardMaterial({ color: 0x3a2113, roughness: 0.75 }));
  saddle.scale.set(0.95, 0.34, 1.25); saddle.position.set(0, 2.35, 0.35);
  saddle.castShadow = true; dragonBody.add(saddle);
}
function selectCharacter(index) {
  currentChar = ((index % CHARACTERS.length) + CHARACTERS.length) % CHARACTERS.length;
  const c = CHARACTERS[currentChar];
  MAT.gold.color.setHex(c.gold); MAT.goldBright.color.setHex(c.goldBright);
  MAT.belly.color.setHex(c.belly); MAT.membrane.color.setHex(c.membrane);
  MAT.membrane.emissive.setHex(c.emissive); MAT.membrane.emissiveIntensity = c.emissiveI;
  MAT.horn.color.setHex(c.id === 'merlin' ? 0xd8c9a8 : c.id === 'lenora' ? 0x3a2c4a
    : c.id === 'morgana' ? 0xe6d4ff : 0xf3ead2);
  for (const m of [MAT.gold, MAT.goldBright, MAT.belly]) {
    m.transparent = c.opacity < 1; m.opacity = c.opacity;
    m.metalness = c.id === 'arthur' ? 0.55 : c.id === 'merlin' ? 0.04 : 0.18;
    m.roughness = c.id === 'arthur' ? 0.38 : 0.62;
    m.emissive.setHex(c.id === 'morgana' ? 0x5a2a9e : c.id === 'lenora' ? 0x140c22 : 0x000000);
    m.emissiveIntensity = c.id === 'arthur' || c.id === 'merlin' ? 0 : 0.55;
    m.needsUpdate = true;
  }
  MAT.membrane.opacity = Math.min(0.97, c.opacity + 0.08);
  const pegasus = c.id === 'merlin';
  dragonOnly.forEach(o => { o.visible = !pegasus; });
  pegasusExtras.visible = pegasus;
  featherGroups.forEach(f => { f.visible = pegasus; });
  for (const rider of Object.values(riders)) rider.visible = false; // polygon riders retired
  for (const [id, spr] of Object.entries(spriteRiders)) spr.visible = id === c.id && !Game.cockpit;
  document.querySelectorAll('.charCard').forEach((card, i) =>
    card.classList.toggle('sel', i === currentChar));
  const sub = document.getElementById('charLine');
  if (sub) sub.textContent = c.name + ' · ' + c.mount;
  const live = document.getElementById('liveSub');
  if (live) live.textContent = c.name + ' voando sobre o vale · Cristal de Gravação';
  return c;
}

scene.add(dragon);

/* Procedural scale texture for the dragon: overlapping arcs painted on a canvas,
   used as a bump map so the golden hide catches the sunset like real scales. */
{
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 9; row++) for (let col = -1; col < 9; col++) {
    const cx = col * 32 + (row % 2) * 16, cy = row * 28;
    const grad = g.createRadialGradient(cx, cy + 6, 2, cx, cy + 6, 26);
    grad.addColorStop(0, '#d8d8d8'); grad.addColorStop(0.75, '#8a8a8a'); grad.addColorStop(1, '#3a3a3a');
    g.fillStyle = grad;
    g.beginPath(); g.arc(cx, cy, 24, 0.15 * Math.PI, 0.85 * Math.PI); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,30,30,.85)'; g.lineWidth = 2.4; g.stroke();
  }
  const scaleTex = new THREE.CanvasTexture(cv);
  scaleTex.wrapS = scaleTex.wrapT = THREE.RepeatWrapping;
  scaleTex.repeat.set(5, 5);
  MAT.gold.bumpMap = scaleTex; MAT.gold.bumpScale = 0.035;
  MAT.goldBright.bumpMap = scaleTex; MAT.goldBright.bumpScale = 0.025;
  MAT.membrane.emissiveIntensity = 0.4;
  canvas.style.filter = 'saturate(1.07) contrast(1.04)'; // cheap colour grade pass
}

/* ============================== Crystal rings ============================== */
const RING_DEFS = [
  [0, 98, 430], [-78, 114, 185], [64, 92, -35], [-98, 134, -285],
  [84, 108, -505], [-46, 152, -675], [72, 128, -775], [0, 96, -852],
];
const rings = [];
{
  const gemGeo = new THREE.OctahedronGeometry(1.15, 0);
  RING_DEFS.forEach(([x, y, z], i) => {
    const group = new THREE.Group(); group.position.set(x, y, z);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(14, 0.85, 6, 40),
      new THREE.MeshStandardMaterial({ color: 0x54d8f2, emissive: 0x1499c9, emissiveIntensity: 0.85,
        roughness: 0.25, metalness: 0.35 }));
    const inner = new THREE.Mesh(new THREE.TorusGeometry(12.6, 0.34, 5, 40),
      new THREE.MeshStandardMaterial({ color: 0xffd76a, emissive: 0xffa63d, emissiveIntensity: 1.3,
        roughness: 0.3, metalness: 0.6 }));
    group.add(hoop, inner);
    const gems = new THREE.InstancedMesh(gemGeo,
      new THREE.MeshStandardMaterial({ color: 0xbfeaff, emissive: 0x4db8ff, emissiveIntensity: 1.8,
        roughness: 0.15 }), 12);
    for (let gi = 0; gi < 12; gi++) {
      const a = (gi / 12) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 14, Math.sin(a) * 14, 0);
      dummy.rotation.set(0, 0, a); dummy.scale.setScalar(1); dummy.updateMatrix();
      gems.setMatrixAt(gi, dummy.matrix);
    }
    group.add(gems);
    // beacon pillar so the next ring reads from across the valley
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.7, 260, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7fe7ff, transparent: true, opacity: 0.03,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beacon.position.y = 60; group.add(beacon);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(16.4, 0.28, 5, 44),
      new THREE.MeshBasicMaterial({ color: 0x9feaff, transparent: true, opacity: 0.26,
        blending: THREE.AdditiveBlending, depthWrite: false }));
    group.add(halo);
    // face the ring along the course (toward the previous point)
    const prev = i === 0 ? new THREE.Vector3(0, 92, 690)
      : new THREE.Vector3(...RING_DEFS[i - 1]);
    group.lookAt(prev.x, y, prev.z);
    scene.add(group);
    rings.push({ group, hoop, inner, gems, beacon, halo,
      center: new THREE.Vector3(x, y, z), passed: false, phase: rand() * 9 });
  });
}

/* soft round glow sprite texture, reused for torches, crystal and ring bursts */
function glowTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}
const GLOW = glowTexture();

/* ============================== particles ============================== */
const PMAX = 1400;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({
  size: 1.25, map: GLOW, vertexColors: true, transparent: true, opacity: 0.95,
  blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
points.frustumCulled = false;
scene.add(points);
const particles = [];
function spawnParticles(origin, count, color, spread, speed, life, gravity, dir) {
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    if (particles.length >= PMAX) particles.shift();
    const v = new THREE.Vector3((rand() * 2 - 1) * spread, (rand() * 2 - 1) * spread,
      (rand() * 2 - 1) * spread).multiplyScalar(speed);
    if (dir) v.addScaledVector(dir, speed * (1.6 + rand()));
    particles.push({ p: origin.clone(), v, life: life * (0.55 + rand() * 0.8),
      maxLife: life, r: c.r, g: c.g, b: c.b, gravity });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { particles.splice(i, 1); continue; }
    pt.v.y -= pt.gravity * dt;
    pt.p.addScaledVector(pt.v, dt);
  }
  for (let i = 0; i < PMAX; i++) {
    const pt = particles[i];
    if (pt) {
      const fade = clamp(pt.life / pt.maxLife, 0, 1);
      pPos.set([pt.p.x, pt.p.y, pt.p.z], i * 3);
      pCol.set([pt.r * fade, pt.g * fade, pt.b * fade], i * 3);
    } else { pPos.set([0, -500, 0], i * 3); pCol.set([0, 0, 0], i * 3); }
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
}
function addGlow(parent, x, y, z, scale, color, opacity) {
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color,
    transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  spr.position.set(x, y, z); spr.scale.setScalar(scale);
  parent.add(spr); return spr;
}
addGlow(crystal, 0, 0, 0, 7.4, 0x66ccff, 0.6);
rings.forEach(r => addGlow(r.group, 0, 0, 0, 27, 0x3fc8f2, 0.11));
for (const t of torchFlames) if (t.flame) addGlow(t.flame, 0, 0.6, 0, 9, 0xff9a3d, 0.5);

/* ============================== cockpit visor panel ============================== */
const visorCanvas = document.createElement('canvas');
visorCanvas.width = 512; visorCanvas.height = 340;
const visorTex = new THREE.CanvasTexture(visorCanvas);
visorTex.encoding = THREE.sRGBEncoding;
const visor = new THREE.Group();
{
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.35, 2.22),
    new THREE.MeshBasicMaterial({ map: visorTex, transparent: true, opacity: 0.94,
      side: THREE.DoubleSide, depthWrite: false }));
  const frame = new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.1, 6, 40),
    new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x37b6ff, emissiveIntensity: 1.4,
      roughness: 0.3, metalness: 0.4 }));
  frame.scale.set(1, 0.72, 1);
  visor.add(panel, frame);
  visor.position.set(5.1, 6.7, -10.5);
  visor.rotation.y = -0.52; visor.rotation.x = 0.08;
  visor.visible = false;
  dragon.add(visor);
}
function drawVisor(state) {
  const g = visorCanvas.getContext('2d');
  g.clearRect(0, 0, 512, 340);
  g.fillStyle = 'rgba(8,30,66,.78)';
  g.beginPath(); g.roundRect(6, 6, 500, 328, 34); g.fill();
  g.strokeStyle = 'rgba(127,231,255,.9)'; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#ff2e4d'; g.beginPath(); g.arc(48, 52, 13, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff'; g.font = '800 34px system-ui, sans-serif';
  g.fillText('AO VIVO', 74, 64);
  g.fillStyle = '#bfe9ff'; g.font = '700 30px system-ui, sans-serif'; g.textAlign = 'right';
  g.fillText('👁 ' + state.viewers.toLocaleString('pt-BR'), 478, 64); g.textAlign = 'left';
  // artificial horizon
  const hx = 150, hy = 196, hr = 86;
  g.save(); g.beginPath(); g.arc(hx, hy, hr, 0, Math.PI * 2); g.clip();
  g.translate(hx, hy); g.rotate(-state.roll); g.translate(0, state.pitch * 120);
  g.fillStyle = '#2e6fd8'; g.fillRect(-hr - 40, -hr - 160, (hr + 40) * 2, hr + 160);
  g.fillStyle = '#8a5a30'; g.fillRect(-hr - 40, 0, (hr + 40) * 2, hr + 160);
  g.fillStyle = '#ffffff'; g.fillRect(-hr - 40, -2, (hr + 40) * 2, 4);
  g.restore();
  g.strokeStyle = '#ffd76a'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(hx - 52, hy); g.lineTo(hx - 14, hy); g.lineTo(hx, hy + 12);
  g.lineTo(hx + 14, hy); g.lineTo(hx + 52, hy); g.stroke();
  g.strokeStyle = 'rgba(191,233,255,.95)'; g.lineWidth = 3;
  g.beginPath(); g.arc(hx, hy, hr, 0, Math.PI * 2); g.stroke();
  // readouts
  g.fillStyle = '#9fd8ff'; g.font = '700 21px system-ui, sans-serif';
  g.fillText('ALTITUDE', 282, 128); g.fillText('VELOCIDADE', 282, 206); g.fillText('PROA', 282, 284);
  g.fillStyle = '#ffffff'; g.font = '800 46px system-ui, sans-serif';
  g.fillText(Math.round(state.alt) + ' m', 280, 172);
  g.fillText(Math.round(state.speedKmh) + ' km/h', 280, 250);
  g.fillText(String(Math.round(state.heading)).padStart(3, '0') + '° ' + state.cardinal, 280, 328);
  visorTex.needsUpdate = true;
}

/* ============================== procedural audio ============================== */
const AudioSys = {
  ctx: null, master: null, windGain: null, windFilter: null, muted: false,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    // wind: looped filtered noise, gain/filter follow airspeed
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.03 * w) / 1.03; data[i] = last * 3.2; }
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 480; this.windFilter.Q.value = 0.6;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0.0;
    src.connect(this.windFilter).connect(this.windGain).connect(this.master);
    src.start();
    this.pad();
  },
  pad() { // slow sunset chord wash, two detuned triangles through a lowpass
    const notes = [196, 246.9, 293.7, 392];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = f;
      const gain = this.ctx.createGain(); gain.gain.value = 0.016;
      const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.05 + i * 0.017;
      const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 0.009;
      lfo.connect(lfoGain).connect(gain.gain);
      osc.connect(gain).connect(this.master); osc.start(); lfo.start();
    });
  },
  tone(freq, dur, type, vol, slideTo, delay) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const osc = this.ctx.createOscillator(); osc.type = type || 'sine'; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol || 0.16, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master); osc.start(t0); osc.stop(t0 + dur + 0.05);
  },
  noiseBurst(dur, freq, vol) {
    if (!this.ctx || this.muted) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const filter = this.ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = freq;
    const gain = this.ctx.createGain(); gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master); src.start();
  },
  flap() { this.noiseBurst(0.34, 620, 0.20); },
  ring(n) { [659.3, 830.6, 987.8, 1318.5].forEach((f, i) => this.tone(f, 0.55, 'sine', 0.15, null, i * 0.07));
    this.tone(440 + n * 40, 0.8, 'triangle', 0.10, null, 0.02); },
  fire() { this.noiseBurst(0.5, 900, 0.16); this.tone(96, 0.45, 'sawtooth', 0.05, 52); },
  crash() { this.noiseBurst(0.9, 300, 0.4); this.tone(70, 0.9, 'sine', 0.3, 34); },
  fanfare() { [523.3, 659.3, 784, 1046.5, 784, 1046.5].forEach((f, i) =>
    this.tone(f, 0.7, 'triangle', 0.17, null, i * 0.16)); },
  pop() { this.tone(1180, 0.09, 'sine', 0.035, 1560); },
  setWind(speedNorm) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(this.muted ? 0 : 0.05 + speedNorm * 0.30, t, 0.25);
    this.windFilter.frequency.setTargetAtTime(340 + speedNorm * 950, t, 0.25);
  },
};

/* ============================== input ============================== */
const keys = {};
let mouseSteer = { x: 0, y: 0, active: false };
let mouseFire = false;
window.addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  Game.onKey(e.code);
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('mousemove', e => {
  mouseSteer.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseSteer.y = (e.clientY / window.innerHeight) * 2 - 1;
  mouseSteer.active = true;
});
window.addEventListener('mousedown', e => { if (Game.mode === 'flying') mouseFire = true; });
window.addEventListener('mouseup', () => { mouseFire = false; });
window.addEventListener('touchstart', e => {
  const t = e.touches[0];
  mouseSteer.x = (t.clientX / window.innerWidth) * 2 - 1;
  mouseSteer.y = (t.clientY / window.innerHeight) * 2 - 1;
  mouseSteer.active = true;
}, { passive: true });
window.addEventListener('touchmove', e => {
  const t = e.touches[0];
  mouseSteer.x = (t.clientX / window.innerWidth) * 2 - 1;
  mouseSteer.y = (t.clientY / window.innerHeight) * 2 - 1;
  mouseSteer.active = true; e.preventDefault();
}, { passive: false });

/* ============================== live chat & HUD ============================== */
const CHAT_LINES = [
  ['Morgana', 'morgana', 'que voo... quase elegante. quase. 🖤'],
  ['Lenora', 'lenora', 'se cair, eu finjo que não conheço.'],
  ['Merlin', 'merlin', 'o vento do vale favorece os ousados, Arthur.'],
  ['Carmila', 'carmila', 'cuidado com as torres, por favor. 🙏'],
  ['Morgana', 'morgana', 'o dragão tem mais postura que você.'],
  ['viewer', 'viewer', 'ESSE ANEL FOI LINDOOO 😍🔥'],
  ['Lenora', 'lenora', 'admito: a capa esvoaçando ajuda.'],
  ['Merlin', 'merlin', 'o Cristal registra. a lenda também.'],
  ['Carmila', 'carmila', 'Camelot já acendeu as tochas pra você. 🕯️'],
  ['Morgana', 'morgana', 'não olha pra câmera, olha pra frente.'],
  ['viewer', 'viewer', 'pousa no tapete vermelho, rei! 👑'],
  ['Lenora', 'lenora', 'voa direito que eu torço em silêncio.'],
  ['Merlin', 'merlin', 'vigor é recurso, não decoração.'],
  ['Carmila', 'carmila', 'o pôr do sol combinou com o dragão. 🌅'],
  ['Morgana', 'morgana', 'isso foi uma curva ou um tropeço aéreo? 😏'],
  ['viewer', 'viewer', 'alguém clipa isso AGORA 🎬'],
  ['Lenora', 'lenora', 'eu faria essa curva de olhos fechados.'],
  ['viewer', 'viewer', 'o dragão tá fazendo todo o trabalho kkkk'],
  ['Morgana', 'morgana', 'respira, herói. o chat percebe o pânico.'],
  ['Carmila', 'carmila', 'ele voa como quem sonha acordado… ✨'],
  ['Merlin', 'merlin', 'altitude é paciência. velocidade é vaidade.'],
  ['viewer', 'viewer', 'QUE VISTA É ESSA 🤯'],
  ['Lenora', 'lenora', 'se errar o próximo anel eu vou rir. alto.'],
  ['Morgana', 'morgana', 'plateia de milhares e ele escolhe o caminho longo.'],
  ['viewer', 'viewer', 'só eu ou o Cristal tá piscando pra gente? 🔴'],
  ['Carmila', 'carmila', 'segura firme, Arthur. a gente tá aqui.'],
  ['Merlin', 'merlin', 'cada anel é uma promessa cumprida.'],
  ['viewer', 'viewer', 'dragão dourado supremacy 🐉✨'],
  ['Lenora', 'lenora', 'tá. isso foi bonito. não repete que eu nego.'],
  ['Morgana', 'morgana', 'aplaudam, mortais. ele ensaiou no espelho.'],
];
const CHAT_EVENTS = {
  ring: [
    ['viewer', 'viewer', 'ANELLLL 🔥🔥🔥'],
    ['Morgana', 'morgana', 'um anel. não se acostuma com elogio.'],
    ['Lenora', 'lenora', 'ok, essa foi limpa. 👏'],
    ['Carmila', 'carmila', 'viu? você consegue. 💛'],
    ['Merlin', 'merlin', 'o Cristal cantou. ouçam.'],
  ],
  stall: [
    ['viewer', 'viewer', 'ELE TÁ CAINDO?? 😱'],
    ['Morgana', 'morgana', 'mergulha, gênio. física básica.'],
    ['Lenora', 'lenora', 'NÃO me faz pular aí pra te salvar.'],
  ],
  boost: [
    ['viewer', 'viewer', 'VELOCIDADE MÁXIMA 🚀'],
    ['Morgana', 'morgana', 'fugindo de quê, exatamente?'],
    ['Carmila', 'carmila', 'devagar também é bonito, Arthur…'],
  ],
  fire: [
    ['viewer', 'viewer', 'FOGOOO 🔥🐉'],
    ['Morgana', 'morgana', 'finalmente um pouco de drama.'],
    ['Lenora', 'lenora', 'isso eu aprovo.'],
  ],
  landing: [
    ['viewer', 'viewer', 'POUSA POUSA POUSA 🙏'],
    ['Carmila', 'carmila', 'o tapete vermelho te espera.'],
    ['Morgana', 'morgana', 'se tropeçar no pouso eu viro lenda no seu lugar.'],
  ],
};
const el = id => document.getElementById(id);
const hud = {
  viewers: el('viewers'), chat: el('chat'), ringCount: el('ringCount'), clock: el('clock'),
  score: el('score'), alt: el('alt'), spd: el('spd'), hdg: el('hdg'), hdgCard: el('hdgCard'),
  vigorFill: el('vigorFill'), vigorPct: el('vigorPct'), speedFill: el('speedFill'),
  speedPct: el('speedPct'), stall: el('stall'), marker: el('marker'),
  markerDist: el('markerDist'), toast: el('toast'), compassStrip: el('compassStrip'),
  hearts: el('hearts'), title: el('title'), end: el('end'),
  endTitle: el('endTitle'), endKicker: el('endKicker'), endStats: el('endStats'),
  status: el('status'),
};
{ // compass strip: 15° ticks, cardinal points in gold, tripled for wrap-around
  const cards = { 0: 'N', 45: 'NE', 90: 'L', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' };
  let html = '';
  for (let rep = 0; rep < 3; rep++)
    for (let d = 0; d < 360; d += 15)
      html += cards[d] ? '<i class="card">' + cards[d] + '</i>' : '<i>' + d + '</i>';
  hud.compassStrip.innerHTML = html;
}
let chatTimer = 0, lastChat = -1;
function pushChat(force, pool) {
  const lines = pool || CHAT_LINES;
  let i = Math.floor(Math.random() * lines.length);
  if (lines === CHAT_LINES && i === lastChat) i = (i + 1) % lines.length;
  lastChat = i;
  const [who, cls, text] = lines[i];
  const div = document.createElement('div');
  div.className = 'msg';
  const name = document.createElement('span');
  name.className = 'who ' + cls; name.textContent = who + ': ';
  div.appendChild(name); div.appendChild(document.createTextNode(text));
  hud.chat.appendChild(div);
  while (hud.chat.children.length > 5) hud.chat.removeChild(hud.chat.firstChild);
  if (!force) AudioSys.pop();
}
function spawnHeart() {
  const h = document.createElement('div');
  h.className = 'heart'; h.textContent = '♥';
  h.style.left = (rand() * 34) + 'px';
  h.style.fontSize = (15 + rand() * 15) + 'px';
  hud.hearts.appendChild(h);
  setTimeout(() => h.remove(), 2700);
}
let toastTimer = null;
function toast(text) {
  hud.toast.textContent = text;
  hud.toast.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { hud.toast.style.opacity = '0'; }, 1900);
  hud.status.textContent = text;
}
const CARDINALS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
const cardinalOf = heading => CARDINALS[Math.round(heading / 45) % 8];

/* ============================== game state & flight model ============================== */
const Game = {
  mode: 'title', // title | flying | won | crashed
  pos: new THREE.Vector3(0, 94, 690),
  yaw: 0, pitch: 0.02, roll: 0, speed: 40, vigor: 100,
  ringsPassed: 0, score: 0, time: 0, viewers: 1248,
  cockpit: false, paused: false, flapBoost: 0, fireTimer: 0,
  camPos: new THREE.Vector3(26, 104, 736), shake: 0, stallWarned: false,
  reset() {
    this.pos.set(0, 94, 690);
    this.yaw = 0; this.pitch = 0.02; this.roll = 0; this.speed = 40; this.vigor = 100;
    this.ringsPassed = 0; this.score = 0; this.time = 0; this.viewers = 1248;
    this.flapBoost = 0; this.shake = 0; this.stallWarned = false;
    rings.forEach(r => {
      r.passed = false; r.group.visible = true; r.group.scale.setScalar(1);
      r.hoop.material.emissive.setHex(0x1499c9); r.hoop.material.color.setHex(0x54d8f2);
    });
    hud.chat.innerHTML = '';
    for (let i = 0; i < 4; i++) pushChat(true);
    hud.end.classList.add('hidden');
  },
  start() {
    if (this.mode === 'flying') return;
    this.reset();
    this.mode = 'flying';
    hud.title.classList.add('hidden'); document.body.classList.remove('poster');
    AudioSys.init();
    toast('Atravesse os 8 anéis do Cristal!');
  },
  onTap() {
    AudioSys.init();
    if (this.mode === 'title') this.start();
    else if (this.mode === 'won' || this.mode === 'crashed') this.start();
  },
  onKey(code) {
    if (code === 'Enter' && this.mode !== 'flying') this.start();
    if (code === 'KeyR' && this.mode !== 'title') this.start();
    if (code === 'Escape' && this.mode !== 'title') document.getElementById('exitBtn').click();
    if (code === 'KeyC' && this.mode === 'flying') {
      this.cockpit = !this.cockpit;
      visor.visible = this.cockpit;
      spriteRiders[CHARACTERS[currentChar].id].visible = !this.cockpit;
      toast(this.cockpit ? 'Visor do Cristal' : 'Vista do dragão');
    }
    if (code === 'KeyP' && this.mode === 'flying') {
      this.paused = !this.paused;
      toast(this.paused ? 'Transmissão pausada' : 'De volta ao voo');
    }
    if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(code) && this.mode === 'title') {
      const c = selectCharacter(Number(code.slice(-1)) - 1);
      toast(c.name + ' · ' + c.mount);
    }
    if (code === 'KeyM') {
      AudioSys.muted = !AudioSys.muted;
      toast(AudioSys.muted ? 'Som desligado' : 'Som ligado');
    }
  },
  forward(out) {
    const cp = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  },
  headingDeg() { return ((this.yaw * 180 / Math.PI) % 360 + 360) % 360; },
  target() {
    const next = rings.find(r => !r.passed);
    return next ? next.center : PAD.clone().add(new THREE.Vector3(0, 6, 0));
  },
  update(dt, t) {
    if (this.mode !== 'flying' || this.paused) return;
    this.time += dt;
    if (this.time >= 180) { this.finish(false, 'O tempo da transmissão acabou (3:00).'); return; }
    // --- controls: keyboard first, mouse as a gentle co-pilot ---
    let pitchIn = 0, rollIn = 0;
    if (keys.KeyW || keys.ArrowUp) pitchIn += 1;
    if (keys.KeyS || keys.ArrowDown) pitchIn -= 1;
    if (keys.KeyD || keys.ArrowRight) rollIn += 1;
    if (keys.KeyA || keys.ArrowLeft) rollIn -= 1;
    if (mouseSteer.active && !SHOT) {
      if (Math.abs(mouseSteer.x) > 0.14) rollIn += mouseSteer.x * 0.85;
      if (Math.abs(mouseSteer.y) > 0.16) pitchIn += -mouseSteer.y * 0.8;
    }
    pitchIn = clamp(pitchIn, -1, 1); rollIn = clamp(rollIn, -1, 1);
    // smoothed stick: inputs ease in/out instead of snapping
    const ease = Math.min(1, dt * 5.2);
    this.pitchInS = lerp(this.pitchInS || 0, pitchIn, ease);
    this.rollInS = lerp(this.rollInS || 0, rollIn, ease);
    pitchIn = this.pitchInS; rollIn = this.rollInS;
    const boosting = (keys.ShiftLeft || keys.ShiftRight) && this.vigor > 1;
    if (boosting && !this.boostChatAt) { pushChat(true, CHAT_EVENTS.boost); this.boostChatAt = this.time + 18; }
    if (this.boostChatAt && this.time > this.boostChatAt) this.boostChatAt = 0;
    const braking = keys.KeyF || keys.ControlLeft;
    const flapping = keys.Space && this.vigor > 2;
    // --- energy model: dive to gain speed, climb to spend it, stall if greedy ---
    let targetSpeed = 42;
    if (boosting) { targetSpeed = 71; this.vigor = Math.max(0, this.vigor - 17 * dt); }
    if (braking) targetSpeed = 23;
    if (flapping) {
      targetSpeed += 9; this.vigor = Math.max(0, this.vigor - 11 * dt);
      this.flapBoost = Math.min(1, this.flapBoost + dt * 5);
      if (Math.random() < dt * 2.2) AudioSys.flap();
    } else this.flapBoost = Math.max(0, this.flapBoost - dt * 1.6);
    if (!boosting && !flapping) this.vigor = Math.min(100, this.vigor + (braking ? 9 : 5.5) * dt);
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 0.55);
    this.speed -= Math.sin(this.pitch) * 13.5 * dt;          // gravity trades height for speed
    this.speed = clamp(this.speed, 11, 88);
    const stalled = this.speed < 21;
    if (stalled && !this.stallWarned) { toast('Stall! Mergulhe para recuperar velocidade'); this.stallWarned = true; pushChat(true, CHAT_EVENTS.stall); }
    if (!stalled) this.stallWarned = false;
    const authority = clamp(this.speed / 42, 0.35, 1.25) * (stalled ? 0.45 : 1);
    this.pitch += pitchIn * 0.85 * authority * dt;
    if (stalled) this.pitch -= 0.75 * dt;                    // nose drops on its own
    this.pitch = clamp(this.pitch, -0.92, 0.78);
    this.roll = lerp(this.roll, rollIn * 0.98, Math.min(1, dt * 3.1));
    this.yaw += Math.sin(this.roll) * 0.72 * authority * dt;
    // soft world bounds: the Crystal nudges Arthur back to the valley
    if (Math.abs(this.pos.x) > 1250 || this.pos.z > 980 || this.pos.z < -1240) {
      const home = Math.atan2(-this.pos.x, this.pos.z + 200);
      let diff = home - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += clamp(diff, -0.5, 0.5) * dt * 0.8;
      if (Math.random() < dt * 0.5) toast('O Cristal chama de volta ao vale…');
    }
    const fwd = this.forward(new THREE.Vector3());
    this.pos.addScaledVector(fwd, this.speed * dt);
    if (flapping) this.pos.y += 7.5 * dt;                    // wingbeats add lift
    this.pos.y = Math.min(this.pos.y, 430);
    // --- fire breath ---
    const firing = (keys.KeyX || mouseFire) && this.vigor > 1 && this.mode === 'flying';
    dragonHead.userData.jaw.position.y = lerp(dragonHead.userData.jaw.position.y, firing ? -1.55 : -1.02, dt * 9);
    if (firing) {
      this.vigor = Math.max(0, this.vigor - 13 * dt);
      this.fireTimer -= dt;
      const mouth = new THREE.Vector3(0, 3.2, -17.5).applyMatrix4(dragon.matrixWorld);
      spawnParticles(mouth, 7, 0xff8a2a, 0.16, 26, 0.62, -4, fwd);
      spawnParticles(mouth, 3, 0xffd76a, 0.10, 30, 0.42, -6, fwd);
      if (this.fireTimer <= 0) { AudioSys.fire(); this.fireTimer = 0.34; this.shake = Math.max(this.shake, 0.12); }
      if (!this.fireChatAt) { pushChat(true, CHAT_EVENTS.fire); this.fireChatAt = this.time + 20; }
      if (this.fireChatAt && this.time > this.fireChatAt) this.fireChatAt = 0;
    }
    // --- rings ---
    const next = rings.find(r => !r.passed);
    if (next && this.pos.distanceTo(next.center) < 13.2) {
      next.passed = true; this.ringsPassed++;
      this.score += 1000;
      this.viewers += 260 + Math.floor(rand() * 420);
      spawnParticles(next.center, 90, 0x7fe7ff, 1, 17, 1.15, 3.5, null);
      spawnParticles(next.center, 46, 0xffd76a, 1, 12, 1.3, 2.5, null);
      AudioSys.ring(this.ringsPassed);
      for (let i = 0; i < 5; i++) spawnHeart();
      toast(this.ringsPassed >= 8 ? 'Todos os anéis! Pouse no pátio de Camelot'
        : 'Anel ' + this.ringsPassed + ' de 8!');
      pushChat(true, CHAT_EVENTS.ring);
    }
    // --- landing / crash ---
    const groundH = terrainH(this.pos.x, this.pos.z);
    const padDist = Math.hypot(this.pos.x - PAD.x, this.pos.z - PAD.z);
    const overPad = padDist < 54;
    // landing assist: over the courtyard the Crystal flares the dragon for you
    if (overPad && this.pos.y < PAD.y + 46) {
      this.speed = lerp(this.speed, Math.min(this.speed, 30), dt * 2.6);
      this.pitch = lerp(this.pitch, Math.max(this.pitch, -0.10), dt * 2.2);
      this.roll = lerp(this.roll, 0, dt * 2.2);
      // the courtyard pulls the dragon down into the circle
      this.pos.y = Math.max(PAD.y + 3.4, this.pos.y - dt * (16 + (this.pos.y - PAD.y) * 0.8));
      this.pos.x = lerp(this.pos.x, PAD.x, dt * 0.55);
      this.pos.z = lerp(this.pos.z, PAD.z, dt * 0.55);
    }
    const floorY = overPad ? PAD.y + 3.4 : groundH + 3.4;
    if (this.pos.y <= floorY) {
      const gentle = this.speed < 64 && this.pitch > -0.65;
      if (overPad && gentle) this.finish(true);
      else if (overPad) this.finish(false, 'Pouso duro demais no pátio. Freie com F e aproxime devagar.');
      else this.finish(false, 'O dragão tocou o terreno do vale.');
    }
    // castle collision (keep + walls, generous box)
    if (Math.abs(this.pos.x) < 118 && this.pos.z < CASTLE.z + 112 && this.pos.z > CASTLE.z - 112 &&
        this.pos.y < 92 && padDist > 64) {
      this.finish(false, 'As torres de Camelot não perdoam.');
    }
    // viewers drift with the show
    this.viewers += Math.floor((rand() - 0.38) * 26);
    this.viewers = Math.max(900, this.viewers);
    AudioSys.setWind(clamp((this.speed - 18) / 62, 0, 1));
  },
  finish(landed, reason) {
    if (this.mode !== 'flying') return;
    const complete = landed && this.ringsPassed >= 8;
    this.mode = landed ? 'won' : 'crashed';
    this.pos.y = Math.max(this.pos.y, (Math.hypot(this.pos.x - PAD.x, this.pos.z - PAD.z) < 43 ? PAD.y : terrainH(this.pos.x, this.pos.z)) + 3.4);
    if (landed) {
      const centreBonus = Math.round(Math.max(0, 600 - Math.hypot(this.pos.x - PAD.x, this.pos.z - PAD.z) * 12));
      const timeBonus = Math.max(0, Math.round(2400 - this.time * 9));
      const softBonus = this.speed < 30 ? 500 : this.speed < 38 ? 300 : 120;
      this.score += centreBonus + timeBonus + softBonus + (complete ? 2000 : 0);
      this.viewers += complete ? 5200 : 1400;
      spawnParticles(this.pos.clone().add(new THREE.Vector3(0, 6, 0)), 130, 0xffd76a, 1, 15, 1.6, 4, null);
      spawnParticles(this.pos.clone().add(new THREE.Vector3(0, 6, 0)), 80, 0xff5d8f, 1, 12, 1.7, 4, null);
      AudioSys.fanfare();
      for (let i = 0; i < 14; i++) setTimeout(spawnHeart, i * 130);
    } else {
      this.shake = 1.1;
      spawnParticles(this.pos, 90, 0xff7a3d, 1, 13, 1.1, 6, null);
      AudioSys.crash();
    }
    const mins = Math.floor(this.time / 60), secs = Math.floor(this.time % 60);
    const grade = !landed ? '—' : complete && this.score > 12500 ? 'S · LENDÁRIO'
      : complete ? 'A · Herói do reino' : 'B · Voo bonito, anéis faltando';
    hud.endKicker.textContent = complete ? 'O reino inteiro viu' : landed ? 'Pouso registrado pelo Cristal' : 'A transmissão caiu';
    hud.endTitle.textContent = complete ? 'Pouso lendário!' : landed ? 'Pousou em Camelot' : 'O dragão tropeçou…';
    hud.endStats.innerHTML =
      (reason ? reason + '<br>' : '') +
      'Anéis do Cristal: <b>' + this.ringsPassed + '/8</b> · Tempo: <b>' + mins + ':' +
      String(secs).padStart(2, '0') + '</b><br>Pontuação: <b>' + this.score.toLocaleString('pt-BR') +
      '</b> · Espectadores: <b>' + this.viewers.toLocaleString('pt-BR') + '</b><br>Nota do voo: <b>' + grade + '</b>';
    hud.end.classList.remove('hidden');
    hud.status.textContent = hud.endTitle.textContent;
  },
};

/* ============================== per-frame presentation ============================== */
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
function animateDragon(t, dt) {
  const flying = Game.mode === 'flying';
  const speedNorm = clamp((Game.speed - 18) / 62, 0, 1);
  // wingbeat: lazy glide at cruise, hard beats when flapping or slow
  const beatRate = lerp(2.1, 5.4, Game.flapBoost) + (Game.speed < 26 ? 1.6 : 0);
  const beatAmp = lerp(0.30, 0.78, Game.flapBoost) + (Game.speed < 26 ? 0.22 : 0);
  const flapRaw = Math.sin(t * beatRate * Math.PI);
  const flap = Math.sign(flapRaw) * Math.pow(Math.abs(flapRaw), 0.8) * beatAmp;
  const glide = -0.10 - speedNorm * 0.14; // wings sweep back a touch at speed
  wingR.rotation.z = glide + flap;
  wingL.rotation.z = -glide - flap;
  wingR.rotation.y = speedNorm * 0.22; wingL.rotation.y = -speedNorm * 0.22;
  dragonBody.position.y = Math.sin(t * beatRate * Math.PI - 0.7) * (0.35 + Game.flapBoost * 0.5);
  dragonBody.rotation.x = Math.sin(t * beatRate * Math.PI - 0.4) * 0.022;
  dragonBody.rotation.z = Math.sin(t * beatRate * Math.PI - 1.1) * 0.02 - Game.roll * 0.12;
  dragonBody.rotation.y = Math.sin(t * 1.35) * 0.025 + Game.roll * 0.1;
  // tail undulates, head scans the course, Arthur leans into the turn
  dragon.userData.tail.forEach((seg, i) => {
    seg.rotation.y = Math.sin(t * 2.2 - i * 0.75) * 0.14 + Game.roll * 0.05 * i;
    seg.rotation.x = Math.sin(t * 1.7 - i * 0.6) * 0.05;
  });
  dragonHead.rotation.y = Math.sin(t * 0.55) * 0.14 - Game.roll * 0.35;
  dragonHead.rotation.x = Math.sin(t * 0.8) * 0.05 - Game.pitch * 0.35;
  const rider = riders[CHARACTERS[currentChar].id];
  rider.rotation.z = -Game.roll * 0.38;
  rider.rotation.x = Game.pitch * 0.30 + Math.sin(t * beatRate * Math.PI) * 0.03;
  if (rider.userData.head) rider.userData.head.rotation.y = Math.sin(t * 0.4) * 0.22;
  if (rider.userData.chaosOrb) {
    rider.userData.chaosOrb.position.y = 3.4 + Math.sin(t * 2.1) * 0.3;
    rider.userData.chaosOrb.rotation.y = t * 1.6;
  }
  const spr = spriteRiders[CHARACTERS[currentChar].id];
  if (spr.visible) { // cylindrical billboard: face the camera, keep the lean
    _v1.copy(camera.position); dragonBody.worldToLocal(_v1);
    spr.rotation.y = Math.atan2(_v1.x - spr.position.x, _v1.z - spr.position.z);
    spr.rotation.z = -Game.roll * 0.35;
    spr.position.y = 4.55 + Math.sin(t * beatRate * Math.PI) * 0.22;
  }
  if (rider !== arthur && rider.userData.cape) { // cloth wave for the other capes
    const cp = rider.userData.cape.geometry.attributes.position, base = rider.userData.capeBase;
    for (let i = 0; i < cp.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1], hang = (3.9 - by) / 7.8;
      cp.setZ(i, Math.sin(t * 8.4 - hang * 6.5 + bx * 1.7) * (0.14 + speedNorm * 0.45) * hang);
    }
    cp.needsUpdate = true;
  }
  // cape cloth wave, stronger with airspeed
  const posAttr = capeMesh.geometry.attributes.position;
  const wave = 0.16 + speedNorm * 0.5;
  for (let i = 0; i < posAttr.count; i++) {
    const bx = capeBase[i * 3], by = capeBase[i * 3 + 1];
    const hang = (4.1 - by) / 8.2; // 0 at shoulders, 1 at the hem
    posAttr.setZ(i, Math.sin(t * 9 - hang * 7 + bx * 1.6) * wave * hang
      + Math.sin(t * 5.3 + bx * 3.1) * wave * 0.4 * hang);
    posAttr.setX(i, bx * (1 + hang * 0.22 * speedNorm));
  }
  posAttr.needsUpdate = true;
  capeMesh.geometry.computeVertexNormals();
  // crystal bobbing by Arthur's head, live dot blinking
  crystal.position.set(3.6 + Math.sin(t * 1.7) * 0.22,
    8.1 + Math.sin(t * 2.3) * 0.34, -1.9 + Math.cos(t * 1.3) * 0.2);
  crystal.rotation.y = t * 0.9; crystal.rotation.x = Math.sin(t * 0.7) * 0.35;
  crystal.userData.core.rotation.y = -t * 2.2;
  crystal.userData.liveDot.material.emissiveIntensity = (Math.sin(t * 5.2) > 0 ? 3.4 : 0.25);
  if ((CHARACTERS[currentChar].id === 'lenora' || CHARACTERS[currentChar].id === 'morgana')
      && Math.random() < dt * 22) { // mist / magic shedding off the mount
    _v1.set((rand() - 0.5) * 7, (rand() - 0.5) * 4, rand() * 16 - 6).applyMatrix4(dragon.matrixWorld);
    spawnParticles(_v1, 1, CHARACTERS[currentChar].trail, 0.4, 2.2, 1.15, 1.4, null);
  }
  if (flying && Math.random() < dt * 8) { // sparkle trail off the wingtips
    for (const s of [-1, 1]) {
      _v1.set(s * 16.5, 2.4, 0.5).applyMatrix4(dragon.matrixWorld);
      spawnParticles(_v1, 1, CHARACTERS[currentChar].trail, 0.25, 1.6, 0.55, -0.6, null);
    }
  }
}
function animateWorld(t, dt) {
  clouds.forEach(c => { c.position.x = Math.sin(t * 0.008) * 60; });
  for (const item of torchFlames) {
    if (item.flame) {
      const f = 1 + Math.sin(t * 11 + item.phase) * 0.22 + Math.sin(t * 23 + item.phase * 2) * 0.1;
      item.flame.scale.set(f, 1 + Math.sin(t * 13 + item.phase) * 0.3, f);
      item.flame.rotation.y = t * 3 + item.phase;
    } else if (item.banner) {
      const posAttr = item.banner.geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = item.base[i * 3], by = item.base[i * 3 + 1];
        posAttr.setZ(i, Math.sin(t * 3.4 + by * 0.35 + bx * 0.2) * 0.55 * (1 - (by + 10) / 20));
      }
      posAttr.needsUpdate = true;
    }
  }
  if (scene.userData.castleOrb) {
    scene.userData.castleOrb.rotation.y = t * 0.8;
    scene.userData.castleOrb.position.y = 178 + Math.sin(t * 1.4) * 1.6;
  }
  if (scene.userData.courtTrim) {
    const ready = Game.ringsPassed >= 8;
    scene.userData.courtTrim.material.emissiveIntensity = ready ? 2.2 + Math.sin(t * 5) * 0.9 : 0.9;
  }
  // rings: next one pulses gold, passed ones shrink away in green light
  const next = rings.find(r => !r.passed);
  for (const r of rings) {
    r.group.position.y = r.center.y + Math.sin(t * 1.25 + r.phase) * 1.1;
    r.gems.rotation.z = t * 0.7 + r.phase;
    r.halo.rotation.z = -t * 0.45;
    if (r.passed) {
      const s = Math.max(0.001, r.group.scale.x - dt * 1.5);
      r.group.scale.setScalar(s);
      if (s <= 0.01) r.group.visible = false;
    } else if (r === next) {
      const pulse = 1.14 + Math.sin(t * 5.2) * 0.07;
      r.group.scale.setScalar(pulse);
      r.hoop.material.emissive.setHex(0xff7a00);
      r.hoop.material.emissiveIntensity = 2.6 + Math.sin(t * 5.2) * 0.9;
      r.hoop.material.color.setHex(0xffe9a8);
      r.inner.material.emissive.setHex(0xffb02e);
      r.beacon.material.opacity = 0.30 + Math.sin(t * 5.2) * 0.10;
      r.beacon.material.color.setHex(0xffb02e);
      r.halo.material.color.setHex(0xffb02e); r.halo.material.opacity = 0.55;
    } else {
      r.group.scale.setScalar(0.92);
      r.hoop.material.emissive.setHex(0x1499c9); r.hoop.material.emissiveIntensity = 1;
      r.hoop.material.color.setHex(0x54d8f2);
      r.beacon.material.opacity = 0.015; r.halo.material.opacity = 0.18;
    }
  }
  // chimney smoke drifting up from the village
  if (Math.random() < dt * 22 && chimneySmoke.length) {
    const src = chimneySmoke[Math.floor(rand() * chimneySmoke.length)];
    spawnParticles(src, 1, 0x9a8aa8, 0.14, 1.1, 3.4, -1.15, null);
  }
}
function updateCamera(dt, t) {
  const fwd = Game.forward(_v1);
  if (Game.mode === 'title') {
    // slow orbit around the hovering dragon, sunset valley behind
    const a = t * 0.11;
    _v2.set(Game.pos.x + Math.sin(a) * 40, Game.pos.y + 9 + Math.sin(t * 0.23) * 3,
            Game.pos.z + Math.cos(a) * 40);
    if (camera.position.distanceTo(_v2) > 130) camera.position.copy(_v2);
    else camera.position.lerp(_v2, Math.min(1, dt * 2.4));
    camera.lookAt(Game.pos.x, Game.pos.y + 3.5, Game.pos.z - 6);
    camera.fov = lerp(camera.fov, 58, dt * 2); camera.updateProjectionMatrix();
    return;
  }
  if (Game.cockpit) {
    _v2.set(0, 8.7, 0.7).applyMatrix4(dragon.matrixWorld); // Arthur's eyes
    camera.position.copy(_v2);
    _v3.copy(camera.position).addScaledVector(fwd, 120);
    _v3.y += Math.sin(t * 2.2) * 0.6;
    camera.lookAt(_v3);
    camera.rotation.z += -Game.roll * 0.55;
    camera.fov = lerp(camera.fov, 66 + clamp((Game.speed - 40) / 30, 0, 1) * 9, dt * 3);
    camera.updateProjectionMatrix();
    return;
  }
  // chase view, offset to the side so Arthur, cape and Crystal all read on screen
  const back = SHOT === 'cover' ? 25 : 36, up = SHOT === 'cover' ? 6.4 : 11.5;
  const side = SHOT === 'cover' ? 18 : 6.5;
  _v2.copy(Game.pos).addScaledVector(fwd, -back);
  _v2.y += up;
  _v3.set(Math.cos(Game.yaw), 0, Math.sin(Game.yaw)); // right vector
  _v2.addScaledVector(_v3, side);
  const minY = terrainH(_v2.x, _v2.z) + 4;
  if (_v2.y < minY) _v2.y = minY;
  Game.camPos.lerp(_v2, Math.min(1, dt * (SHOT ? 30 : 3.4)));
  camera.position.copy(Game.camPos);
  if (Game.shake > 0.01) {
    camera.position.x += (rand() * 2 - 1) * Game.shake * 0.9;
    camera.position.y += (rand() * 2 - 1) * Game.shake * 0.9;
    Game.shake = Math.max(0, Game.shake - dt * 2.4);
  }
  _v3.copy(Game.pos).addScaledVector(fwd, 46); _v3.y += 3.2;
  camera.lookAt(_v3);
  camera.rotation.z += -Game.roll * 0.34;
  camera.fov = lerp(camera.fov, 62 + clamp((Game.speed - 40) / 30, 0, 1) * 11, dt * 2.6);
  camera.updateProjectionMatrix();
}
let visorTimer = 0, hudTimer = 0;
function updateHUD(dt) {
  hudTimer -= dt;
  const hudTick = hudTimer <= 0;
  if (hudTick) hudTimer = 0.1;
  const alt = Math.max(0, Game.pos.y - terrainH(Game.pos.x, Game.pos.z));
  const speedKmh = Game.speed * 3.6;
  const heading = Game.headingDeg();
  if (hudTick) {
  hud.alt.textContent = Math.round(alt);
  hud.spd.textContent = Math.round(speedKmh);
  hud.hdg.textContent = String(Math.round(heading)).padStart(3, '0') + '°';
  hud.hdgCard.textContent = cardinalOf(heading);
  hud.ringCount.textContent = Game.ringsPassed;
  hud.score.textContent = Game.score.toLocaleString('pt-BR');
  const left = Math.max(0, 180 - Game.time); hud.clock.textContent = Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0'); hud.clock.style.color = left < 30 ? '#ff5d5d' : '';
  hud.viewers.textContent = '👁 ' + Game.viewers.toLocaleString('pt-BR');
  hud.vigorFill.style.width = Game.vigor.toFixed(0) + '%';
  hud.vigorPct.textContent = Math.round(Game.vigor) + '%';
  const speedPct = clamp((Game.speed - 11) / 77 * 100, 0, 100);
  hud.speedFill.style.width = speedPct.toFixed(0) + '%';
  hud.speedPct.textContent = Math.round(speedPct) + '%';
  hud.stall.style.display = (Game.mode === 'flying' && Game.speed < 21) ? 'block' : 'none';
  }
  // compass strip scrolls under the needle
  const pxPerDeg = 56 / 15;
  hud.compassStrip.style.transform =
    'translateX(' + (170 - (heading + 360) * pxPerDeg - 28) + 'px)';
  // target marker projected to screen, clamped to the edges
  const target = Game.target();
  _v1.copy(target).project(camera);
  const behind = _v1.z > 1;
  let mx = (_v1.x * 0.5 + 0.5) * window.innerWidth;
  let my = (-_v1.y * 0.5 + 0.5) * window.innerHeight;
  if (behind) { mx = window.innerWidth - mx; my = window.innerHeight - 90; }
  mx = clamp(mx, 70, window.innerWidth - 70);
  my = clamp(my, 80, window.innerHeight - 80);
  hud.marker.style.left = mx + 'px';
  hud.marker.style.top = my + 'px';
  hud.markerDist.textContent = Math.round(Game.pos.distanceTo(target)) + ' m';
  hud.marker.style.display = Game.mode === 'flying' ? 'block' : 'none';
  visorTimer -= dt;
  if (Game.cockpit && visorTimer <= 0) {
    visorTimer = 0.1;
    drawVisor({ alt, speedKmh, heading, cardinal: cardinalOf(heading),
      pitch: Game.pitch, roll: Game.roll, viewers: Game.viewers });
  }
  chatTimer -= dt;
  if (Game.mode === 'flying' && chatTimer <= 0 && !SHOT) {
    chatTimer = 2.4 + rand() * 2.6;
    pushChat(false);
    if (rand() > 0.45) spawnHeart();
  }
}

/* ============================== screenshot staging (?shot=…) ============================== */
// Deterministic poster frames for screenshots/: the game holds a composed moment
// (flight frozen, wings/cape/chat alive) so captures are real renders of this code.
function stageShot(name) {
  Game.reset();
  Game.mode = 'flying';
  hud.title.classList.add('hidden'); document.body.classList.remove('poster');
  const place = (x, y, z, yaw, pitch, roll, speed, passed, viewers, score, time) => {
    Game.pos.set(x, y, z); Game.yaw = yaw; Game.pitch = pitch; Game.roll = roll;
    Game.speed = speed; Game.viewers = viewers; Game.score = score; Game.time = time;
    Game.ringsPassed = passed;
    rings.forEach((r, i) => {
      r.passed = i < passed;
      if (r.passed) r.group.visible = false;
    });
    Game.camPos.copy(Game.pos).add(new THREE.Vector3(8, 10, 36));
  };
  if (name === 'cover') {
    place(10, 99, 512, -0.06, 0.01, 0.22, 52, 0, 2847, 0, 14);
  } else if (name === 'rings') {
    place(-58, 140, -196, -0.38, -0.03, -0.34, 58, 3, 6912, 3000, 71);
  } else if (name === 'cockpit') {
    place(38, 116, -428, 0.42, -0.02, 0.16, 55, 4, 8430, 4000, 96);
    Game.cockpit = true; visor.visible = true; spriteRiders[CHARACTERS[currentChar].id].visible = false;
    drawVisor({ alt: 74, speedKmh: 198, heading: 24, cardinal: 'NE',
      pitch: -0.02, roll: 0.16, viewers: Game.viewers });
  } else if (name === 'castle') {
    place(30, 82, -742, 0.17, -0.10, 0.10, 38, 8, 15920, 8000, 158);
  }
  // a lively, fixed chat for the poster frames
  hud.chat.innerHTML = '';
  const lines = name === 'castle' ? [8, 14, 10, 29] : name === 'cockpit' ? [2, 14, 12, 5] : [14, 1, 22, 5];
  lines.forEach(i => pushChat(true, [CHAT_LINES[i]]));
  for (let i = 0; i < 3; i++) spawnHeart();
}
selectCharacter(Math.max(0, CHARACTERS.findIndex(c => c.id === params.get('char'))));
document.querySelectorAll('.charCard').forEach((card, i) => {
  card.addEventListener('click', e => {
    e.stopPropagation(); selectCharacter(i); AudioSys.init(); AudioSys.pop();
  });
  card.addEventListener('mousedown', e => e.stopPropagation());
});
document.getElementById('startBtn').addEventListener('click', e => { e.stopPropagation(); Game.start(); });
document.getElementById('startBtn').addEventListener('mousedown', e => e.stopPropagation());
document.getElementById('startBtn').addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
document.getElementById('exitBtn').addEventListener('click', e => {
  e.stopPropagation(); Game.reset(); Game.mode = 'title'; Game.paused = false;
  hud.title.classList.remove('hidden'); document.body.classList.add('poster');
  toast('Transmissão encerrada');
});
document.getElementById('exitBtn').addEventListener('mousedown', e => e.stopPropagation());
document.getElementById('exitBtn').addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
document.getElementById('againBtn').addEventListener('click', e => { e.stopPropagation(); Game.start(); });
document.getElementById('homeBtn').addEventListener('click', e => {
  e.stopPropagation(); document.getElementById('exitBtn').click();
});
['againBtn','homeBtn'].forEach(id => {
  const b = document.getElementById(id);
  b.addEventListener('mousedown', e => e.stopPropagation());
  b.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
});
if (SHOT) stageShot(SHOT);
else { Game.reset(); Game.mode = 'title'; }

/* ============================== main loop ============================== */
const clock = new THREE.Clock();
let frameCount = 0;
renderer.shadowMap.autoUpdate = false;
let elapsed = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  if (!SHOT) Game.update(dt, elapsed);
  else if (Game.mode === 'flying') { // poster moment: hold position, keep the show alive
    Game.viewers += Math.floor((rand() - 0.4) * 8);
  }
  // place the dragon in the world
  dragon.position.copy(Game.pos);
  dragon.rotation.order = 'YXZ';
  dragon.rotation.y = -Game.yaw;
  dragon.rotation.x = Game.pitch;
  dragon.rotation.z = -Game.roll;
  if (Game.mode === 'title') dragon.position.y += Math.sin(elapsed * 1.6) * 1.1;
  dragon.updateMatrixWorld(true);
  animateDragon(elapsed, dt);
  animateWorld(elapsed, dt);
  updateParticles(dt);
  // sun shadow frustum follows the dragon
  sun.position.set(Game.pos.x - 320, Game.pos.y + 210, Game.pos.z - 520);
  sun.target.position.copy(Game.pos);
  sky.position.copy(camera.position);
  updateCamera(dt, elapsed);
  updateHUD(dt);
  renderer.shadowMap.needsUpdate = (frameCount++ % 2 === 0);
  renderer.render(scene, camera);
}
frame();
// exposed for automated play-tests (keyboard state is still the real input path)
window.__game = Game;
window.__rings = rings;
window.__scene = scene;
window.__renderer = renderer;
