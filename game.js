// Corri, Valeria! — 3D endless runner on a Ligurian seafront (three.js r128)
{
const $ = id => document.getElementById(id);
const H2 = window.Hero2D;
if (!window.THREE) { $('loadTxt').textContent = 'Non riesco a caricare la grafica 3D. Ricarica la pagina.'; throw new Error('three missing'); }
const T = THREE;

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
const shuffle = a => a.sort(() => Math.random() - .5);
// ---------------- renderer, scene, camera ----------------
const canvas = $('gl');
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
const scene = new T.Scene();
const FOG = new T.Color('#f7b98a');
scene.fog = new T.Fog(FOG, 38, 125);
const camera = new T.PerspectiveCamera(62, 1, .1, 400);
let wide = false, viewX = null; // wide: TV, computer, or a device held sideways
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h;
  baseFov = camera.fov = w / h < .7 ? 64 : 56; camera.updateProjectionMatrix();
  wide = w > h; viewX = null; document.documentElement.style.setProperty('--z', Math.max(.72, Math.min(3.4, h / 640)).toFixed(3));
}
new ResizeObserver(resize).observe(canvas);

const hemi = new T.HemisphereLight('#ffe8c8', '#6a5a7a', .62); scene.add(hemi);
const sunL = new T.DirectionalLight('#ffd9a0', .95); sunL.position.set(-8, 10, 6); scene.add(sunL); scene.add(sunL.target);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
sunL.castShadow = true; sunL.shadow.mapSize.set(1024, 1024); sunL.shadow.bias = -.0006;
Object.assign(sunL.shadow.camera, { left: -10, right: 10, top: 16, bottom: -16, near: 1, far: 60 });
const rim = new T.DirectionalLight('#a8d8ff', .28); rim.position.set(4, 5, -12); scene.add(rim);

// toon look: 3-step shading + inverted-hull outlines
const grad = new T.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, T.LuminanceFormat);
grad.minFilter = grad.magFilter = T.NearestFilter; grad.generateMipmaps = false; grad.needsUpdate = true;
const MATS = {};
const toon = (col, extra = {}) => MATS[col + JSON.stringify(extra)] || (MATS[col + JSON.stringify(extra)] = new T.MeshToonMaterial({ color: col, gradientMap: grad, ...extra }));
const OUTM = new T.MeshBasicMaterial({ color: '#2a1c14', side: T.BackSide });
function mesh(geo, col, outline = .04, extra) {
  const m = new T.Mesh(geo, typeof col === 'string' ? toon(col, extra) : col);
  if (outline) { const o = new T.Mesh(geo, OUTM); o.scale.setScalar(1 + outline); m.add(o); }
  return m;
}
const G_ = { // shared geometries
  box: new T.BoxGeometry(1, 1, 1), sph: new T.SphereGeometry(1, 18, 12), cyl: new T.CylinderGeometry(1, 1, 1, 14),
  cone: new T.ConeGeometry(1, 1, 16), sphLo: new T.SphereGeometry(1, 10, 8)
};
function shade(g) { g.traverse(m => { if (m.isMesh && m.material !== OUTM && !m.material.transparent) { m.castShadow = true; m.receiveShadow = true; } }); return g; }
function boxM(w, h, d, col, ol = .03) { const m = mesh(G_.box, col, 0); m.scale.set(w, h, d); if (ol) { const o = new T.Mesh(G_.box, OUTM); o.scale.set(1 + ol / w * 2, 1 + ol / h * 2, 1 + ol / d * 2); m.add(o); } return m; }

// ---------------- curved world: everything bends gently down and sideways with distance ----------------
const BENDU = { value: new T.Vector2(0, .00062) };
T.ShaderChunk.clipping_planes_pars_vertex += '\n#ifndef NOBEND\nuniform vec2 uBend;\n#endif\n';
const BENDGL = '\n#ifndef NOBEND\nif (projectionMatrix[2][3] < -.5) { float bz = mvPosition.z * mvPosition.z; mvPosition.y -= bz * uBend.y; mvPosition.x += bz * uBend.x; }\n#endif\n';
T.ShaderChunk.project_vertex = T.ShaderChunk.project_vertex.replace('gl_Position = projectionMatrix * mvPosition;', BENDGL + 'gl_Position = projectionMatrix * mvPosition;');
T.ShaderLib.sprite.vertexShader = T.ShaderLib.sprite.vertexShader.replace('gl_Position = projectionMatrix * mvPosition;', BENDGL + 'gl_Position = projectionMatrix * mvPosition;');
T.Material.prototype.onBeforeCompile = function (sh) {
  sh.uniforms.uBend = BENDU;
  if (this.userData && this.userData.rim) { // soft light along the silhouette
    sh.uniforms.uRim = RIMU;
    sh.fragmentShader = 'uniform vec3 uRim;\n' + sh.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
      'float rimF = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.6); outgoingLight += uRim * smoothstep(.25, .75, rimF) * (.35 + .65 * clamp(normal.y * .6 + .5, 0., 1.));\ngl_FragColor = vec4( outgoingLight, diffuseColor.a );');
  }
};
T.Material.prototype.customProgramCacheKey = function () { return this.userData && this.userData.rim ? 'rim' : 'std'; };
const RIMU = { value: new T.Color('#ffb98a') };

// sky dome, painted by a small shader so the time of day can change while she runs
const SKYU = { top: { value: new T.Color() }, mid: { value: new T.Color() }, low: { value: new T.Color() }, hor: { value: new T.Color() }, sunC: { value: new T.Color() }, sunD: { value: new T.Vector3() }, night: { value: 0 } };
const sky = new T.Mesh(new T.SphereGeometry(300, 24, 16), new T.ShaderMaterial({
  uniforms: SKYU, side: T.BackSide, depthWrite: false, depthTest: false, fog: false,
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec3 d; uniform vec3 top, mid, low, hor, sunC, sunD; uniform float night;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  void main(){ vec3 n = normalize(d); float h = n.y + .085;
    vec3 c = mix(hor, low, smoothstep(0., .1, h)); c = mix(c, mid, smoothstep(.07, .24, h)); c = mix(c, top, smoothstep(.2, .5, h));
    float s = dot(n, normalize(sunD)); c += sunC * (pow(max(s, 0.), 90.) * .4 + pow(max(s, 0.), 9.) * .2);
    c = mix(c, mix(sunC, vec3(1.), .55), smoothstep(.9962, .9968, s));
    vec2 g = vec2(atan(n.x, -n.z) * 60., n.y * 60.), id = floor(g); float st = step(.965, hash(id)) * smoothstep(.16, .02, length(fract(g) - .5));
    c += st * night * smoothstep(.1, .3, h);
    gl_FragColor = vec4(c, 1.); }`
}));
sky.renderOrder = -20; sky.frustumCulled = false; scene.add(sky);

// palettes for the time of day
const PALS = [
  { n: 'tramonto', top: '#2b4aa0', mid: '#8a6cb8', low: '#f58a80', hor: '#ffcf8c', fog: '#f7b48e', sunC: '#ffb765', sunY: .005, night: 0, key: '#ffd6ae', keyI: .8, sky: '#ffe6da', gr: '#7a6486', hemi: .6, rim: '#ffb07a', cloud: '#ffc9b8', sea: '#6fb2d8', ridge: '#8a6a98' },
  { n: 'sera', top: '#111a4c', mid: '#30408c', low: '#8a5fa6', hor: '#f29a8e', fog: '#8d76ae', sunC: '#ff9a7a', sunY: -.12, night: 1, key: '#b9c4ff', keyI: .72, sky: '#a9b4f0', gr: '#4a4470', hemi: .62, rim: '#a9b8ff', cloud: '#8f7fc0', sea: '#4a78b8', ridge: '#4a4a86' },
  { n: 'alba', top: '#4f8fdc', mid: '#a5b8ee', low: '#ffc3bd', hor: '#ffe9b8', fog: '#ffd6bf', sunC: '#ffd890', sunY: .05, night: 0, key: '#ffe2bd', keyI: .8, sky: '#fff0e6', gr: '#8a86a0', hemi: .62, rim: '#ffd9b0', cloud: '#fff0ea', sea: '#86cbe4', ridge: '#94a0c4' },
  { n: 'giorno', top: '#1f7fe0', mid: '#5fb4f2', low: '#b4e2f8', hor: '#eef7ee', fog: '#cfeaf3', sunC: '#fff6d8', sunY: .6, night: 0, key: '#fff4dc', keyI: .84, sky: '#f2faff', gr: '#9a9484', hemi: .62, rim: '#ffffff', cloud: '#ffffff', sea: '#5cc4e6', ridge: '#7fae9c' }
].map(p => { for (const k of ['top', 'mid', 'low', 'hor', 'fog', 'sunC', 'key', 'sky', 'gr', 'rim', 'cloud', 'sea', 'ridge']) p[k] = new T.Color(p[k]); return p; });
const cloudMat = new T.SpriteMaterial({ transparent: true, depthWrite: false, fog: false });
cloudMat.defines = { NOBEND: 1 };
const ridgeMats = [.42, .7].map(() => { const m = new T.MeshBasicMaterial({ fog: false }); m.defines = { NOBEND: 1 }; return m; });
const _pc = new T.Color();
function setTime(dist) { // 420 m per moment of the day, with a slow cross-fade
  const L = 420, i = Math.floor(dist / L), u = Math.min(1, Math.max(0, (dist / L - i - .72) / .28)), k = u * u * (3 - 2 * u);
  const a = PALS[i % 4], b = PALS[(i + 1) % 4], mix = (c, n) => c.copy(a[n]).lerp(b[n], k), num = n => a[n] + (b[n] - a[n]) * k;
  for (const n of ['top', 'mid', 'low', 'hor', 'sunC']) mix(SKYU[n].value, n);
  const night = SKYU.night.value = num('night'); SKYU.sunD.value.set(-.27, num('sunY'), -.96);
  mix(FOG, 'fog'); scene.fog.color.copy(FOG);
  mix(sunL.color, 'key'); sunL.intensity = num('keyI'); mix(hemi.color, 'sky'); mix(hemi.groundColor, 'gr'); hemi.intensity = num('hemi');
  mix(RIMU.value, 'rim').multiplyScalar(.55); mix(cloudMat.color, 'cloud'); mix(sea.material.color, 'sea');
  mix(_pc, 'ridge'); ridgeMats[0].color.copy(_pc).lerp(FOG, .5); ridgeMats[1].color.copy(_pc).lerp(FOG, .15);
  facadeMat.emissiveIntensity = night * 1.1; glowMat.opacity = .25 + night * .7; poolMat.opacity = night * .42; glitMat.opacity = .85 - night * .45;
}

// ---------------- baking: merges a whole object into a few vertex-coloured meshes ----------------
const BAKE = new T.MeshToonMaterial({ vertexColors: true, gradientMap: grad }), BAKERIM = new T.MeshToonMaterial({ vertexColors: true, gradientMap: grad });
BAKERIM.userData.rim = 1;
const BAKELIT = new T.MeshBasicMaterial({ vertexColors: true });
const _flat = new Map();
function flatGeo(g) { let f = _flat.get(g.uuid); if (!f) { f = g.index ? g.toNonIndexed() : g; _flat.set(g.uuid, f); } return f; }
function mergeGeos(items) { // items: [geometry, matrix, color|null, doubleSided]
  let n = 0; for (const it of items) n += flatGeo(it[0]).attributes.position.count * (it[3] ? 2 : 1);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), U = new Float32Array(n * 2), v = new T.Vector3(), nm = new T.Matrix3(); let o = 0;
  for (const [g0, m, col, ds] of items) {
    const g = flatGeo(g0), p = g.attributes.position, nn = g.attributes.normal, uv = g.attributes.uv; nm.getNormalMatrix(m);
    for (let pass = 0; pass < (ds ? 2 : 1); pass++) {
      const flip = (m.determinant() < 0) !== (pass === 1);
      for (let i = 0; i < p.count; i++) {
        const j = flip ? i - i % 3 + (2 - i % 3) : i;
        v.fromBufferAttribute(p, j).applyMatrix4(m); P[o * 3] = v.x; P[o * 3 + 1] = v.y; P[o * 3 + 2] = v.z;
        v.fromBufferAttribute(nn, j).applyMatrix3(nm).normalize(); if (pass) v.negate(); N[o * 3] = v.x; N[o * 3 + 1] = v.y; N[o * 3 + 2] = v.z;
        C[o * 3] = col ? col.r : 1; C[o * 3 + 1] = col ? col.g : 1; C[o * 3 + 2] = col ? col.b : 1;
        if (uv) { U[o * 2] = uv.getX(j); U[o * 2 + 1] = uv.getY(j); } o++;
      }
    }
  }
  const r = new T.BufferGeometry(); r.setAttribute('position', new T.BufferAttribute(P, 3)); r.setAttribute('normal', new T.BufferAttribute(N, 3)); r.setAttribute('color', new T.BufferAttribute(C, 3)); r.setAttribute('uv', new T.BufferAttribute(U, 2));
  r.computeBoundingSphere(); r.boundingSphere.radius += 5; return r; // room for the world bend
}
function bake(g, { direct = false, rim = false, shadow = true } = {}) { // direct: only meshes right under g (keeps the sub-pivots)
  g.updateMatrixWorld(true);
  const inv = new T.Matrix4().copy(g.matrixWorld).invert(), B = new Map(), gone = [], keep = [];
  const visit = m => {
    if (m.isSprite) { keep.push(m); return; }
    if (m.isMesh) {
      const mt = m.material, rel = new T.Matrix4().multiplyMatrices(inv, m.matrixWorld);
      const plain = mt.isMeshToonMaterial && Object.values(MATS).includes(mt);
      const lit = mt.isMeshBasicMaterial && mt !== OUTM && !mt.map && !mt.transparent;
      const key = plain ? (rim ? BAKERIM : BAKE) : lit ? BAKELIT : mt;
      if (!B.has(key)) B.set(key, []); B.get(key).push([m.geometry, rel, plain || lit ? mt.color : null, mt.side === T.DoubleSide && plain]);
      gone.push(m);
    }
    for (const c of m.children) if (!direct || (m !== g && m.isMesh) || c.isMesh) visit(c);
  };
  for (const c of g.children) if (!direct || c.isMesh) visit(c);
  for (const s of keep) { s.updateMatrixWorld(); const rel = new T.Matrix4().multiplyMatrices(inv, s.matrixWorld); rel.decompose(s.position, s.quaternion, s.scale); }
  if (direct) { for (const c of [...g.children]) if (c.isMesh) g.remove(c); } else { while (g.children.length) g.remove(g.children[0]); for (const s of keep) g.add(s); }
  for (const [mt, items] of B) { const m = new T.Mesh(mergeGeos(items), mt); m.castShadow = shadow && mt !== OUTM && mt !== BAKELIT && !mt.transparent; m.receiveShadow = mt !== OUTM && mt !== BAKELIT; g.add(m); }
  return g;
}
const ico = d => new T.IcosahedronGeometry(1, d), ICO1 = ico(1), ICO0 = ico(0);
const blob = (col, sx, sy, sz, ol = .06, g = ICO1) => { const m = mesh(g, col, ol); m.scale.set(sx, sy, sz); return m; };
const at = (g, m, x, y, z) => { m.position.set(x, y, z); g.add(m); return m; };

// ---------------- textures drawn in code ----------------
function canvasTex(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; } t.anisotropy = 8; return t; }
const rrect = (x, X, Y, w, h, r) => { x.beginPath(); if (x.roundRect) x.roundRect(X, Y, w, h, r); else x.rect(X, Y, w, h); x.fill(); };
const roadTex = canvasTex(512, 512, (x, w, h) => { // fine stone setts, laid in courses, with a pale stone line between the lanes
  x.fillStyle = '#a08f7c'; x.fillRect(0, 0, w, h);
  const cols = ['#d9ccb8', '#d0c1aa', '#e0d5c3', '#cbbca5', '#d5c8b2', '#cfc4b4', '#dccdb4'];
  const N = 24, s = w / N;
  for (let r = 0; r < N; r++) for (let c = -1; c <= N; c++) {
    const X = c * s + (r % 2) * s / 2, Y = r * s, k = (r * 13 + ((c + N) % N) * 7) % 7;
    x.fillStyle = cols[k]; rrect(x, X + 1.2, Y + 1.2, s - 2.4, s - 2.4, 5);
    x.fillStyle = '#ffffff26'; x.fillRect(X + 4, Y + 3, s - 9, 2.5); x.fillStyle = '#5a463010'; x.fillRect(X + 3, Y + s - 6, s - 6, 3.5);
  }
  for (const lx of [w / 3, w * 2 / 3]) { x.fillStyle = '#a08f7c'; x.fillRect(lx - 8, 0, 16, h); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#fff8ea' : '#fbf0dc'; rrect(x, lx - 6.5, i * 64 + 1.5, 13, 61, 3); } }
}, true);
const paveTex = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#b9a88f'; x.fillRect(0, 0, w, h); const c = ['#dccbb0', '#d3c0a3', '#e3d5bd', '#d7c4aa']; for (let r = 0; r < 2; r++) for (let q = -1; q < 2; q++) { x.fillStyle = c[(r * 2 + q + 4) % 4]; rrect(x, q * 128 + r * 64 + 2, r * 128 + 2, 124, 124, 5); x.fillStyle = '#ffffff30'; x.fillRect(q * 128 + r * 64 + 8, r * 128 + 6, 112, 4); } }, true);
const sandTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#efd8a8'; x.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { x.fillStyle = pick(['#e3c78f', '#f8e8c2', '#dcbf88']); x.fillRect(Math.random() * w, Math.random() * h, 2.4, 1.6); } }, true);
const foamTex = canvasTex(64, 256, (x, w, h) => { for (const [a, o, c] of [[14, 26, '#ffffff'], [9, 44, '#ffffffaa']]) { x.fillStyle = c; x.beginPath(); for (let y = 0; y <= h; y += 4) x.lineTo(o + Math.sin(y / h * Math.PI * 4 + a) * 7 + Math.sin(y / h * Math.PI * 10) * 2.5, y); for (let y = h; y >= 0; y -= 4) x.lineTo(o - a * .8 + Math.sin(y / h * Math.PI * 4 + a + .7) * 6, y); x.fill(); } }, true);
const glowTex = canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 31); g.addColorStop(0, '#fff'); g.addColorStop(.25, '#ffffffaa'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
const glitTex = canvasTex(64, 256, (x, w, h) => { for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(255,${220 + Math.random() * 35 | 0},${150 + Math.random() * 80 | 0},${.4 + Math.random() * .6})`; const X = w / 2 + (Math.random() + Math.random() - 1) * w * .5; x.fillRect(X, Math.random() * h, 4 + Math.random() * 12, 2); } }, true);
const seaTex = canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = '#c4e2f0'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) { const y = Math.random() * h, X = Math.random() * w, l = rnd(14, 44); x.strokeStyle = i % 3 ? '#9fcbe0' : '#ffffff'; x.lineWidth = i % 3 ? 5 : 2.5; x.lineCap = 'round'; for (const ox of [0, -w]) { x.beginPath(); x.moveTo(X + ox, y); x.quadraticCurveTo(X + ox + l / 2, y - 5, X + ox + l, y); x.stroke(); } }
}, true);
const cloudTex = canvasTex(256, 110, (x, w, h) => { // puffy cloud, flat underside in shade
  const P = [[58, 74, 30], [96, 54, 40], [142, 46, 44], [184, 64, 34], [214, 80, 22], [30, 86, 18]];
  const puff = (dy, k) => { x.beginPath(); for (const [a, b, r] of P) { x.moveTo(a + r * k, b + dy); x.arc(a, b + dy, r * k, 0, 7); } x.fill(); };
  x.save(); x.beginPath(); x.rect(6, 4, w - 12, 92); x.clip(); x.fillStyle = '#c9bfd2'; puff(4, 1); x.fillStyle = '#ffffff'; puff(-5, .93); x.restore();
});
const HOUSE_COLS = ['#eda94a', '#e58468', '#f4d29a', '#dd7652', '#f6bfaa', '#edcb74', '#cf6249', '#f3dfb4'];
const FLOORS = 4, FLOOR_H = 110, TOP = 40; // texture layout, shared with balcony placement
const [facadeAtlas, facadeGlow] = [0, 1].map(glow => canvasTex(1024, 1024, (x) => { // 8 facades in one picture; the second one is what lights up at night
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  HOUSE_COLS.forEach((col, k) => {
    const w = 256, h = 512; x.save(); x.translate((k % 4) * 256, (k >> 2) * 512); x.beginPath(); x.rect(0, 0, w, h); x.clip();
    const F = (c, ...a) => { if (!glow) { x.fillStyle = c; x.fillRect(...a); } };
    x.fillStyle = glow ? '#000' : col; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { const a = R(), b = R(), c = R(); F(i % 2 ? '#ffffff14' : '#7a3a1410', a * w - 30, b * h, 40 + c * 70, 14 + c * 26); }
    F('#7a5a4022', 0, h - 74, w, 74); F('#fff3dc', 0, h - 78, w, 7); F('#fff3dc', 0, 8, w, 13); F('#00000026', 0, 21, w, 5);
    for (const X of [0, w - 12]) for (let y = 30; y < h - 80; y += 26) F('#fff3dc', X, y, y % 52 < 26 ? 12 : 9, 22); // corner stones
    for (let r = 0; r < FLOORS - 1; r++) for (let c = 0; c < 2; c++) {
      const X = 40 + c * 120, Y = TOP + r * FLOOR_H, lit = R() < .62, shut = R() < .16;
      F('#fff6e4', X + 9, Y - 9, 58, 88); F('#fff6e4', X + 3, Y - 16, 70, 9); F('#00000022', X + 3, Y - 7, 70, 3); F('#e6d5b8', X + 5, Y + 77, 66, 6);
      if (glow) { if (lit && !shut) { const g = x.createLinearGradient(0, Y, 0, Y + 70); g.addColorStop(0, '#ffb24a'); g.addColorStop(1, '#ffd98a'); x.fillStyle = g; x.fillRect(X + 18, Y, 40, 70); x.fillStyle = '#6a4018'; x.fillRect(X + 36, Y, 4, 70); x.fillRect(X + 18, Y + 26, 40, 3); } continue; }
      const g = x.createLinearGradient(X, Y, X + 40, Y + 70); g.addColorStop(0, '#5f8fae'); g.addColorStop(.5, '#34566f'); g.addColorStop(1, '#27414f'); x.fillStyle = g; x.fillRect(X + 18, Y, 40, 70);
      F('#ffffffcc', X + 19, Y, 9, 62); F('#ffffffaa', X + 48, Y, 9, 62); F('#fff6e4', X + 36, Y, 4, 70); F('#fff6e4', X + 18, Y + 26, 40, 3);
      const S1 = k % 3 === 1 ? ['#4f7f9a', '#355f78'] : ['#3f8a5a', '#28603e'];
      for (const [sx, sw] of shut ? [[X + 17, 21], [X + 38, 21]] : [[X - 6, 22], [X + 60, 22]]) { F(S1[0], sx, Y - 1, sw, 72); for (let q = 0; q < 10; q++) F(S1[1], sx + 3, Y + 4 + q * 6.6, sw - 6, 2.6); F(S1[1], sx, Y + 33, sw, 3); }
    }
    // ground floor: arched door and a shop window
    const arch = (c, X, r, y) => { x.fillStyle = c; x.beginPath(); x.moveTo(X - r, h); x.lineTo(X - r, y); x.arc(X, y, r, Math.PI, 0); x.lineTo(X + r, h); x.fill(); };
    if (glow) { x.fillStyle = '#ffc163'; x.fillRect(146, h - 60, 78, 40); arch('#8a5a20', 64, 12, h - 46); }
    else { arch('#fff3dc', 64, 35, h - 40); arch(['#7a4a2c', '#2f5f49', '#7d3a34', '#345a78'][k % 4], 64, 27, h - 40); F('#00000030', 62, h - 66, 3, 66); F('#f2c14e', 70, h - 28, 5, 5); F('#fff3dc', 138, h - 68, 94, 56); F('#3a5262', 146, h - 60, 78, 40); F('#ffffff40', 152, h - 58, 10, 36); for (let q = 0; q < 6; q++) F(['#e4572e', '#f2c14e', '#7a3bb0', '#5b9a45'][q % 4], 150 + q * 12, h - 30, 9, 9); }
    x.restore();
  });
}));
const BUSC = [['#2f8fc4', '#f7f2e6', '#1d6a98'], ['#e4633c', '#fff3dc', '#b8482a'], ['#3f9a72', '#fdf3d8', '#2b7354']];
const busTex = BUSC.map(([a, b, d], k) => canvasTex(1024, 256, (x, w, h) => {
  x.fillStyle = a; x.fillRect(0, 0, w, h); x.fillStyle = b; x.fillRect(0, 0, w, 14); x.fillRect(0, 128, w, 40); x.fillStyle = d; x.fillRect(0, 168, w, 6); x.fillRect(0, h - 26, w, 26);
  for (let i = 0; i < 7; i++) { const X = 26 + i * 142, W = 118; x.fillStyle = d; rrect(x, X - 5, 21, W + 10, 98, 16); const g = x.createLinearGradient(X, 26, X + W, 114); g.addColorStop(0, '#8fc3dd'); g.addColorStop(.45, '#3b6681'); g.addColorStop(1, '#27475c'); x.fillStyle = g; rrect(x, X, 26, W, 88, 12);
    if (i % 3 !== 2) { x.fillStyle = pick(['#e8b48c', '#d99a74']); x.beginPath(); x.arc(X + 70, 80, 16, 0, 7); x.fill(); x.fillStyle = pick(['#3a2a22', '#e0b45c', '#7a4a2c']); x.beginPath(); x.arc(X + 70, 74, 17, Math.PI, 0); x.fill(); x.fillStyle = pick(['#f2c14e', '#ffffff', '#e4572e']); rrect(x, X + 48, 96, 44, 18, 8); }
    x.fillStyle = '#ffffff4d'; x.beginPath(); x.moveTo(X + 14, 114); x.lineTo(X + 44, 26); x.lineTo(X + 60, 26); x.lineTo(X + 30, 114); x.fill(); }
  x.fillStyle = d; x.font = '800 30px sans-serif'; x.fillText(['RIVIERA', 'LEVANTE', 'LITORANEA'][k], 40, 159); x.beginPath(); x.arc(w - 50, 148, 11, 0, 7); x.fill();
}));
const busFront = BUSC.map(([a, b, d], k) => canvasTex(256, 384, (x, w, h) => {
  x.fillStyle = a; x.fillRect(0, 0, w, h); x.fillStyle = '#1b2530'; rrect(x, 36, 14, 184, 42, 10); x.fillStyle = '#ffd34d'; x.font = '800 30px sans-serif'; x.textAlign = 'center'; x.fillText(['MARE', 'VIGNE', 'PORTO'][k], 128, 46);
  x.fillStyle = d; rrect(x, 12, 64, 232, 144, 26); const g = x.createLinearGradient(20, 70, 230, 200); g.addColorStop(0, '#9fd0e6'); g.addColorStop(.5, '#40708c'); g.addColorStop(1, '#294b61'); x.fillStyle = g; rrect(x, 20, 72, 216, 128, 20);
  x.fillStyle = '#e8b48c'; x.beginPath(); x.arc(76, 158, 20, 0, 7); x.fill(); x.fillStyle = '#26384a'; rrect(x, 52, 132, 48, 14, 6); x.fillStyle = '#ffffff'; rrect(x, 50, 178, 54, 22, 8);
  x.fillStyle = '#ffffff44'; x.beginPath(); x.moveTo(130, 200); x.lineTo(176, 72); x.lineTo(204, 72); x.lineTo(158, 200); x.fill(); x.fillStyle = '#1b2530'; x.fillRect(126, 72, 4, 128);
  x.fillStyle = b; x.fillRect(0, 224, w, 46); x.fillStyle = d; x.fillRect(0, 270, w, 7); x.fillStyle = '#1b2530'; rrect(x, 78, 288, 100, 40, 8); x.fillStyle = '#5a6672'; for (let i = 0; i < 4; i++) x.fillRect(86, 294 + i * 8, 84, 3);
  for (const X of [38, 218]) { x.fillStyle = '#d8dde2'; x.beginPath(); x.arc(X, 306, 26, 0, 7); x.fill(); x.fillStyle = '#fff8d8'; x.beginPath(); x.arc(X, 306, 20, 0, 7); x.fill(); }
  x.fillStyle = '#fff'; rrect(x, 92, 344, 72, 22, 4);
}));
const bannerTex = canvasTex(512, 256, (x, w, h) => {
  x.fillStyle = '#fff7ea'; x.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) if (i % 2) { x.fillStyle = '#e4572e'; x.fillRect(i * w / 12, 0, w / 12, h); }
  x.fillStyle = '#5b2a86'; rrect(x, 34, 48, w - 68, 160, 28); x.strokeStyle = '#f2c14e'; x.lineWidth = 6; x.beginPath(); if (x.roundRect) x.roundRect(46, 60, w - 92, 136, 20); else x.rect(46, 60, w - 92, 136); x.stroke();
  x.fillStyle = '#fff7ea'; x.textAlign = 'center'; x.font = '800 44px sans-serif'; x.fillText('FESTA', w / 2, 116); x.fillStyle = '#ffd34d'; x.font = '800 54px sans-serif'; x.fillText('DELL\'UVA', w / 2, 172);
});

// ---------------- static world ----------------
const world = new T.Group(); scene.add(world);
const LANE = 1.5, RUNL = 330, RUNC = -130; // strips that travel with her, cut in short pieces so they can bend
const strips = [];
function strip(w, x, y, mat) { const m = new T.Mesh(new T.PlaneGeometry(w, RUNL, 1, 82), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, 0); m.receiveShadow = true; m.frustumCulled = false; world.add(m); strips.push(m); return m; }
const road = strip(4.8, 0, 0, new T.MeshLambertMaterial({ map: roadTex, color: '#f1e8df' })); roadTex.repeat.set(1, RUNL / 4.8);
const curbGeo = new T.BoxGeometry(.28, .16, RUNL, 1, 1, 82);
for (const x of [-2.52, 2.52]) { const c = new T.Mesh(curbGeo, toon('#d8cfc2')); c.position.set(x, .06, 0); c.receiveShadow = true; c.frustumCulled = false; world.add(c); strips.push(c); }
paveTex.repeat.set(2, RUNL / 2); strip(4.1, 4.65, 0, new T.MeshLambertMaterial({ map: paveTex }));
strip(60, 36.6, -.03, new T.MeshLambertMaterial({ color: '#93a35c' }));
sandTex.repeat.set(3, RUNL / 2.2); strip(5.4, -5.2, -.01, new T.MeshLambertMaterial({ map: sandTex }));
const sea = strip(220, -117.4, -.06, new T.MeshLambertMaterial({ map: seaTex, color: '#7fc3e0' })); sea.receiveShadow = false; seaTex.repeat.set(24, RUNL / 9);
foamTex.repeat.set(1, RUNL / 7); const foam = strip(1.7, -7.95, -.02, new T.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false })); foam.receiveShadow = false;
// clouds and headlands ride with the camera
const farG = new T.Group(); scene.add(farG);
cloudMat.map = cloudTex;
const clouds = [];
for (let i = 0; i < 9; i++) { const c = new T.Sprite(cloudMat); const s = rnd(38, 74); c.scale.set(s, s * .42, 1); c.position.set(-170 + i * 42 + rnd(-10, 10), rnd(22, 74), -215 - i); c.userData.v = rnd(.5, 1.3); c.renderOrder = -10; farG.add(c); clouds.push(c); }
{ // two layers of Ligurian headlands sloping into the sea
  const ridge = (seed, x0, x1, base, h, step) => { const sh = new T.Shape(); sh.moveTo(x0, base); for (let x = x0; x <= x1; x += step) { const u = (x - x0) / (x1 - x0), e = Math.min(1, u * 2.6); sh.lineTo(x, base + 14 * Math.min(1, u * 8) + h * e * (.55 + .3 * Math.sin(x * .045 + seed) + .15 * Math.sin(x * .13 + seed * 2))); } sh.lineTo(x1, base); return new T.ShapeGeometry(sh); };
  const a = new T.Mesh(ridge(1.2, -62, 240, -40, 62, 4), ridgeMats[0]); a.position.z = -235; a.renderOrder = -9; farG.add(a);
  const b = new T.Mesh(ridge(4, -8, 240, -40, 46, 3), ridgeMats[1]); b.position.z = -225; b.renderOrder = -8; farG.add(b);
}
const glitMat = new T.MeshBasicMaterial({ map: glitTex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: .8 });
{
  const gl = new T.Group(), dx = -50, dz = -170, len = Math.hypot(dx, dz);
  const pl = new T.Mesh(new T.PlaneGeometry(13, len, 1, 44), glitMat); pl.frustumCulled = false;
  glitTex.repeat.set(1, 6); pl.rotation.x = -Math.PI / 2; gl.add(pl);
  gl.rotation.y = Math.atan2(-dx, -dz); gl.position.set(-12 + dx / 2, -.02, -20 + dz / 2); farG.add(gl);
}

// ---------------- scenery: every piece is modelled once, baked, then cloned along the road ----------------
const decor = [], TPL = {};
const tpl = (kind, n, fn) => { TPL[kind] = Array.from({ length: n }, (_, i) => { const g = fn(i), ud = g.userData; bake(g, { shadow: ud.shadow !== false }); g.userData = { ...ud, kind }; return g; }); };
const roofGeo = (() => { const sh = new T.Shape(); sh.moveTo(-.5, 0); sh.lineTo(.5, 0); sh.lineTo(0, .32); sh.lineTo(-.5, 0); const g = new T.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -.5); return g; })();
const facadeMat = new T.MeshLambertMaterial({ map: facadeAtlas, emissiveMap: facadeGlow, emissive: '#ffffff', emissiveIntensity: 0 });
const glowMat = new T.SpriteMaterial({ map: glowTex, color: '#ffc861', transparent: true, opacity: .6, blending: T.AdditiveBlending, depthWrite: false });
const poolMat = new T.MeshBasicMaterial({ map: glowTex, color: '#ffb84d', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false });
const facadeGeo = k => { const g = new T.PlaneGeometry(1, 1), uv = g.attributes.uv, cx = k % 4, cy = k >> 2; for (let i = 0; i < 4; i++) uv.setXY(i, (cx + .004 + uv.getX(i) * .992) / 4, 1 - (cy + 1 - uv.getY(i) * .998) / 2); g.rotateY(-Math.PI / 2); return g; };
const IRON = '#26302b', FLOWERS = ['#ff6f91', '#e4572e', '#ffd166', '#c86bfa', '#ffffff'];
function flowerPot(g, x, y, z, s = 1) { at(g, part(G_.cyl, '#c0603a', .1 * s, .16 * s, .1 * s, .05), x, y + .08 * s, z); at(g, blob('#4f8f3f', .16 * s, .13 * s, .16 * s), x, y + .24 * s, z); for (let i = 0; i < 4; i++) at(g, blob(pick(FLOWERS), .05 * s, .05 * s, .05 * s, 0, ICO0), x + rnd(-.12, .12) * s, y + rnd(.28, .36) * s, z + rnd(-.12, .12) * s); }
tpl('house', 12, i => {
  const k = i % 8, w = rnd(5, 7.6), h = rnd(8, 14), d = 6, g = new T.Group(), col = HOUSE_COLS[k];
  at(g, boxM(d, h, w, col, .05), 0, h / 2, 0);
  const f = new T.Mesh(facadeGeo(k), facadeMat); f.scale.set(1, h, w); at(g, f, -d / 2 - .012, h / 2, 0);
  at(g, boxM(d + .5, .28, w + .3, '#fff3dc'), 0, h + .1, 0);
  const roof = mesh(roofGeo, '#b9593c', .02); roof.scale.set(d + .9, 3.4, w + .4); at(g, roof, 0, h + .24, 0);
  for (let q = 0; q < 6; q++) { const rib = boxM(.09, .05, w + .42, '#d0745a', 0); at(g, rib, -3.05 + q * .5, h + .34 + q * .157, 0); }
  const cx = rnd(-1.5, .5), cz = rnd(-w / 3, w / 3); at(g, boxM(.5, 1.4, .5, '#e3cfb0'), cx, h + 1.4, cz); at(g, boxM(.7, .14, .7, '#a24e31'), cx, h + 2.12, cz);
  const fz = -d / 2;
  for (let r = 0; r < FLOORS - 1; r++) { // balconies and window boxes under the painted windows
    const yb = h * (1 - (TOP + r * FLOOR_H + 74) / 512);
    for (const u of [.305, .773]) {
      const z = (u - .5) * w, q = Math.random();
      if (q < .34) {
        at(g, boxM(.62, .1, 1.3, '#efe4d2'), fz - .31, yb, z); at(g, boxM(.04, .05, 1.3, IRON, 0), fz - .6, yb + .56, z);
        for (const zz of [-.63, .63]) at(g, boxM(.6, .05, .04, IRON, 0), fz - .31, yb + .56, z + zz);
        for (let b = 0; b < 8; b++) at(g, boxM(.025, .55, .025, IRON, 0), fz - .6, yb + .28, z - .62 + b * .177);
        for (const zz of [-.4, .05, .45]) if (Math.random() < .75) flowerPot(g, fz - .42, yb + .05, z + zz, .95);
      } else if (q < .66) { at(g, boxM(.24, .16, .95, '#a9623f'), fz - .14, yb + .02, z); for (let b = 0; b < 5; b++) { at(g, blob(b % 2 ? '#5b9a45' : pick(FLOWERS), .13, .11, .13, .06, ICO0), fz - .16, yb + .16, z - .38 + b * .19); } }
    }
    if (i % 3 === 1 && r === 1) { // washing line
      at(g, boxM(.02, .02, w * .8, '#e9e4da', 0), fz - .5, yb + 2.15, 0);
      for (let b = 0; b < 6; b++) { const c = boxM(.03, rnd(.5, .85), rnd(.35, .6), pick(['#ffffff', '#8fc7e8', '#ff8f7a', '#ffe08a', '#b9e0b0']), .012); at(g, c, fz - .5, yb + 2.15 - c.scale.y / 2, -w * .33 + b * w * .132); }
    }
  }
  for (const u of [-1.35, 1.35]) for (let q = 0; q < 3; q++) { // windows on the side that faces her as she runs up
    const y = 2.4 + q * (h - 3) / 3 + .3; if ((i + q + (u > 0)) % 4 === 0) continue;
    at(g, boxM(1.02, 1.42, .06, '#fff3dc', 0), u, y, w / 2 + .01); at(g, boxM(.74, 1.16, .07, '#3a5a70', 0), u, y, w / 2 + .02); at(g, boxM(.06, 1.16, .08, '#fff3dc', 0), u, y, w / 2 + .02); for (const v of [-1, 1]) at(g, boxM(.4, 1.24, .09, i % 3 === 1 ? '#4f7f9a' : '#3f8a5a', .012), u + v * .62, y, w / 2 + .04);
  }
  if (i % 2) { const c = pick(['#2a7bbf', '#e4572e', '#3f8f6a']); for (let b = 0; b < 6; b++) { const aw = boxM(1.3, .07, w * .075, b % 2 ? '#fff7ea' : c, 0); aw.rotation.z = .36; at(g, aw, fz - .58, 2.62, (.23 - .19) * w + b * w * .075); } }
  g.userData = { len: w + .25, x: 6.7 + d / 2 }; return g;
});
const vine = (g, x, y, len) => { // one row of vines
  for (let p = -len / 2; p <= len / 2; p += len / 4) at(g, boxM(.08, 1.25, .08, '#7a5a3a', 0), x, y + .6, p);
  for (let p = 0; p < 9; p++) { const z = -len / 2 + (p + .5) * len / 9; at(g, blob(pick(['#5f9a3f', '#73ad48', '#4f8a3a']), .42, .4, len / 15, .07), x + rnd(-.06, .06), y + 1.02 + rnd(-.08, .08), z); if (p % 2) for (let b = 0; b < 4; b++) at(g, blob('#7a3bb0', .075, .075, .075, 0, ICO0), x - .36 + rnd(-.03, .03), y + .72 - b * .07, z + rnd(-.09, .09)); }
};
const cypress = (g, x, y, z, h) => { at(g, boxM(.14, .6, .14, '#6b4a2c', 0), x, y + .3, z); const c = blob('#3c6a42', h * .13, h * .5, h * .13, .05); at(g, c, x, y + .4 + h * .5, z); };
const olive = (g, x, y, z, s) => { const t = part(G_.cyl, '#86705a', .13 * s, 1.1 * s, .13 * s, .05); t.rotation.z = .12; at(g, t, x, y + .55 * s, z); for (const [a, b, c, r] of [[0, 1.55, 0, .75], [.5, 1.35, .35, .5], [-.5, 1.4, -.3, .55], [.1, 1.45, -.6, .48]]) at(g, blob(pick(['#8fa877', '#7f9a69']), r * s, r * .75 * s, r * s, .05), x + a * s, y + b * s, z + c * s); };
tpl('vigna', 5, i => { // vineyard terraces held by dry-stone walls
  const g = new T.Group(), L = 12;
  for (let s = 0; s < 4; s++) {
    const x = s * 3, y = s * 1.35;
    at(g, boxM(3.1, 1.35 + y, L, '#a4b062', 0), x + 1.55, (1.35 + y) / 2, 0);
    at(g, boxM(.3, 1.35, L, '#b7a488', 0), x, y + .68, 0);
    for (let q = 0; q < (s < 2 ? 26 : 10); q++) { const st = boxM(.1, rnd(.16, .3), rnd(.35, .8), pick(['#cbb999', '#a8957a', '#d8c8ac', '#998870']), 0); at(g, st, x - .16, y + rnd(.12, 1.2), rnd(-L / 2 + .4, L / 2 - .4)); }
    at(g, boxM(.42, .12, L, '#d8c8ac', .02), x, y + 1.4, 0);
    if (s === 3 && i === 2) { const hs = new T.Group(); at(hs, boxM(3, 2.6, 3.6, '#f0d9a8'), 0, 1.3, 0); const rf = mesh(roofGeo, '#b9593c', .03); rf.scale.set(3.6, 2.6, 4.1); at(hs, rf, 0, 2.6, 0); at(hs, boxM(.06, 1.5, .8, '#2f6b45', 0), -1.52, .78, .5); at(hs, boxM(.06, .6, .6, '#2b2520', 0), -1.52, 1.5, -.9); at(g, hs, x + 1.9, y + 1.35, 0); }
    else if (s < 3 || i % 2) vine(g, x + 1.5, y + 1.35, L - .6);
  }
  if (i % 2) cypress(g, 11.4, 5.4, rnd(-4, 4), rnd(5, 7)); else olive(g, 1.6, 1.35, 5.2, 1.1);
  cypress(g, 12.6, 5.4, rnd(-5, 5), rnd(4, 6));
  g.userData = { len: L, x: 6.75 }; return g;
});
const hullGeo = (() => { const g = new T.SphereGeometry(1, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), t = Math.abs(z); p.setX(i, p.getX(i) * (1 - .25 * t * t)); p.setY(i, p.getY(i) * (1 - .35 * t) + .28 * t * t * t); } g.computeVertexNormals(); return g; })();
function gozzo(g, x, y, z, col, s = 1, ry = 0) { // little Ligurian rowing boat
  const b = new T.Group(); const h = mesh(hullGeo, col, .03, { side: T.DoubleSide }); h.scale.set(.72, .72, 1.75); b.add(h);
  const st = mesh(hullGeo, '#ffffff', 0, { side: T.DoubleSide }); st.scale.set(.74, .2, 1.79); b.add(st);
  for (const zz of [-.8, 0, .8]) at(b, boxM(1.05 - Math.abs(zz) * .3, .06, .24, '#b98a5a', 0), 0, -.08, zz);
  const inn = part(G_.cyl, '#8a6240', .52, .02, 1.3, 0); at(b, inn, 0, -.24, 0);
  b.scale.setScalar(s); b.rotation.y = ry; at(g, b, x, y, z);
}
tpl('porto', 5, i => { // harbour front: boats ashore, warehouses, nets
  const g = new T.Group(), L = 11, col = pick(HOUSE_COLS);
  at(g, boxM(16, .14, L, '#cdbfa6', 0), 8, .02, 0);
  if (i === 3) { // lighthouse
    for (let s = 0; s < 6; s++) { const r = 1.5 - s * .13; at(g, part(G_.cyl, s % 2 ? '#e4572e' : '#fff7ea', r, 1.6, r, .03), 7, .8 + s * 1.6, 0); }
    at(g, part(G_.cyl, '#2b3a34', 1.15, .16, 1.15, .04), 7, 9.7, 0); const lt = new T.Mesh(G_.cyl, new T.MeshBasicMaterial({ color: '#fff0b0' })); lt.scale.set(.6, 1, .6); at(g, lt, 7, 10.3, 0); const cp = part(G_.cone, '#e4572e', .95, .9, .95, .04); at(g, cp, 7, 11.2, 0);
    const s = new T.Sprite(glowMat); s.scale.setScalar(6); at(g, s, 7, 10.3, 0);
  } else { const h = rnd(4.4, 5.6); at(g, boxM(5, h, L - .6, col, .05), 9, h / 2, 0); at(g, boxM(5.5, .25, L - .3, '#fff3dc'), 9, h, 0);
    for (const z of [-3.4, 0, 3.4]) { const a = part(G_.cyl, '#fff3dc', 1.15, .06, 1.15, 0); a.rotation.z = Math.PI / 2; at(g, a, 6.47, 2, z); at(g, boxM(.06, 2, 2.3, '#fff3dc', 0), 6.47, 1, z); const b = part(G_.cyl, pick(['#2a6f9f', '#3f7f5a', '#9f4a35']), .95, .08, .95, 0); b.rotation.z = Math.PI / 2; at(g, b, 6.44, 2, z); at(g, boxM(.08, 2, 1.9, b.material === toon('#2a6f9f') ? '#2a6f9f' : b.material === toon('#3f7f5a') ? '#3f7f5a' : '#9f4a35', 0), 6.44, 1, z); } }
  const cols = shuffle(['#2a7bbf', '#e4572e', '#f2b544', '#3f8f6a', '#ffffff']);
  for (const [n, z] of [[0, -3], [1, .9], [2, 4.2]]) { if (n === 2 && i % 2) { for (let q = 0; q < 5; q++) at(g, blob(q % 2 ? '#4a8a9a' : '#3a7484', .55, .32, .5, .05), 2.6 + rnd(-.5, .5), .25 + q * .1, z + rnd(-.5, .5)); for (let q = 0; q < 6; q++) at(g, blob('#f2843c', .1, .1, .1, .1, ICO0), 2.6 + rnd(-.8, .8), .5 + rnd(0, .3), z + rnd(-.8, .8)); continue; }
    gozzo(g, 2.7, .98, z, cols[n], 1, rnd(-.2, .2)); for (const zz of [-.7, .7]) at(g, boxM(1.1, .34, .12, '#7a5a3a', .03), 2.7, .24, z + zz); }
  for (const z of [-4.6, 2.6]) { at(g, part(G_.cyl, '#3a3f45', .16, .5, .16, .06), .5, .3, z); at(g, blob('#3a3f45', .24, .12, .24), .5, .6, z); }
  g.userData = { len: L, x: 6.75 }; return g;
});
const canopy = (c1, c2) => { const g = new T.Group(); for (let i = 0; i < 8; i++) { const m = new T.Mesh(CANO, toon(i % 2 ? c1 : c2, { side: T.DoubleSide })); m.rotation.y = i * Math.PI / 4; g.add(m); } const o = new T.Mesh(CANOF, OUTM); o.scale.set(1.04, 1.12, 1.04); g.add(o); at(g, blob('#ffffff', .06, .09, .06, 0, ICO0), 0, .56, 0); return g; };
const CANO = new T.ConeGeometry(1, .5, 3, 1, true, 0, Math.PI / 4), CANOF = new T.ConeGeometry(1, .5, 16, 1, true); CANO.translate(0, .25, 0); CANOF.translate(0, .25, 0);
const USTR = [['#e4572e', '#fff4e4'], ['#2a7bbf', '#fff4e4'], ['#f2b544', '#fff4e4'], ['#3f9a7a', '#fff4e4']];
tpl('umb', 4, i => { const g = new T.Group(), u = canopy(...USTR[i]); at(g, part(G_.cyl, '#f4ede0', .045, 2.3, .045, 0), 0, 1.15, 0); u.scale.set(1.45, 1.3, 1.45); u.rotation.z = .1; at(g, u, 0, 1.95, 0);
  for (const s of [-1, 1]) { const x = s * .85; at(g, boxM(.68, .1, 1.75, '#fff7ea'), x, .34, 0); at(g, boxM(.6, .08, 1.65, USTR[i][0], 0), x, .42, 0); const bk = boxM(.68, .08, .7, '#fff7ea'); bk.rotation.x = -.55; at(g, bk, x, .55, .95); for (const zz of [-.7, .7]) at(g, boxM(.6, .3, .06, '#b98a5a', 0), x, .16, zz); }
  g.userData = { len: 4.6 }; return g; });
tpl('cabine', 3, i => { const g = new T.Group(); for (let n = 0; n < 3; n++) { const c = USTR[(i + n) % 4][0], z = (n - 1) * 1.55; at(g, boxM(1.5, 2.1, 1.35, '#fff4e4'), 0, 1.15, z); for (let q = 0; q < 4; q++) at(g, boxM(.03, 2.08, .17, c, 0), .765, 1.15, z - .5 + q * .335); at(g, boxM(.05, 1.5, .6, c, .012), .78, .95, z); const rf = mesh(roofGeo, c, .05); rf.scale.set(1.45, 1.7, 1.8); rf.rotation.y = Math.PI / 2; at(g, rf, 0, 2.2, z); at(g, boxM(1.6, .12, 1.5, '#b98a5a', 0), 0, .08, z); } g.userData = { len: 8 }; return g; });
const frondGeo = (() => { // drooping palm leaf, folded along the middle
  const P = [], N = 7; const pt = (t, s) => { const w = .3 * Math.sin(Math.PI * Math.min(1, .12 + t * .9)) , r = t * 1.95; return [r, .42 * Math.sin(t * 2.2) - t * t * 1.15 - (s ? .13 * (w / .3) : 0), s * w]; };
  for (let i = 0; i < N; i++) { const a = i / N, b = (i + 1) / N; for (const s of [-1, 1]) { const q = [pt(a, 0), pt(b, 0), pt(a, s), pt(b, s), pt(b, 0), pt(b - .07, s)]; P.push(...q[0], ...q[1], ...q[2], ...q[1], ...q[5], ...q[2]); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); return g; })();
tpl('palm', 4, i => { const g = new T.Group(), H = rnd(4.2, 5.4), lean = rnd(-.5, .7); let x = 0;
  for (let s = 0; s < 9; s++) { const u = s / 8; x = lean * u * u; const r = .2 - u * .075; const t = part(G_.cyl, s % 2 ? '#a5835a' : '#8f6e46', r * (s % 2 ? 1.02 : 1.12), H / 9 + .06, r * (s % 2 ? 1.02 : 1.12), .05); t.rotation.z = -Math.atan(lean * u * 2 / H * .9); at(g, t, x - lean * u * .06, (s + .5) * H / 9, 0); }
  for (let f = 0; f < 11; f++) { const m = new T.Mesh(frondGeo, toon(f % 3 ? '#4fa04c' : '#3c8a48', { side: T.DoubleSide })); m.rotation.y = f / 11 * Math.PI * 2 + rnd(-.15, .15); m.rotation.z = f % 2 ? .16 : -.08; m.scale.setScalar(rnd(.95, 1.15)); at(g, m, x, H, 0); }
  for (let c = 0; c < 4; c++) at(g, blob('#d99a3c', .12, .13, .12), x + Math.cos(c * 1.6) * .2, H - .16, Math.sin(c * 1.6) * .2);
  g.userData = { len: 15 }; return g; });
tpl('lamp', 1, () => { const g = new T.Group(), I = '#24342e'; at(g, part(G_.cyl, I, .13, .5, .13, .06), 0, .25, 0); at(g, part(G_.cyl, I, .055, 3.7, .055, .1), 0, 1.9, 0); at(g, boxM(.7, .05, .05, I, 0), -.3, 3.65, 0); const br = boxM(.45, .04, .04, I, 0); br.rotation.z = -.7; at(g, br, -.2, 3.48, 0);
  at(g, part(G_.cone, I, .24, .2, .24, .05), -.6, 3.58, 0); const l = new T.Mesh(ICO1, new T.MeshBasicMaterial({ color: '#fff0bd' })); l.scale.set(.15, .2, .15); at(g, l, -.6, 3.38, 0);
  const s = new T.Sprite(glowMat); s.scale.setScalar(2.1); at(g, s, -.6, 3.38, 0); const p = new T.Mesh(new T.PlaneGeometry(4.6, 4.6), poolMat); p.rotation.x = -Math.PI / 2; at(g, p, -.9, .03, 0); g.userData = { len: 13 }; return g; });
const sailGeo = (() => { const sh = new T.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(.5, 1.6, 0, 3.4); sh.quadraticCurveTo(1.5, 1.5, 1.8, 0); sh.lineTo(0, 0); return new T.ShapeGeometry(sh, 5); })();
tpl('boat', 4, i => { const g = new T.Group(), c = ['#ffffff', '#e4572e', '#2a7bbf', '#f2b544'][i]; if (i === 3) gozzo(g, 0, .42, 0, c, 1.25); else { gozzo(g, 0, .42, 0, c, 1.35); at(g, boxM(.07, 4, .07, '#6b5a45', 0), 0, 2.3, -.1); const m = new T.Mesh(sailGeo, toon(['#fff7ea', '#ffd7c2', '#fff7ea'][i], { side: T.DoubleSide })); m.rotation.y = -Math.PI / 2; at(g, m, 0, .75, 0); const j = new T.Mesh(sailGeo, toon('#ffe9d2', { side: T.DoubleSide })); j.rotation.y = Math.PI / 2; j.scale.set(.6, .8, 1); at(g, j, 0, .75, -.2); } g.userData = { len: 18, shadow: false }; return g; });
const flagGeo = new T.ConeGeometry(.21, .44, 3), FLAGS = ['#e4572e', '#f2b544', '#2a7bbf', '#ffffff', '#5f8f5a'];
tpl('bunt', 2, k => { const g = new T.Group(); for (const x of [-3.1, 3.1]) { at(g, boxM(.09, 7, .09, '#4a4650', 0), x, 3.5, 0); at(g, blob('#f2b544', .12, .12, .12), x, 7.05, 0); }
  let prev = null; for (let i = 0; i <= 16; i++) { const u = i / 16, x = -3.05 + u * 6.1, y = 6.8 - Math.sin(u * Math.PI) * .8; if (i < 16) { if (k) { const l = new T.Mesh(ICO0, new T.MeshBasicMaterial({ color: ['#ffd98a', '#ff9a7a', '#9fe0c0'][i % 3] })); l.scale.setScalar(.1); at(g, l, x + .19, y - .16, 0); } else { const f = new T.Mesh(flagGeo, toon(FLAGS[i % 5])); f.rotation.x = Math.PI; f.scale.z = .2; at(g, f, x + .19, y - .24, 0); } }
    if (prev) { const dx = x - prev[0], dy = y - prev[1], s = boxM(Math.hypot(dx, dy), .03, .03, '#f4efe6', 0); s.rotation.z = Math.atan2(dy, dx); at(g, s, (x + prev[0]) / 2, (y + prev[1]) / 2, 0); } prev = [x, y]; }
  g.userData = { len: 38, shadow: false }; return g; });
tpl('prop', 8, i => { const g = new T.Group();
  if (i < 2) for (const z of [-.8, .8]) { flowerPot(g, 0, 0, z, 2.6); }
  else if (i < 5) { const c = USTR[i - 2]; for (const zz of [0]) { at(g, part(G_.cyl, '#ffffff', .5, .05, .5, .05), 0, .78, zz); at(g, boxM(.07, .76, .07, '#444', 0), 0, .39, zz); at(g, part(G_.cyl, '#ffffff', .09, .12, .09, .08), .15, .86, .1); at(g, part(G_.cyl, '#7a3bb0', .06, .16, .06, .08), -.12, .88, -.12); } for (const z of [-.85, .85]) { at(g, boxM(.46, .06, .46, c[0]), 0, .48, z); at(g, boxM(.46, .55, .06, c[0]), 0, .78, z + Math.sign(z) * .22); for (const x of [-.18, .18]) at(g, boxM(.05, .46, .05, '#5a4634', 0), x, .23, z); } const u = canopy(...c); u.scale.set(1.35, 1.2, 1.35); at(g, u, 0, 2.05, 0); at(g, boxM(.05, 2.3, .05, '#e8dcc6', 0), 0, 1.15, 0); }
  else if (i < 7) { const c = i === 5 ? '#7fd1c1' : '#f0664a', v = new T.Group(); at(v, blob(c, .27, .3, .52, .05), 0, .5, .3); at(v, boxM(.4, .07, .5, c, .02), 0, .3, -.15); const f = boxM(.46, .8, .09, c, .03); f.rotation.x = .16; at(v, f, 0, .66, -.52); at(v, blob('#4a2f24', .2, .09, .36), 0, .83, .25); const b = boxM(.7, .05, .05, '#d8d8de', 0); at(v, b, 0, 1.16, -.56); const hl = new T.Mesh(ICO1, new T.MeshBasicMaterial({ color: '#fff3c4' })); hl.scale.setScalar(.09); at(v, hl, 0, 1.08, -.66); for (const z of [-.68, .52]) { const w = part(G_.cyl, '#1f1f22', .19, .11, .19, .04); w.rotation.z = Math.PI / 2; at(v, w, 0, .19, z); const hb = part(G_.cyl, '#e6e6ea', .09, .12, .09, 0); hb.rotation.z = Math.PI / 2; at(v, hb, 0, .19, z); } v.rotation.y = i === 5 ? .5 : -.4; g.add(v); }
  else { for (let q = 0; q < 3; q++) { at(g, boxM(.8, .34, .6, '#c99355'), (q === 2 ? .1 : 0), .18 + (q === 2 ? .36 : 0), q === 2 ? 0 : -.35 + q * .7); for (let b = 0; b < 7; b++) at(g, blob('#7a3bb0', .12, .11, .12, .07, ICO0), rnd(-.28, .28), .4 + (q === 2 ? .36 : 0), (q === 2 ? 0 : -.35 + q * .7) + rnd(-.18, .18)); } }
  g.userData = { len: 8 }; return g; });
const lastZ = {}, ZONES = [['borgo', 'house', 150], ['vigna', 'vigna', 108], ['borgo', 'house', 110], ['porto', 'porto', 99]];
let zoneI = 0, zoneLeft = 0, zoneMarks = [], lastTpl = null;
function put(kind, z) {
  let t = pick(TPL[kind]); for (let i = 0; i < 4 && t === lastTpl; i++) t = pick(TPL[kind]); if (kind !== 'lamp') lastTpl = t;
  const g = t.clone(), L = g.userData.len; world.add(g); decor.push(g); g.position.z = z;
  if (kind === 'house' || kind === 'vigna' || kind === 'porto') { g.position.set(g.userData.x, 0, z - L / 2); return L; }
  if (kind === 'umb') { g.position.x = rnd(-6.2, -4.4); g.rotation.y = rnd(-.2, .2); return L + rnd(0, 3); }
  if (kind === 'cabine') { g.position.x = -6.9; return 60 + rnd(0, 50); }
  if (kind === 'palm') { g.position.x = -3.35; g.rotation.y = rnd(-.4, .4); return 13 + rnd(0, 8); }
  if (kind === 'lamp') g.position.x = 2.95;
  if (kind === 'boat') { g.position.x = -13 - Math.random() * 34; g.rotation.y = rnd(-.8, .8) + (Math.random() < .5 ? Math.PI : 0); g.userData.ph = Math.random() * 6; return 12 + rnd(0, 18); }
  if (kind === 'bunt') return 36 + rnd(0, 24);
  if (kind === 'prop') { g.position.x = rnd(4.3, 5.4); return 6 + rnd(0, 7); }
  return L;
}
function fillDecor(toZ) {
  for (const k of ['right', 'umb', 'cabine', 'palm', 'lamp', 'boat', 'bunt', 'prop']) {
    if (lastZ[k] === undefined) lastZ[k] = k === 'right' ? 24 : 10 - (k === 'cabine' ? 45 : k === 'bunt' ? 22 : 0);
    while (lastZ[k] > toZ) {
      if (k !== 'right') { lastZ[k] -= put(k, lastZ[k]); continue; }
      if (zoneLeft <= 0) { const zn = ZONES[zoneI++ % ZONES.length]; zoneLeft = zn[2]; zoneMarks.push({ z: lastZ[k], n: zn[0] }); }
      const L = put(ZONES[(zoneI - 1) % ZONES.length][1], lastZ[k]); lastZ[k] -= L; zoneLeft -= L;
    }
  }
}
function clearDecor() { for (const g of decor) world.remove(g); decor.length = 0; for (const k in lastZ) delete lastZ[k]; zoneI = 0; zoneLeft = 0; zoneMarks = []; }
function recycleDecor(pz) {
  for (let i = decor.length - 1; i >= 0; i--) { const g = decor[i]; if (g.position.z - (g.userData.len || 0) / 2 > pz + 9) { world.remove(g); decor.splice(i, 1); } }
  fillDecor(pz - 140);
}

// ---------------- Valeria in 3D ----------------
const SK = H2.SKIN.c;
const topMat = new T.MeshToonMaterial({ color: '#2e2e38', gradientMap: grad }), hairMat = new T.MeshToonMaterial({ color: '#ecc77f', gradientMap: grad });
const faceCanvas = document.createElement('canvas'); faceCanvas.width = 1024; faceCanvas.height = 512;
const faceTex = new T.CanvasTexture(faceCanvas); faceTex.anisotropy = 4;
let faceMood = '';
function paintFace(mood) {
  if (mood === faceMood) return; faceMood = mood;
  const x = faceCanvas.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = SK; x.fillRect(0, 0, 1024, 512);
  x.translate(256, 256); x.scale(600, 600);
  H2.drawFace(x, 0, mood, mood === 'oh' ? 'ko' : 'run', 0, 1.6 / 300);
  faceTex.needsUpdate = true;
}
paintFace('run');
function part(geo, col, sx, sy, sz, ol = .06) { const m = mesh(geo, col, ol); m.scale.set(sx, sy, sz); return m; }
function pivot(parent, x, y, z) { const p = new T.Group(); p.position.set(x, y, z); parent.add(p); return p; }
const hero = new T.Group(); scene.add(hero);
const body = pivot(hero, 0, 0, 0);
const HIP = .78, JEANS = '#3b5180', JEANS_D = '#2f4268', GOLD = '#e9c46a';
hairMat.side = T.DoubleSide; topMat.userData.rim = hairMat.userData.rim = 1;
hairMat.map = canvasTex(256, 64, (x, w, h) => {
  { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffffff'); g.addColorStop(.55, '#fbf1df'); g.addColorStop(1, '#d9b98c'); x.fillStyle = g; } x.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) { const X = Math.random() * w; x.fillStyle = Math.random() < .5 ? 'rgba(150,110,60,.22)' : 'rgba(255,255,255,.9)'; x.fillRect(X, 0, 1 + Math.random() * 2.5, h); }
}, true); hairMat.map.repeat.set(5, 1);
const lathe = (pts, seg = 24, ps = 0, pl = Math.PI * 2) => new T.LatheGeometry(pts.map(q => new T.Vector2(q[0], q[1])), seg, ps, pl);
const taper = (r1, r2, h, seg = 14) => { const g = new T.CylinderGeometry(r1, r2, h, seg, 1); g.translate(0, -h / 2, 0); return g; }; // hangs down from its pivot
const add = (parent, m, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); parent.add(m); return m; };
const domeGeo = new T.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
// legs: tapered jeans, knee joints, white sneakers with coral band
const legs = [-1, 1].map(s => {
  const hip = pivot(body, s * .11, HIP, 0);
  add(hip, mesh(taper(.125, .095, .39), JEANS, .05));
  const knee = pivot(hip, 0, -.38, 0);
  const kj = add(knee, mesh(G_.sph, JEANS, 0)); kj.scale.setScalar(.095);
  add(knee, mesh(taper(.095, .076, .32), JEANS, .05));
  add(knee, mesh(taper(.085, .085, .05), JEANS_D, 0), 0, -.28);
  const shoe = add(knee, mesh(domeGeo, '#ffffff', .07), 0, -.385, -.06); shoe.scale.set(.108, .115, .2);
  const lace = add(knee, mesh(G_.box, '#e9e9ee', 0), 0, -.3, -.14); lace.scale.set(.06, .02, .07); lace.rotation.x = -.6;
  const band = add(knee, mesh(G_.cyl, '#e4572e', 0), 0, -.38, -.06); band.scale.set(.112, .024, .205);
  const sole = add(knee, mesh(G_.cyl, '#b9c0cc', .1), 0, -.4, -.06); sole.scale.set(.114, .032, .21);
  return { hip, knee };
});
const torso = pivot(body, 0, HIP, 0);
// hips (jeans) + belt + fitted top
const pelvis = add(torso, mesh(lathe([[0, -.07], [.18, -.06], [.228, .03], [.215, .13], [.19, .19], [0, .19]]), JEANS, .04)); pelvis.scale.z = .8;
const belt = add(torso, mesh(G_.cyl, '#5a3b28', 0), 0, .17); belt.scale.set(.193, .03, .156);
const buckle = add(torso, mesh(G_.box, GOLD, 0), 0, .17, -.15); buckle.scale.set(.055, .04, .012); buckle.position.z = -.158;
const chest = add(torso, mesh(lathe([[0, .14], [.195, .15], [.205, .24], [.225, .36], [.235, .47], [.218, .55], [.16, .6], [.08, .625], [0, .625]]), topMat, .04)); chest.scale.z = .74;
add(torso, mesh(taper(.058, .064, .16), SK, 0), 0, .74);
const chain = add(torso, new T.Mesh(new T.TorusGeometry(.072, .007, 6, 28), toon(GOLD)), 0, .63, -.012); chain.rotation.x = Math.PI / 2 + .45;
add(torso, mesh(G_.sphLo, GOLD, 0), 0, .585, -.085).scale.setScalar(.018);
// arms: puff sleeve, tapered skin, elbow, hand with thumb, gold bracelet on one wrist
const arms = [-1, 1].map(s => {
  const sh = pivot(torso, s * .27, .53, 0);
  add(sh, mesh(G_.sph, topMat, .06)).scale.setScalar(.095);
  add(sh, mesh(taper(.096, .08, .13), topMat, .05), 0, .01);
  add(sh, mesh(taper(.064, .055, .25), SK, .05), 0, -.02);
  const el = pivot(sh, 0, -.25, 0);
  add(el, mesh(G_.sph, SK, 0)).scale.setScalar(.056);
  add(el, mesh(taper(.055, .045, .2), SK, .05));
  const palm = add(el, mesh(G_.sph, SK, .06), 0, -.235, 0); palm.scale.set(.056, .066, .04);
  const thumb = add(el, mesh(G_.sph, SK, 0), -s * .045, -.215, -.025); thumb.scale.set(.02, .036, .02);
  if (s > 0) { const br = add(el, new T.Mesh(new T.TorusGeometry(.05, .009, 6, 20), toon(GOLD)), 0, -.17); br.rotation.x = Math.PI / 2; }
  return { sh, el };
});
// head: slightly egg-shaped, drawn face
const headP = pivot(torso, 0, .95, 0);
const headM = new T.Mesh(new T.SphereGeometry(.29, 40, 28), new T.MeshToonMaterial({ map: faceTex, gradientMap: grad }));
headM.rotation.y = Math.PI; headM.scale.y = 1.06; // face texture centre turned to look forward (-z)
{ const o = new T.Mesh(headM.geometry, OUTM); o.scale.setScalar(1.05); headM.add(o); }
headP.add(headM);
// hair: full crown, bob that curls in at the jaw (open at the face), side-swept fringe
const HAIR = '#ecc77f';
const crown = add(headP, mesh(lathe([[.327, .1], [.322, .15], [.29, .232], [.215, .302], [.12, .336], [0, .345]], 32), hairMat, .035));
const GAP = 1.75;
const bobHair = add(headP, mesh(lathe([[.243, -.262], [.272, -.282], [.305, -.262], [.328, -.21], [.338, -.14], [.341, -.05], [.336, .05], [.327, .13]], 72, Math.PI + GAP / 2, Math.PI * 2 - GAP), hairMat, .035));
{ // the bob falls in soft locks: waves around the head, deeper towards the tips
  const geo = bobHair.geometry, p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), k = Math.max(0, Math.min(1, (.1 - y) / .36)), w = Math.sin(a * 9) * .5 + Math.sin(a * 17 + 1) * .3, f = 1 + w * .055 * k; p.setXYZ(i, x * f, y + w * .028 * k * k, z * f); }
  geo.computeVertexNormals();
}
const fringe = add(headP, mesh(new T.SphereGeometry(.322, 24, 8, Math.PI * 1.5 - 1.0, 2.0, .72, .45), hairMat, .03)); fringe.rotation.z = -.12;
const swoop = add(headP, mesh(G_.sph, hairMat, .05), -.12, .2, -.23); swoop.scale.set(.15, .065, .09); swoop.rotation.z = .45;
const shine = new T.Mesh(new T.SphereGeometry(.35, 20, 6, 0, Math.PI * 2, .3, .32), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .2, depthWrite: false })); shine.rotation.x = -.45; headP.add(shine);
for (const s of [-1, 1]) add(headP, mesh(G_.sphLo, GOLD, 0), s * .262, -.17, -.12).scale.setScalar(.028);
headP.scale.setScalar(.97);
for (const s of [-1, 1]) { // back pockets, sleeve hems
  const pk = add(torso, boxM(.12, .12, .02, JEANS_D, 0), s * .095, .05, .172); pk.rotation.x = -.12; const st = add(torso, boxM(.12, .012, .022, '#d9a55b', 0), s * .095, .1, .172); st.rotation.x = -.12;
}
hero.scale.setScalar(1.05); hero.updateMatrixWorld(true);
for (const l of legs) { bake(l.knee, { direct: true, rim: true }); bake(l.hip, { direct: true, rim: true }); }
for (const a of arms) { bake(a.el, { direct: true, rim: true }); bake(a.sh, { direct: true, rim: true }); }
bake(torso, { direct: true, rim: true });
shade(hero); headM.receiveShadow = false; // no hard fringe shadow on the face
const shadow = new T.Mesh(new T.CircleGeometry(.45, 20), new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .16 }));
shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
const shieldM = new T.Mesh(new T.SphereGeometry(1, 20, 14), new T.MeshBasicMaterial({ color: '#f2b544', transparent: true, opacity: .22, depthWrite: false }));
shieldM.scale.set(.75, 1.1, .75); shieldM.position.y = .95; hero.add(shieldM);
const kiteG = new T.Group(); hero.add(kiteG);
const kiteTop = new T.Group(); kiteG.add(kiteTop); kiteTop.position.set(0, 3.55, -.7);
const kiteTail = [], kiteLines = [];
{
  // four coloured triangular panels around a cross of sticks
  const H = .95, Wd = .7, LOW = -.75, PANELS = ['#e4572e', '#f2b544', '#2a7bbf', '#ffffff'];
  const tips = [[0, H], [Wd, 0], [0, LOW], [-Wd, 0]];
  for (let k = 0; k < 4; k++) {
    const a = tips[k], b = tips[(k + 1) % 4], g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, a[0], a[1], 0, b[0], b[1], 0], 3)); g.computeVertexNormals();
    kiteTop.add(new T.Mesh(g, toon(PANELS[k], { side: T.DoubleSide })));
  }
  const rimPts = [...tips, tips[0]].map(p => new T.Vector3(p[0], p[1], .01));
  kiteTop.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(rimPts, false, 'catmullrom', 0), 40, .025, 5), toon('#2a1c14')));
  const v = boxM(.035, H - LOW, .035, '#6b4a2c', 0); v.position.set(0, (H + LOW) / 2, -.02); kiteTop.add(v);
  const hz = boxM(Wd * 2, .035, .035, '#6b4a2c', 0); hz.position.set(0, 0, -.02); kiteTop.add(hz);
  kiteTop.rotation.x = -.35;
  for (let i = 0; i < 9; i++) { const bow = new T.Mesh(G_.box, toon(i % 2 ? '#e4572e' : '#f2b544')); bow.scale.set(.2, .08, .03); kiteG.add(bow); kiteTail.push(bow); }
  for (let i = 0; i < 2; i++) { const l = new T.Mesh(G_.cyl, new T.MeshBasicMaterial({ color: '#ffffff' })); kiteG.add(l); kiteLines.push(l); }
}
const _a = new T.Vector3(), _b = new T.Vector3();
function lineBetween(m, a, b, r = .012) { m.position.copy(a).add(b).multiplyScalar(.5); const d = _b.copy(b).sub(a), len = d.length(); m.scale.set(r, len, r); m.quaternion.setFromUnitVectors(_a.set(0, 1, 0), d.normalize()); }
function animKite(t) {
  kiteTop.position.set(Math.sin(t * 1.3) * .25, 3.15 + Math.sin(t * 2.1) * .1, -.9);
  kiteTop.rotation.z = Math.sin(t * 1.3) * .18;
  const base = new T.Vector3(kiteTop.position.x, kiteTop.position.y - .8, kiteTop.position.z + .2);
  kiteTail.forEach((b, i) => { const k = i + 1; b.position.set(base.x + Math.sin(t * 7 - k * .8) * .05 * k, base.y - k * .2, base.z + k * .1 + Math.cos(t * 5 - k) * .03 * k); b.rotation.z = Math.sin(t * 7 - k) * .6; });
  for (const [i, sx] of [[0, -1], [1, 1]]) lineBetween(kiteLines[i], new T.Vector3(sx * .32, 2.05, -.05), new T.Vector3(kiteTop.position.x, kiteTop.position.y - .1, kiteTop.position.z + .05));
}

const scootG = new T.Group(); hero.add(scootG);
{ // black two-seat city car: rounded side profile, glass cabin, graphite safety frame
  const W = 1.22, BODY = '#1d1e23', FRAME = '#a3aab4';
  const sideShape = (pts) => { const sh = new T.Shape(); sh.moveTo(...pts[0]); for (const q of pts.slice(1)) q.length === 2 ? sh.lineTo(...q) : sh.quadraticCurveTo(...q); return sh; };
  const extrude = (shape, depth, bevel) => { const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 14 }); g.translate(0, 0, -depth / 2); return g; };
  // f = forward (front +), y = up
  const lower = sideShape([[.95, .32], [.97, .55], [.97, .88, .6, .95], [-.84, .97], [-.93, .97, -.93, .86], [-.93, .3], [-.93, .2, -.83, .2], [.85, .2], [.95, .2, .95, .32]]);
  const body = new T.Mesh(extrude(lower, W - .16, .08), toon(BODY)); body.rotation.y = Math.PI / 2; scootG.add(body);
  { const o = new T.Mesh(body.geometry, OUTM); o.scale.set(1.03, 1.03, 1.03); body.add(o); }
  const cabinPts = [[.6, .95], [.38, 1.6, .08, 1.74], [-.76, 1.77], [-.9, 1.77, -.9, 1.6], [-.88, .97], [.6, .95]];
  const glass = new T.Mesh(extrude(sideShape(cabinPts), W - .2, .03), new T.MeshBasicMaterial({ color: '#2f4256', transparent: true, opacity: .32, depthWrite: false }));
  glass.rotation.y = Math.PI / 2; scootG.add(glass);
  // graphite frame drawn as round tubes along the cabin outline and a pillar behind the door
  const outline = sideShape(cabinPts).getPoints(10);
  const frameMat = toon(FRAME);
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - .06);
    const curve = new T.CatmullRomCurve3(outline.map(v => new T.Vector3(x, v.y, -v.x)), true);
    const tube = new T.Mesh(new T.TubeGeometry(curve, 60, .05, 6, true), frameMat); scootG.add(tube);
    const pil = new T.Mesh(new T.TubeGeometry(new T.LineCurve3(new T.Vector3(x, .96, .28), new T.Vector3(x, 1.76, .36)), 2, .05, 6), frameMat); scootG.add(pil);
  }
  for (const f of [.08, -.82]) { const bar = new T.Mesh(G_.cyl, frameMat); bar.scale.set(.05, W - .12, .05); bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.76, -f); scootG.add(bar); }
  const bump = boxM(W - .1, .16, .08, '#2a2b30', .02); bump.position.set(0, .36, 1.03); scootG.add(bump);
  const bumpF = boxM(W - .1, .16, .08, '#2a2b30', .02); bumpF.position.set(0, .36, -1.05); scootG.add(bumpF);
  for (const sx of [-1, 1]) {
const tlb = boxM(.2, .36, .04, '#2a2b30', .01); at(scootG, tlb, sx * .43, .68, 1.03); // lamp housing with two red lights and a white one
    for (const [y, h, c] of [[.78, .11, '#ff3b30'], [.655, .09, '#ff6a4d'], [.56, .06, '#ffffff']]) { const l = new T.Mesh(G_.box, new T.MeshBasicMaterial({ color: c })); l.scale.set(.15, h, .02); at(scootG, l, sx * .43, y, 1.055); }
    const pn = part(G_.sph, FRAME, .05, .4, .3, 0); at(scootG, pn, sx * (W / 2 - .01), .72, .72); // silver safety cell on the sides
    at(scootG, boxM(.02, .03, .16, FRAME, 0), sx * (W / 2 + .012), .84, .2); at(scootG, boxM(.012, .5, .015, '#0c0c0e', 0), sx * (W / 2 + .006), .62, .3);
    const ex = part(G_.cyl, '#d6dae0', .045, .08, .045, 0); ex.rotation.x = Math.PI / 2; at(scootG, ex, sx * .3, .27, 1.06);
    const hl = new T.Mesh(G_.sphLo, new T.MeshBasicMaterial({ color: '#fff6d8' })); hl.scale.set(.13, .09, .05); hl.position.set(sx * .38, .7, -1.06); scootG.add(hl);
    const mir = part(G_.sph, BODY, .08, .06, .05, .04); mir.position.set(sx * (W / 2 + .07), 1.02, -.42); scootG.add(mir);
    for (const f of [.6, -.6]) {
      const tyre = part(G_.cyl, '#121214', .29, .2, .29, .04); tyre.rotation.z = Math.PI / 2; tyre.position.set(sx * (W / 2 - .04), .29, -f); scootG.add(tyre);
      const rim = part(G_.cyl, '#c9ccd2', .16, .21, .16, 0); rim.rotation.z = Math.PI / 2; rim.position.copy(tyre.position); scootG.add(rim);
    }
  }
  at(scootG, boxM(.62, .03, .03, FRAME, 0), 0, .9, 1.04); at(scootG, boxM(.6, .34, .015, '#26272d', 0), 0, .7, 1.03); at(scootG, boxM(.14, .035, .03, '#d6dae0', 0), 0, .82, 1.05);
  at(scootG, boxM(.9, .1, .05, '#3a3c43', 0), 0, .28, 1.05); for (const sx of [-1, 1]) at(scootG, blob('#3a3b42', .2, .24, .08, .05), sx * .27, 1.02, .5);
  const plate = new T.Mesh(G_.box, toon('#ffffff')); plate.scale.set(.38, .1, .02); plate.position.set(0, .48, 1.04); scootG.add(plate);
  bake(scootG, { rim: true }); scootG.position.z = .1;
  scootG.visible = false;
}
function poseHero(o, dt) {
  const p = o.phase, L = legs, A = arms;
  const set = (g, x, z = 0) => { g.rotation.x = x; g.rotation.z = z; };
  body.rotation.set(0, 0, 0); body.position.y = 0; torso.rotation.z = 0; torso.rotation.y = 0; headP.rotation.z = 0; headP.rotation.y = 0; bobHair.scale.y = 1; bobHair.position.y = 0; A[1].sh.rotation.y = 0; A[1].el.rotation.y = 0;
  if (o.pose === 'run') {
    const s = Math.sin(p);
    const c = Math.cos(p);
    const kn = Math.cos(p + .3), a0 = Math.cos(p + .6), a1 = -a0; // knee folds early in the forward swing; each arm answers the opposite leg
    set(L[0].hip, s * .92 + .14); set(L[0].knee, -(Math.max(0, kn) * 1.6 + .2));
    set(L[1].hip, -s * .92 + .14); set(L[1].knee, -(Math.max(0, -kn) * 1.6 + .2));
    set(A[0].sh, a0 * .85 + .12, -.42 + Math.max(0, a0) * .14); set(A[0].el, 1.4 + Math.max(0, a0) * .4 - Math.max(0, -a0) * .3);
    set(A[1].sh, a1 * .85 + .12, .42 - Math.max(0, a1) * .14); set(A[1].el, 1.4 + Math.max(0, a1) * .4 - Math.max(0, -a1) * .3);
    body.position.y = Math.abs(Math.cos(p)) * .09; torso.rotation.x = -.2; torso.rotation.y = -c * .14; torso.rotation.z = s * .035; headP.rotation.x = .14; headP.rotation.y = c * .07;
    bobHair.scale.y = 1 + Math.sin(p * 2) * .035; bobHair.position.y = Math.cos(p * 2) * .008;
  } else if (o.pose === 'jump') {
    set(L[0].hip, 1.1); set(L[0].knee, -1.7); set(L[1].hip, .35); set(L[1].knee, -1.1);
    set(A[0].sh, -2.6, -.5); set(A[0].el, .35); set(A[1].sh, -2.6, .5); set(A[1].el, .35);
    torso.rotation.x = .05;
  } else if (o.pose === 'roll') { // feet-first slide: lean back, low to the ground
    const e = Math.min(1, o.rollT * 7, (1 - o.rollT) * 5);
    set(L[0].hip, .25 * e); set(L[0].knee, .1 * e); set(L[1].hip, -.5 * e); set(L[1].knee, 1.4 * e);
    set(A[0].sh, -.6 * e, -1.1 * e); set(A[0].el, -.3 * e); set(A[1].sh, -2.4 * e, .5 * e); set(A[1].el, -.4 * e);
    body.rotation.x = 1.15 * e; body.position.y = -.28 * e + .06; torso.rotation.x = -.15 * e; headP.rotation.x = -.35 * e;
  } else if (o.pose === 'fly') { // hanging from the kite, legs swaying in the wind
    const sw = Math.sin(p * .35), k = Math.sin(p * .7);
    set(L[0].hip, .35 + k * .25); set(L[0].knee, -.5 - k * .2); set(L[1].hip, -.1 - k * .25); set(L[1].knee, -.8 + k * .2);
    set(A[0].sh, -2.85, -.12); set(A[0].el, -.15); set(A[1].sh, -2.85, .12); set(A[1].el, -.15);
    body.rotation.z = sw * .12; body.rotation.x = .1; torso.rotation.x = .05; headP.rotation.x = -.15;
  } else if (o.pose === 'ride') { // seated, hands on the wheel
    set(L[0].hip, 1.5); set(L[0].knee, -1.5); set(L[1].hip, 1.5); set(L[1].knee, -1.5);
    set(A[0].sh, 1.05, -.15); set(A[0].el, .5); set(A[1].sh, 1.05, .15); set(A[1].el, .5);
    body.position.y = -.44 + Math.sin(p * .7) * .012; torso.rotation.x = .05; headP.rotation.x = .05;
  } else if (o.pose === 'wave') {
    const w = Math.sin(p * 2.2);
    set(L[0].hip, .05); set(L[0].knee, .05); set(L[1].hip, -.12); set(L[1].knee, -.2);
    set(A[0].sh, .1, -.3); set(A[0].el, .35);
    A[1].sh.rotation.set(0, -.5, 2.2 + w * .1); A[1].el.rotation.set(0, 0, .35 + w * .45);
    body.position.y = Math.abs(Math.sin(p)) * .02; torso.rotation.x = 0; torso.rotation.z = Math.sin(p * .5) * .04; headP.rotation.x = -.06; headP.rotation.z = Math.sin(p * .7) * .08;
  } else if (o.pose === 'ko') {
    set(L[0].hip, .2); set(L[0].knee, -.1); set(L[1].hip, -.1); set(L[1].knee, -.3);
    set(A[0].sh, .4, -1.2); set(A[1].sh, .4, 1.2); set(A[0].el, 0); set(A[1].el, 0);
    body.rotation.x = Math.min(1.4, o.koT * 5); body.position.y = .15;
  }
}

// ---------------- the seagull that chases you ----------------
const gull = new T.Group(); scene.add(gull);
{
  const b = part(G_.sph, '#ffffff', .3, .28, .6); gull.add(b);
  const back = part(G_.sph, '#b9c3cf', .26, .12, .5, 0); back.position.set(0, .14, .05); gull.add(back);
  const tail = part(G_.cone, '#ffffff', .18, .35, .08); tail.rotation.x = Math.PI / 2; tail.position.set(0, .05, .62); gull.add(tail);
  const h = part(G_.sph, '#ffffff', .21, .2, .22); h.position.set(0, .24, -.5); gull.add(h);
  const bk = part(G_.cone, '#ffc23d', .06, .26, .06); bk.rotation.x = -Math.PI / 2; bk.position.set(0, .2, -.8); gull.add(bk);
  const dot = part(G_.sphLo, '#e4572e', .025, .025, .025, 0); dot.position.set(0, .17, -.82); gull.add(dot);
  for (const s of [-1, 1]) { const e = new T.Mesh(G_.sphLo, toon('#1a1a1a')); e.scale.setScalar(.035); e.position.set(s * .13, .3, -.62); gull.add(e); const leg = part(G_.cyl, '#f08a3c', .02, .2, .02, 0); leg.position.set(s * .1, -.3, .1); gull.add(leg); }
  const wingGeo = (() => { const sh = new T.Shape(); sh.moveTo(0, -.22); sh.quadraticCurveTo(.5, -.3, .75, -.12); sh.lineTo(.8, .2); sh.quadraticCurveTo(.4, .28, 0, .24); sh.lineTo(0, -.22); const g = new T.ExtrudeGeometry(sh, { depth: .04, bevelEnabled: false }); g.rotateX(Math.PI / 2); return g; })();
  const tipGeo = (() => { const sh = new T.Shape(); sh.moveTo(0, -.12); sh.quadraticCurveTo(.4, -.08, .6, .12); sh.quadraticCurveTo(.3, .24, 0, .2); sh.lineTo(0, -.12); const g = new T.ExtrudeGeometry(sh, { depth: .035, bevelEnabled: false }); g.rotateX(Math.PI / 2); return g; })();
  gull.wings = [-1, 1].map(s => {
    const w = pivot(gull, s * .22, .12, 0);
    const m = mesh(wingGeo, '#cdd5de', .05); m.scale.x = s; w.add(m);
    const tp = pivot(w, s * .78, 0, 0);
    const t = mesh(tipGeo, '#2b2b30', .05); t.scale.x = s; tp.add(t); w.tip = tp;
    return w;
  });
gull.scale.setScalar(.5); shade(gull);
}

// ---------------- obstacles, grapes, power-ups ----------------
let objs = [];
const MOVE = { busW: 1.25, busH: 2.5, busL: 9, apeH: 1.45, apeL: 2.4 };
function addObj(o) { o.mesh.position.set(o.lane * LANE, 0, o.z); world.add(o.mesh); objs.push(o); return o; }
const decal = (w, h, map) => new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map }));
const wheel = (g, x, y, z, r, w) => { const t = part(G_.cyl, '#1f1f22', r, w, r, .04); t.rotation.z = Math.PI / 2; at(g, t, x, y, z); const hb = part(G_.cyl, '#dfe3e8', r * .5, w + .03, r * .5, 0); hb.rotation.z = Math.PI / 2; at(g, hb, x, y, z); };
const O = {}; // models, baked once
O.barrier = [['#2a7bbf', '#ffffff'], ['#e4572e', '#fff4e4'], ['#f2b544', '#ffffff']].map(([a, b]) => { // sunbed lying across the lane
  const g = new T.Group();
  for (const s of [-1, 1]) for (const dz of [-.3, .3]) at(g, boxM(.08, .36, .08, '#a87444'), s * .5, .18, dz);
  at(g, boxM(1.2, .1, .92, '#c08a54'), 0, .37, 0);
  for (let i = 0; i < 7; i++) at(g, boxM(1.1 / 7, .12, .84, i % 2 ? b : a, 0), -.47 + i * 1.1 / 7, .48, 0);
  at(g, boxM(1.12, .11, .86, a, .035).children[0], 0, .48, 0).scale.set(1.16, .16, .9);
  const bk = new T.Group(); for (let i = 0; i < 7; i++) at(bk, boxM(1.1 / 7, .42, .1, i % 2 ? b : a, 0), -.47 + i * 1.1 / 7, 0, 0); at(bk, boxM(1.14, .46, .05, '#c08a54'), 0, 0, -.07); bk.rotation.x = -.32; at(g, bk, 0, .74, -.42);
  const pl = part(G_.cyl, '#ffffff', .11, .9, .11, .06); pl.rotation.z = Math.PI / 2; at(g, pl, 0, .62, -.24);
  return bake(g);
});
O.banner = [0].map(() => {
  const g = new T.Group();
  for (const s of [-1, 1]) { at(g, boxM(.1, 2.75, .1, '#f7f0e2'), s * .71, 1.37, 0); for (let i = 0; i < 6; i++) at(g, boxM(.11, .2, .11, '#e4572e', 0), s * .71, .25 + i * .46, 0); at(g, blob('#f2b544', .11, .11, .11), s * .71, 2.82, 0); at(g, part(G_.cyl, '#8a8f98', .24, .08, .24, .05), s * .71, .04, 0); }
  at(g, boxM(1.46, .84, .05, '#fff7ea'), 0, 1.88, 0); at(g, decal(1.44, .8, bannerTex), 0, 1.88, .03); { const b = decal(1.44, .8, bannerTex); b.rotation.y = Math.PI; at(g, b, 0, 1.88, -.03); }
  for (let i = 0; i < 7; i++) { const f = new T.Mesh(flagGeo, toon(i % 2 ? '#7a3bb0' : '#f2c14e')); f.scale.set(.5, .5, .1); f.rotation.x = Math.PI; at(g, f, -.6 + i * .2, 1.38, 0); }
  return bake(g);
});
const busSides = BUSC.map((c, k) => new T.MeshLambertMaterial({ map: busTex[k] }));
O.bus = BUSC.map(([col, cream, dark], k) => {
  const g = new T.Group(), { busW: w, busH: h, busL: L } = MOVE, H = h - .32;
  at(g, boxM(w, H, L, col, .03), 0, .32 + H / 2, -L / 2);
  for (const s of [-1, 1]) { const p = new T.Mesh(new T.PlaneGeometry(L - .1, H), busSides[k]); p.rotation.y = s * Math.PI / 2; at(g, p, s * (w / 2 + .012), .32 + H / 2, -L / 2); }
  at(g, decal(w - .02, H, busFront[k]), 0, .32 + H / 2, .012);
  const rf = new T.Mesh(new T.CylinderGeometry(w / 2 + .02, w / 2 + .02, L + .02, 18, 1, false, -Math.PI / 2, Math.PI), toon(cream)); rf.rotation.x = -Math.PI / 2; rf.rotation.y = 0; rf.scale.z = .34; const rg = new T.Group(); rg.add(rf); at(g, rg, 0, h - .02, -L / 2);
  { const o = new T.Mesh(rf.geometry, OUTM); o.scale.set(1.05, 1.006, 1.08); rf.add(o); }
  for (const z of [-2.2, -4.6, -7]) at(g, boxM(.62, .08, 1.1, '#d9e0e4', .02), 0, h + .19, z);
  for (const s of [-1, 1]) { at(g, boxM(.05, .05, L - .8, '#b8a27a', 0), s * .5, h + .26, -L / 2); for (let i = 0; i < 6; i++) at(g, boxM(.04, .14, .04, '#b8a27a', 0), s * .5, h + .18, -.8 - i * 1.5); }
  for (const z of [-1.4, -L + 1.5]) for (const s of [-1, 1]) { const a = part(G_.cyl, dark, .42, .04, .42, 0); a.rotation.z = Math.PI / 2; at(g, a, s * (w / 2 + .01), .4, z); wheel(g, s * (w / 2 - .04), .34, z, .34, .2); }
  at(g, boxM(w + .1, .2, .2, '#e6e9ee'), 0, .4, .04); at(g, boxM(w + .1, .2, .2, '#e6e9ee'), 0, .4, -L - .02);
  for (const s of [-1, 1]) { const hl = new T.Mesh(ICO1, new T.MeshBasicMaterial({ color: '#fff6c9' })); hl.scale.set(.12, .12, .05); at(g, hl, s * .43, .84, .03); at(g, boxM(.05, .34, .14, dark, .015), s * (w / 2 + .13), 1.75, -.2); at(g, boxM(.12, .04, .04, dark, 0), s * (w / 2 + .06), 1.9, -.2); }
  return bake(g);
});
O.ramp = [0].map(() => { const g = new T.Group(), { busW: w, busH: h } = MOVE, RL = 3.4, a = Math.atan2(h, RL), len = Math.hypot(RL, h);
  const r = new T.Group(); at(r, boxM(w * .98, .12, len, '#c8935a'), 0, 0, 0); for (let i = 0; i < 9; i++) at(r, boxM(w, .05, .09, '#8a6038', 0), 0, .08, -len / 2 + (i + .5) * len / 9); for (const s of [-1, 1]) at(r, boxM(.09, .2, len, '#fff4e4', .015), s * w * .48, .05, 0);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const c = boxM(.44, .05, .13, '#e4572e', 0); c.rotation.y = s * .7; at(r, c, s * .15, .09, -1.1 + i * 1.1); }
  r.rotation.x = a; at(g, r, 0, h / 2, RL / 2 - .05); for (const s of [-1, 1]) at(g, boxM(.1, h * .6, .1, '#8a6038'), s * .45, h * .3, .7); return bake(g); });
const apeCabGeo = (() => {
  const sh = new T.Shape(); sh.moveTo(-.95, .25); sh.lineTo(.02, .25); sh.quadraticCurveTo(.14, .3, .12, .62); sh.lineTo(-.02, 1.22);
  sh.quadraticCurveTo(-.08, 1.36, -.25, 1.36); sh.lineTo(-.85, 1.36); sh.quadraticCurveTo(-.95, 1.36, -.95, 1.24); sh.lineTo(-.95, .25);
  const g = new T.ExtrudeGeometry(sh, { depth: .96, bevelEnabled: true, bevelThickness: .05, bevelSize: .05, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, -.48); g.rotateY(-Math.PI / 2); return g;
})();
const apeGlassGeo = (() => { const sh = new T.Shape(); sh.moveTo(-.36, 0); sh.lineTo(.36, 0); sh.lineTo(.32, .5); sh.lineTo(-.32, .5); sh.lineTo(-.36, 0); return new T.ShapeGeometry(sh); })();
O.ape = ['#6cc3d8', '#f2c14e', '#ec7a5c', '#8fcf8a'].map(col => {
  const g = new T.Group(), dk = '#' + new T.Color(col).multiplyScalar(.78).getHexString();
  at(g, mesh(apeCabGeo, col, .04), 0, 0, -.05);
  const glass = new T.Mesh(apeGlassGeo, toon('#4a7690')); glass.rotation.x = -.23; at(g, glass, 0, .66, .165);
  const glint = boxM(.09, .42, .01, '#cfe8f4', 0); glint.rotation.set(-.23, 0, -.35); at(g, glint, -.16, .9, .12);
  const g2 = boxM(.04, .42, .01, '#cfe8f4', 0); g2.rotation.set(-.23, 0, -.35); at(g, g2, -.04, .9, .12);
  for (const s of [-1, 1]) { at(g, boxM(.02, .42, .5, '#4a7690', 0), s * .535, 1.0, -.45); at(g, boxM(.02, .04, .62, dk, 0), s * .54, .7, -.45); at(g, boxM(.03, .04, .12, '#dfe3e8', 0), s * .55, .62, -.7); at(g, boxM(.05, .14, .09, '#26303a', 0), s * .64, 1.08, -.1); }
  at(g, boxM(.9, .07, .02, '#fff7ea', 0), 0, .56, .185);
  for (const s of [-1, 1]) { const r = part(G_.cyl, '#dfe3e8', .11, .05, .11, .05); r.rotation.x = Math.PI / 2; at(g, r, s * .33, .44, .19); const l = new T.Mesh(ICO1, new T.MeshBasicMaterial({ color: '#fff6c9' })); l.scale.set(.085, .085, .04); at(g, l, s * .33, .44, .22); }
  const mud = mesh(new T.TorusGeometry(.25, .06, 6, 12, Math.PI), dk, 0); mud.rotation.y = Math.PI / 2; at(g, mud, 0, .24, .06); wheel(g, 0, .2, .06, .2, .13);
  at(g, boxM(1.14, .1, 1.5, '#7a5636'), 0, .42, -1.75);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) at(g, boxM(.05, .1, 1.48, k % 2 ? '#c9965a' : '#d6a56a', 0), s * .55, .55 + k * .13, -1.75);
  for (let k = 0; k < 3; k++) at(g, boxM(1.14, .1, .05, k % 2 ? '#c9965a' : '#d6a56a', 0), 0, .55 + k * .13, -2.48);
  for (let i = 0; i < 4; i++) { const cx = -.26 + (i % 2) * .52, cz = -1.4 - (i >> 1) * .66; at(g, boxM(.46, .34, .58, '#e0b06c'), cx, .66, cz); at(g, boxM(.48, .04, .6, '#a9763c', 0), cx, .7, cz);
    for (let b = 0; b < 9; b++) at(g, blob(pick(['#7a3bb0', '#8e4cc6', '#693099']), .105, .1, .105, .08), cx - .13 + (b % 3) * .13, .86 + (b === 4 ? .08 : 0) + rnd(0, .02), cz - .17 + (b / 3 | 0) * .17); at(g, blob('#5b9a45', .11, .03, .08, 0, ICO0), cx + .08, 1.0, cz); }
  for (const s of [-1, 1]) { wheel(g, s * .5, .2, -1.95, .2, .13); const l = new T.Mesh(G_.box, new T.MeshBasicMaterial({ color: '#ff3b30' })); l.scale.set(.12, .09, .02); at(g, l, s * .42, .5, -2.51); }
  return bake(g);
});
const inst = k => pick(O[k]).clone();
const mkBarrier = (lane, z) => addObj({ type: 'barrier', lane, z, len: .9, top: .6, mesh: inst('barrier') });
const mkBanner = (lane, z) => addObj({ type: 'banner', lane, z, len: .3, low: 1.35, mesh: inst('banner') });
function mkBus(lane, z, ramp, vz = 0) {
  const o = addObj({ type: 'bus', lane, z, len: MOVE.busL, top: MOVE.busH, mesh: inst('bus'), vz });
  if (ramp) { o.mesh.add(O.ramp[0].clone()); o.ramp = 3.4; }
  return o;
}
const mkApe = (lane, z, vz = 0) => addObj({ type: 'ape', lane, z, len: MOVE.apeL, top: MOVE.apeH, mesh: inst('ape'), vz });
// grapes: one instanced mesh for all the berries
const MAXG = 160, BER = 9;
const berryGeo = new T.IcosahedronGeometry(.088, 1);
const berryMat = new T.MeshToonMaterial({ color: '#8b46cc', gradientMap: grad, emissive: '#3a1266', emissiveIntensity: .55 }); berryMat.userData.rim = 1;
const berries = new T.InstancedMesh(berryGeo, berryMat, MAXG * BER), berriesOL = new T.InstancedMesh(berryGeo, OUTM, MAXG * BER), leaves = new T.InstancedMesh(ICO1, toon('#6cb84a'), MAXG);
for (const im of [berries, berriesOL, leaves]) { im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.frustumCulled = false; scene.add(im); }
const BOFF = [[-.1, .13, 0], [.1, .13, 0], [0, .15, .08], [0, .13, -.09], [-.055, .02, .05], [.06, .02, .03], [0, .02, -.06], [0, -.09, 0], [0, -.19, 0]];
let grapes = [];
function addGrape(lane, z, y = .8, x) { if (grapes.length < MAXG) grapes.push({ lane, x: x ?? lane * LANE, z, y, spin: Math.random() * 6 }); }
const grapeLine = (lane, z, n = 6, gap = 2, y = .8) => { for (let i = 0; i < n; i++) addGrape(lane, z - i * gap, y); };
const grapeArc = (lane, z, base = 0) => { for (let i = 0; i < 6; i++) addGrape(lane, z + 4 - i * 1.6, base + .8 + Math.sin(i / 5 * Math.PI) * 1.5); };
const _m = new T.Matrix4(), _q = new T.Quaternion(), _s = new T.Vector3(), _p = new T.Vector3(), _e = new T.Euler();
function drawGrapes(t) {
  let n = 0;
  for (let i = 0; i < grapes.length; i++) {
    const g = grapes[i]; if (g.z < S.z - 95) continue;
    _e.set(0, g.spin + t * 2.5, .12); _q.setFromEuler(_e);
    const bobY = Math.sin(t * 3 + g.z) * .06, pulse = 1.12;
    for (let k = 0; k < BER; k++) {
      _p.set(BOFF[k][0], BOFF[k][1], BOFF[k][2]).multiplyScalar(pulse).applyQuaternion(_q); _p.x += g.x; _p.y += g.y + bobY; _p.z += g.z;
      _s.setScalar(k === 8 ? .85 : 1.08); _m.compose(_p, _q, _s); berries.setMatrixAt(n * BER + k, _m);
      _s.multiplyScalar(1.2); _m.compose(_p, _q, _s); berriesOL.setMatrixAt(n * BER + k, _m);
    }
    _p.set(g.x, g.y + bobY + .29, g.z); _s.set(.15, .045, .1); _m.compose(_p, _q, _s); leaves.setMatrixAt(n, _m);
    n++;
  }
  berries.count = berriesOL.count = n * BER; leaves.count = n;
  berries.instanceMatrix.needsUpdate = berriesOL.instanceMatrix.needsUpdate = leaves.instanceMatrix.needsUpdate = true;
}
// power-ups
const x2Tex = canvasTex(64, 64, (x) => { x.fillStyle = '#5b2a00'; x.font = '900 36px sans-serif'; x.textAlign = 'center'; x.fillText('x2', 32, 45); });
const PW = {
  caffe: g => { at(g, part(G_.cyl, '#ffffff', .24, .3, .24), 0, .1, 0); at(g, part(G_.cyl, '#e4572e', .245, .07, .245, 0), 0, .1, 0); at(g, part(G_.cyl, '#6b3d22', .2, .02, .2, 0), 0, .255, 0); at(g, part(G_.cyl, '#fff4e4', .38, .05, .38), 0, -.07, 0); at(g, mesh(new T.TorusGeometry(.1, .035, 8, 14), '#ffffff', 0), .27, .1, 0); for (let i = 0; i < 3; i++) at(g, blob('#fff7ea', .05, .09 - i * .015, .05, 0), -.08 + i * .08, .42 + (i % 2) * .08, 0); },
  focaccia: g => { at(g, boxM(.8, .16, .56, '#efbd66', .035), 0, .05, 0); at(g, boxM(.74, .04, .5, '#f9d48a', 0), 0, .14, 0); for (let i = 0; i < 8; i++) at(g, blob('#d99a44', .055, .02, .055, 0), -.27 + (i % 4) * .18, .165, -.12 + (i / 4 | 0) * .24); for (let i = 0; i < 4; i++) at(g, blob('#4f7d3a', .07, .02, .03, 0), -.2 + i * .14, .17, (i % 2 ? .02 : -.02)); g.children.forEach(c => { c.position.applyAxisAngle(new T.Vector3(1, 0, 0), .5); c.rotation.x += .5; }); },
  aquilone: g => { const c = ['#e4572e', '#f2b544', '#2a7bbf', '#ffffff'], tp = [[0, .6], [.44, .08], [0, -.44], [-.44, .08]]; tp.forEach((a, k) => { const b = tp[(k + 1) % 4], q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute([0, .08, 0, a[0], a[1], 0, b[0], b[1], 0], 3)); q.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(6), 2)); q.computeVertexNormals(); g.add(new T.Mesh(q, toon(c[k], { side: T.DoubleSide }))); }); for (let i = 0; i < 3; i++) at(g, boxM(.16, .07, .03, i % 2 ? '#f2b544' : '#e4572e', .012), Math.sin(i * 2) * .05, -.54 - i * .13, 0); },
  molla: g => { at(g, blob('#30d158', .19, .13, .34), 0, .28, 0); at(g, blob('#ffffff', .2, .05, .35), 0, .2, 0); at(g, blob('#30d158', .15, .15, .15), 0, .4, .14); for (let i = 0; i < 4; i++) { const c = mesh(new T.TorusGeometry(.14, .03, 6, 14), '#e6e9ee', 0); c.rotation.x = Math.PI / 2 + .12; at(g, c, 0, -.12 + i * .08, 0); } },
  x2: g => { const b = part(G_.cyl, '#ffc233', .38, .1, .38); b.rotation.x = Math.PI / 2; at(g, b, 0, .1, 0); const r = mesh(new T.TorusGeometry(.33, .035, 6, 24), '#ff9f0a', 0); at(g, r, 0, .1, .05); const r2 = r.clone(); at(g, r2, 0, .1, -.05); for (const s of [1, -1]) { const p = new T.Mesh(new T.PlaneGeometry(.52, .52), new T.MeshBasicMaterial({ map: x2Tex, transparent: true })); p.rotation.y = s > 0 ? 0 : Math.PI; at(g, p, 0, .1, s * .07); } }
};
const PWT = {}, haloMat = new T.SpriteMaterial({ map: glowTex, color: '#ffe08a', transparent: true, opacity: .75, depthWrite: false, blending: T.AdditiveBlending });
for (const k in PW) { const g = new T.Group(); PW[k](g); bake(g, { rim: true }); g.scale.setScalar(1.25); const h = new T.Sprite(haloMat); h.scale.setScalar(1.9); h.position.y = .1; g.add(h); PWT[k] = g; }
function mkPower(kind, lane, z, y = 1) {
  const m = PWT[kind].clone(); m.position.set(lane * LANE, y, z); world.add(m);
  objs.push({ type: 'power', kind, lane, z, len: .6, y, mesh: m });
}

// ---------------- patterns ----------------
function spawnEasy(z) {
  const L = shuffle([-1, 0, 1]), d = S.dist, wall = l => pick([() => mkBarrier(l, z), () => mkApe(l, z), () => mkBus(l, z, false)])();
  if (S.firstChunks-- > 0 || Math.random() < (d < 150 ? .75 : .3)) { const l = Math.random() < .6 ? S.lastFree ?? L[0] : L[0]; wall(l); const f = pick([-1, 0, 1].filter(x => x !== l)); S.lastFree = f; grapeLine(f, z + 3, 6); }
  else { wall(L[0]); wall(L[1]); S.lastFree = L[2]; grapeLine(L[2], z + 3, 7); }
  const r = Math.random(), k = r < .1 ? 'caffe' : r < .2 ? 'focaccia' : r < .27 && d > 120 ? 'aquilone' : r < .35 && d > 80 ? 'x2' : '';
  if (k) mkPower(k, S.lastFree, z - 6);
}
function spawnChunk(z) {
  if (easy) return spawnEasy(z);
  const d = S.dist, L = shuffle([-1, 0, 1]);
  const opts = ['single', 'single', 'pair'];
  if (d > 40) opts.push('busRamp', 'pair', 'apes');
  if (d > 120) opts.push('wallJump', 'wallRoll', 'busRow', 'busRamp');
  if (d > 200) opts.push('slalom', 'zig', 'busTrain');
  if (d > 300) opts.push('oncoming', 'mixed', 'busRow', 'apeRush');
  if (playBody) for (const x of ['slalom', 'zig', 'apeRush', 'busTrain', 'oncoming', 'mixed']) while (d < 700 && opts.includes(x)) opts.splice(opts.indexOf(x), 1); // a body needs more time than a thumb
  const k = S.firstChunks-- > 0 ? 'single' : pick(opts);
  if (k === 'single') { const t = pick(['barrier', 'banner']); t === 'barrier' ? (mkBarrier(L[0], z), grapeArc(L[0], z)) : (mkBanner(L[0], z), grapeLine(L[1], z + 4, 5)); }
  if (k === 'pair') { mkBarrier(L[0], z); mkBanner(L[1], z - 6); grapeLine(L[2], z + 2, 6); }
  if (k === 'wallJump') { for (const l of L) mkBarrier(l, z); grapeArc(0, z); }
  if (k === 'wallRoll') { for (const l of L) mkBanner(l, z); grapeLine(L[0], z + 3, 4, 1.5, .5); }
  if (k === 'apes') { mkApe(L[0], z); mkApe(L[1], z - 3); grapeLine(L[2], z + 2, 7); addGrapeRoof(L[0], z, MOVE.apeH, 2); }
  if (k === 'busRamp') { mkBus(L[0], z - 3.4, true); grapeLine(L[0], z - 4, 6, 1.6, MOVE.busH + .8); mkBarrier(L[1], z); grapeLine(L[2], z, 5); }
  if (k === 'busRow') { mkBus(L[0], z - 3.4, true); mkBus(L[1], z - 2, false); mkBus(L[0], z - 3.4 - 11, false); grapeLine(L[0], z - 4, 12, 1.6, MOVE.busH + .8); grapeLine(L[2], z, 6); }
  if (k === 'oncoming') { mkBus(L[0], z - 10, false, 9); grapeLine(L[1], z, 8); mkBarrier(L[2], z - 6); }
  if (k === 'mixed') { mkBanner(L[0], z); mkApe(L[1], z - 2, 5); mkBarrier(L[2], z - 9); grapeLine(L[0], z - 3, 5); }
  if (k === 'slalom') { mkBarrier(L[0], z); mkBanner(L[1], z - 7); mkBarrier(L[2], z - 14); grapeLine(L[1], z + 2, 4); grapeLine(L[0], z - 9, 4); }
  if (k === 'zig') { for (let i = 0; i < 9; i++) addGrape([-1, 0, 1, 0][i % 4], z - i * 1.8); mkBanner(L[0], z - 18); mkBanner(L[1], z - 18); }
  if (k === 'busTrain') { mkBus(L[0], z - 3.4, true); mkBus(L[0], z - 3.4 - 9.6, false); mkBus(L[1], z - 6, false); mkBus(L[2], z - 6, false); grapeLine(L[0], z - 4, 14, 1.4, MOVE.busH + .8); }
  if (k === 'apeRush') { mkApe(L[0], z, 7); mkApe(L[2], z - 8, 7); mkBarrier(L[1], z - 4); grapeArc(L[1], z - 4); }
  const r = Math.random();
  const free = L[2];
  if (k === 'busTrain') return;
  if (r < .07) mkPower('caffe', free, z - 14);
  else if (r < .14) mkPower('focaccia', free, z - 14);
  else if (r < .2 && d > 150) mkPower('aquilone', free, z - 14);
  else if (r < .26 && d > 80) mkPower('x2', free, z - 14);
  else if (r < .31 && d > 60) mkPower('molla', free, z - 14);
}
function addGrapeRoof(lane, z, h, n) { for (let i = 0; i < n; i++) addGrape(lane, z - .6 - i * 1, h + .8); }

// ---------------- particles ----------------
const PN = 200, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pGeo = new T.BufferGeometry();
pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new T.BufferAttribute(pCol, 3));
const dotTex = canvasTex(32, 32, (x) => { const g = x.createRadialGradient(16, 16, 0, 16, 16, 15); g.addColorStop(0, '#fff'); g.addColorStop(.6, '#fff'); g.addColorStop(1, '#fff0'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); });
const points = new T.Points(pGeo, new T.PointsMaterial({ size: .14, vertexColors: true, map: dotTex, transparent: true, depthWrite: false }));
points.frustumCulled = false; scene.add(points);
const parts = [], _c = new T.Color();
function burst(x, y, z, col, n, spd = 3, up = 2.5, follow = 0) {
  _c.set(col); const fz = follow ? -(S.speed || 0) * .9 : 0;
  for (let i = 0; i < n; i++) { if (parts.length >= PN) parts.shift(); parts.push({ x, y, z, vx: (Math.random() - .5) * spd, vy: Math.random() * up + .3, vz: fz + (Math.random() - .5) * spd, life: .45 + Math.random() * .35, r: _c.r, g: _c.g, b: _c.b }); }
}
function stepParts(dt) {
  let n = 0;
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.vy -= 7 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
  for (const p of parts) { pPos.set([p.x, p.y, p.z], n * 3); pCol.set([p.r, p.g, p.b], n * 3); n++; }
  pGeo.setDrawRange(0, n); pGeo.attributes.position.needsUpdate = pGeo.attributes.color.needsUpdate = true;
}

// ---------------- save: grapes wallet, shop, missions ----------------
const DEF = { wallet: 0, lv: { caffe: 0, focaccia: 0, aquilone: 0, x2: 0, molla: 0 }, own: ['top:nero', 'hair:biondo'], top: 'nero', hair: 'biondo', lives: 0, kites: 0, scooters: 1, level: 1, mis: null, games: 0, giftAt: 0, gifts: 0 };
let save = JSON.parse(JSON.stringify(DEF));
// every time the page is opened (e.g. from the QR code) the game starts from zero: progress lives only for this visit
try { localStorage.removeItem('zv-save'); localStorage.removeItem('zv-best'); } catch (e) {}
try { const s = JSON.parse(localStorage.getItem('zv-save')); if (s && typeof s === 'object') save = { ...save, ...s, lv: { ...save.lv, ...(s.lv || {}) } }; } catch (e) {}
const persist = () => { try { localStorage.setItem('zv-save', JSON.stringify(save)); } catch (e) {} };
const BASE = { caffe: 10, focaccia: 10, aquilone: 6, x2: 12, molla: 10 };
const dur = k => Math.round(BASE[k] * (1 + .25 * save.lv[k]));
const UP_COST = [40, 80, 140, 220, 320];
const SVG = (b) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="#fff">${b}</svg>`;
const ICON = {
  caffe: SVG('<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9zm12 1h1.5a2.5 2.5 0 0 1 0 5H16v-1.6h1.5a.9.9 0 0 0 0-1.8H16z"/><rect x="3" y="20" width="14" height="1.6" rx=".8"/><path d="M8 3c1 1.2-.8 2 .2 3.4M11.5 3c1 1.2-.8 2 .2 3.4" stroke="#fff" stroke-width="1.4" fill="none" stroke-linecap="round"/>'),
  focaccia: SVG('<rect x="3" y="7" width="18" height="11" rx="3"/><g fill="#e0a030"><circle cx="8" cy="11" r="1.2"/><circle cx="12" cy="13.5" r="1.2"/><circle cx="16" cy="11" r="1.2"/><circle cx="9" cy="15" r="1"/><circle cx="15.5" cy="15" r="1"/></g>'),
  aquilone: SVG('<path d="M12 2l7 8-7 8-7-8z"/><path d="M12 18c-1 2 1 2.5 0 4" stroke="#fff" stroke-width="1.4" fill="none"/>'),
  x2: SVG('<text x="12" y="17" font-size="13" font-weight="800" text-anchor="middle" font-family="system-ui,sans-serif">x2</text>'),
  lives: SVG('<path d="M12 20.5s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 8 2.5c0 5.6-8 10.4-8 10.4z"/>'),
  molla: SVG('<path d="M6 4h10a3 3 0 0 1 3 3v2H5V5a1 1 0 0 1 1-1z"/><path d="M7 12l10 2-10 2 10 2-10 2" stroke="#fff" stroke-width="1.8" fill="none" stroke-linejoin="round"/>'),
  scooters: SVG('<path d="M5 11l2.2-4.2A2 2 0 0 1 9 5.7h6.4a2 2 0 0 1 1.7 1L19.5 11H21a1 1 0 0 1 1 1v4h-2.2a2.6 2.6 0 0 0-5 0H9.2a2.6 2.6 0 0 0-5 0H2v-3.6A1.4 1.4 0 0 1 3.4 11z"/><circle cx="6.7" cy="16.8" r="2"/><circle cx="17.3" cy="16.8" r="2"/>'),
  kites: SVG('<path d="M12 2l7 8-7 8-7-8z"/><path d="M5 22l4-4M9 22l3-3" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>')
};
const UPS = [
  { k: 'caffe', n: 'Caffè', d: 'Scudo che para un urto', bg: '#8b5a2b' },
  { k: 'focaccia', n: 'Focaccia', d: 'Calamita per l\'uva', bg: '#e0a030' },
  { k: 'aquilone', n: 'Aquilone', d: 'Voli sopra il traffico', bg: '#ff453a' },
  { k: 'x2', n: 'Punti doppi', d: 'Raddoppia i punti', bg: '#ff9f0a' },
  { k: 'molla', n: 'Scarpe a molla', d: 'Salti altissimi', bg: '#30d158' }
];
const TOPS = [{ id: 'nero', n: 'Nero classico', c: '#2e2e38', p: 0 }, { id: 'corallo', n: 'Corallo', c: '#e4572e', p: 60 }, { id: 'mare', n: 'Blu mare', c: '#2a7bbf', p: 60 },
  { id: 'salvia', n: 'Verde salvia', c: '#5f8f5a', p: 90 }, { id: 'limone', n: 'Giallo limone', c: '#f2c744', p: 120 }, { id: 'lavanda', n: 'Lavanda', c: '#9b7fd0', p: 150 }];
const HAIRS = [{ id: 'biondo', n: 'Biondo', c: '#ecc77f', p: 0 }, { id: 'miele', n: 'Miele', c: '#d9a05b', p: 60 }, { id: 'castano', n: 'Castano', c: '#8a5a3a', p: 90 },
  { id: 'rame', n: 'Rame', c: '#c8643b', p: 120 }, { id: 'argento', n: 'Argento', c: '#d9d9e0', p: 150 }];
const EXTRAS = [{ k: 'scooters', n: 'Smart', d: 'Doppio tocco: guidi veloce e para un urto', p: 50, bg: '#1d1d1f' }, { k: 'lives', n: 'Salvavita', d: 'Riparti dopo una caduta', p: 90, bg: '#ff375f' }, { k: 'kites', n: 'Aquilone di partenza', d: 'Parti in volo sopra il traffico', p: 60, bg: '#0a84ff' }];
function shadeHex(hex, f) { const n = parseInt(hex.slice(1), 16), ch = sh => Math.max(0, Math.min(255, Math.round(((n >> sh) & 255) * f))); return '#' + [16, 8, 0].map(sh => ch(sh).toString(16).padStart(2, '0')).join(''); }
function applyLook() {
  const top = TOPS.find(x => x.id === save.top) || TOPS[0], hair = HAIRS.find(x => x.id === save.hair) || HAIRS[0];
  topMat.color.set(top.c); hairMat.color.set(hair.c);
  const C = H2.COL; C.top = top.c; C.topD = shadeHex(top.c, .7); C.hair = hair.c; C.hairD = shadeHex(hair.c, .8); C.hairL = shadeHex(hair.c, 1.12);
}
applyLook();
// missions: three at a time; finishing all three raises the score multiplier
const MT = {
  grapesRun: { run: 1, t: n => `Raccogli ${n} uva in una corsa`, n: l => 25 + l * 15 },
  distRun: { run: 1, t: n => `Corri ${n} metri in una corsa`, n: l => 250 + l * 150 },
  scoreRun: { run: 1, t: n => `Fai ${n} punti in una corsa`, n: l => 1500 + l * 1500 },
  jumps: { t: n => `Salta ${n} volte`, n: l => 15 + l * 10 },
  rolls: { t: n => `Scivola ${n} volte`, n: l => 10 + l * 6 },
  roof: { t: n => `Corri ${n} m sui tetti delle corriere`, n: l => 40 + l * 30 },
  powers: { t: n => `Prendi ${n} power-up`, n: l => 2 + l },
  grapes: { t: n => `Raccogli ${n} uva in totale`, n: l => 60 + l * 50 },
  games: { t: n => `Gioca ${n} partite`, n: l => 2 + (l >> 1) }
};
const reward = () => 25 + save.level * 15;
const NEED_BODY = ['jumps', 'rolls', 'roof'];
const freshMis = k => ({ k, n: MT[k].n(save.level), p: 0, c0: S && S.cnt ? S.cnt[k] || 0 : 0, done: false });
function newMissions() { save.mis = shuffle(Object.keys(MT)).filter(k => !easy || !NEED_BODY.includes(k)).slice(0, 3).map(freshMis); }
function easyMissions() { // swap the ones that cannot be done with side steps alone
  save.mis = save.mis.map(m => { if (m.done || !NEED_BODY.includes(m.k)) return m; const f = freshMis(pick(Object.keys(MT).filter(k => !NEED_BODY.includes(k) && !save.mis.some(x => x.k === k)))); f.c0 = 0; m.k = f.k; return f; }); persist();
}
function misValue(m) { const c = (S.cnt[m.k] || 0) - (m.c0 || 0); return MT[m.k].run ? Math.max(m.p, c) : m.p + c; }
function misCheck() {
  for (const m of save.mis) if (!m.done && misValue(m) >= m.n) { m.done = true; m.p = m.n; save.wallet += reward(); toast(`Missione completata! +${reward()} uva`, 1800); sfx('power'); persist(); }
  if (save.mis.every(m => m.done)) { save.level = Math.min(30, save.level + 1); newMissions(); persist(); toast(`Livello su! Moltiplicatore x${save.level}`, 2200); }
}

// ---------------- state ----------------
let best = 0, soundOn = true;
try { best = +localStorage.getItem('zv-best') || 0; soundOn = localStorage.getItem('zv-sound') !== '0'; } catch (e) {}
let S, mode = 'menu', playBody = false, easy = false; // easy: body mode with side steps only, never a jump or a slide
function reset(z0 = 0, rebuild = true) {
  for (const o of objs) world.remove(o.mesh); objs = []; grapes = []; parts.length = 0;
  if (rebuild) { clearDecor(); fillDecor(z0 - 140); }
  S = { z: z0, x: 0, lane: 0, y: 0, vy: 0, ground: 0, roll: 0, rollT: 0, speed: playBody ? 5.5 : 7.5, dist: 0, score: 0, grapes: 0, mult: 1,
        nextChunk: z0 - 28, firstChunks: 2, intro: 0, th0: Math.PI, phase: 0, face: 'run', faceT: 0, shield: 0, shieldMax: 1, magnet: 0, fly: 0, flyMax: 1, x2: 0,
        stumbleT: 0, scoot: 0, scootMax: 1, spring: 0, grace: 0, sq: 0, gullUp: 0, gullT: 0, koT: 0, shake: 0, hints: {}, camX: 0, camY: 3.2, dustT: 0, kiteOffer: 0, misT: 0,
        nextChunk0: 0, cnt: { grapesRun: 0, distRun: 0, scoreRun: 0, jumps: 0, rolls: 0, roof: 0, powers: 0, grapes: 0, games: 0 } };
}
const MENU_Z = -55;
reset(MENU_Z);
if (!save.mis) { newMissions(); persist(); }

// ground height (roads, ramps, roofs) at a point
function groundAt(x, z) {
  let g = 0;
  for (const o of objs) {
    if (o.type !== 'bus' && o.type !== 'ape') continue;
    if (Math.abs(o.lane * LANE - x) > .7) continue;
    const zf = o.z, zb = o.z - o.len;
    const mg = S && S.speed < 16 && S.y > o.top - .5 ? 1 : .3; // at a slow pace she still steps from one roof to the next
    if (z <= zf + mg && z >= zb - mg) g = Math.max(g, o.top);
    else if (o.ramp && z > zf && z < zf + o.ramp) g = Math.max(g, o.top * (zf + o.ramp - z) / o.ramp);
  }
  return g;
}
function solidAt(lane, z, y) { // something you cannot be inside at height y
  for (const o of objs) {
    if (o.lane !== lane || o.type === 'power' || o.hit) continue;
    if (o.type === 'bus' || o.type === 'ape') { if (z <= o.z + .2 && z >= o.z - o.len - .2 && y < o.top - .35) return o; }
  }
  return null;
}

// ---------------- guided first run: time waits until the right gesture is made ----------------
const TOUCH = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0;
const TUT = [{ a: 'LR', dz: 34, at: 6, t: 'Cambia corsia', k: 'Freccia ← o →', s: 'Scorri a destra o a sinistra', b: 'Fai un passo di lato' }, { a: 'U', dz: 64, at: 3.7, t: 'Salta!', k: 'Freccia ↑', s: 'Scorri verso l\'alto', b: 'Fai un salto vero' }, { a: 'D', dz: 94, at: 3.2, t: 'Scivola!', k: 'Freccia ↓', s: 'Scorri verso il basso', b: 'Piega le gambe e abbassati' }];
let tutDone = false, tutEasy = false;
function setupTut() {
  S.tut = { i: 0, n: easy ? 1 : TUT.length, z0: S.z, ok: '', card: -1, run: false };
  mkApe(0, S.z - 34); for (const l of [-1, 1]) grapeLine(l, S.z - 32, 4);
  if (easy) { S.nextChunk = S.z - 64; return; }
  for (const l of [-1, 0, 1]) { mkBarrier(l, S.z - 64); grapeArc(l, S.z - 64); mkBanner(l, S.z - 94); grapeLine(l, S.z - 98, 3); }
  S.nextChunk = S.z - 122;
}
function coach(i) {
  if (i < 0) $('place').classList.remove('on');
  const el = $('coach'); if (S.tut) S.tut.card = i; el.classList.toggle('on', i >= 0); if (i < 0) return;
  el.dataset.g = TUT[i].a; $('coachT').textContent = TUT[i].t; $('coachS').textContent = playBody ? TUT[i].b : TOUCH ? TUT[i].s : TUT[i].k;
}
function tutEnd() { S.tut = null; if (easy) tutEasy = true; else tutDone = true; toast('Ora corri!', 1400); S.smartHint = 5; updScoot(); }
function tutor(dt) {
  const u = S.tut, st = TUT[u.i], d = S.z - (u.z0 - st.dz);
  if (st.a === 'LR' && S.lane !== 0 && !u.ok) { coach(-1); if (++u.i === u.n) tutEnd(); return dt; } // already knows how
  if (d > 12) return dt;
  if (u.card !== u.i) coach(u.i);
  const at = st.a === 'LR' ? st.at : st.at * Math.max(.6, S.speed / 11);
  if (u.ok && d <= at + (st.a === 'LR' ? 6 : 0)) {
    u.run = true; act(u.ok); u.run = false; u.ok = ''; coach(-1); u.i++;
    if (u.i === u.n) tutEnd();
    return dt;
  }
  return d <= at ? 0 : dt * Math.max(.15, Math.min(1, (d - at) / 6));
}

// ---------------- input ----------------
function act(a) {
  if (mode !== 'play') return;
  if (S.tut && !S.tut.run) { const u = S.tut, st = TUT[u.i]; if (u.card === u.i) { if (st.a.includes(a)) u.ok = a; return; } if (a === 'U' || a === 'D') return; }
  if (a === 'L' || a === 'R') {
    const nl = S.lane + (a === 'L' ? -1 : 1); if (nl < -1 || nl > 1) return;
    if (!S.fly && solidAt(nl, S.z, S.y)) { stumble(); return; }
    S.lane = nl; sfx('swish');
  }
  const onG = S.y <= S.ground + .01;
  if (a === 'U' && onG && !S.fly) { S.vy = S.spring > 0 ? 15 : S.scoot > 0 || playBody ? 11.2 : 10.2; S.sq = -.25; S.roll = 0; S.cnt.jumps++; sfx('jump'); burst(S.x, S.y + .05, S.z + .2, '#efe0bf', 6, 2, 1); }
  if (a === 'D' && !S.fly) { if (!onG) S.vy = -22; S.roll = .9; S.rollT = 0; S.cnt.rolls++; sfx('slide'); }
}
// ---------------- playing with the body (body.js reads the camera) ----------------
function bodyTick(dt) { // the lane under the player's feet is Valeria's lane
  S.laneT = Math.max(0, (S.laneT || 0) - dt);
  if (Body.lane !== S.lane && !S.laneT) {
    const nl = S.lane + Math.sign(Body.lane - S.lane);
    if ((S.tut && !S.tut.run) || S.fly > 0 || !solidAt(nl, S.z, S.y)) { act(nl > S.lane ? 'R' : 'L'); S.laneT = .1; }
  }
  if (S.jumpBuf > 0) { S.jumpBuf -= dt; if (S.y <= S.ground + .01) { S.jumpBuf = 0; act('U'); } }
  if (Body.duck && S.roll > 0 && S.roll < .32) { S.roll = .32; S.rollT = Math.min(S.rollT, .64); } // stays down as long as the player does
}
function bodyUi() {
  const b = $('bodyScr'); if (b.hidden && !playBody) return;
  $('camLbl').textContent = !Body.seen ? 'Non ti vedo' : Body.hand > .15 ? 'Mano alzata…' : Body.label;
  if (b.hidden) return;
  const live = Body.phase === 'live';
  $('bodyT').textContent = !Body.on ? $('bodyT').textContent : live ? (Body.seen ? 'Ti leggo!' : 'Non ti vedo') : Body.hint || 'Accendo la fotocamera…';
  $('bodyBar').style.width = (live ? Body.hand : Body.progress) * 100 + '%';
  $('bodyGo').disabled = !live;
  if (live && Body.moved) { if (Body.lane) $('tryL').classList.add('ok'); if (Body.label === 'Salto!') $('tryU').classList.add('ok'); if (Body.duck) $('tryD').classList.add('ok'); }
}
const BODY_TIP = 'Appoggia il dispositivo in piedi, all\'altezza del petto, e mettiti a circa due metri.';
const PLAY_SITE = document.documentElement.dataset.body; // on claude.ai the camera is often blocked, so there the button leads to the site version
function bodyTexts() { $('bodyH').textContent = easy ? 'Solo passi' : 'Gioca col corpo'; $('tryU').hidden = $('tryD').hidden = easy; $('bodyS').textContent = BODY_TIP + (easy ? ' Qui basta spostarsi a destra e a sinistra: niente salti.' : ''); }
async function openBody(simple = easy) {
  if (PLAY_SITE) return;
  easy = Body.easy = simple;
  Body.small = false; audioInit(); show('bodyScr'); $('hud').hidden = true; $('camBig').append($('camView')); $('wrap').classList.add('wide');
  for (const i of ['tryL', 'tryU', 'tryD']) $(i).classList.remove('ok');
  $('bodyRetry').hidden = true; $('bodyRetry').textContent = 'Riprova'; $('bodyGo').hidden = false; bodyTexts(); $('bodyTv').textContent = wide ? 'Vuoi vederti in TV? Duplica lo schermo sulla TV e gioca guardando quella.' : 'Per la TV: duplica lo schermo e gira il dispositivo in orizzontale, così riempie tutto.'; $('bodyT').textContent = 'Accendo la fotocamera…';
  if (Body.on) { Body.recalibrate(); return; }
  try { await Body.start(); $('camSwap').hidden = !(Body.cams > 1); }
  catch (e) {
    if ($('bodyScr').hidden) return;
    const no = e && e.name === 'NotAllowedError', none = e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError');
    $('bodyT').textContent = no ? 'Serve il permesso' : none ? 'Nessuna fotocamera' : 'Qualcosa non ha funzionato';
    $('bodyS').textContent = no ? 'Se hai appena detto di sì, premi Riprova. Se non ti chiede niente, consenti la fotocamera nelle impostazioni del browser per questo sito.' : none ? 'Qui non trovo una fotocamera. Puoi sempre giocare col dito.' : 'Controlla la connessione e premi Riprova.';
    $('bodyRetry').hidden = false; $('bodyGo').hidden = true;
  }
}
function closeBody() { Body.stop(); playBody = easy = Body.easy = false; $('wrap').classList.remove('wide', 'cam'); $('camBox').hidden = true; toMenu(); }
function startBody() { if (Body.phase !== 'live') return; playBody = true; if (easy) easyMissions(); $('camBox').hidden = false; $('camBox').prepend($('camView')); $('wrap').classList.add('wide', 'cam'); Body.small = true; if (quality === 2) { renderer.setPixelRatio(Math.min(1.25, window.devicePixelRatio || 1)); resize(); } start(); keepAwake(); }
let wake; async function keepAwake() { try { wake = await navigator.wakeLock.request('screen'); } catch (e) {} }
Body.video = $('camVid'); Body.view = $('camView');
Body.context = () => mode + SCREENS.find(s => !$(s).hidden);
Body.onJump = () => { if (mode !== 'play') return; if (S.y > S.ground + .01 && !S.tut) S.jumpBuf = .25; else act('U'); };
Body.onDuck = () => act('D');
Body.onHand = () => { // one hand up: the main button of whatever is on screen
  if (!$('bodyScr').hidden) startBody(); else if (!playBody) return;
  else if (mode === 'pause') togglePause(); else if (mode === 'cont') useLife(); else if (mode === 'over' && !$('over').hidden) start(); else if (mode === 'play' && !$('kiteBtn').hidden) useKite();
};
Body.onBoth = () => { if (playBody && mode === 'play') useScooter(); else Body.onHand(); };
Body.onLost = () => { if (playBody && mode === 'play') { togglePause(); toast('Non ti vedo più', 1500); } };
const SCREENS = ['bodyScr', 'start', 'over', 'pauseScr', 'shop', 'missions', 'cont'];
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  const m = { arrowleft: 'L', a: 'L', arrowright: 'R', d: 'R', arrowup: 'U', w: 'U', ' ': 'U', arrowdown: 'D', s: 'D' }[k];
  if (m && mode === 'play') { e.preventDefault(); act(m); return; }
  if (k === 'e' && mode === 'play') { useScooter(); return; }
  if (k === 'p' || k === 'escape') { if (!$('shop').hidden) closeShop(); else if (!$('missions').hidden) closeMissions(); else togglePause(); }
  const free = !document.activeElement || document.activeElement === document.body || document.activeElement === canvas;
  if (free && (k === 'enter' || k === ' ') && ((mode === 'menu' && !$('start').hidden) || (mode === 'over' && !$('over').hidden))) { e.preventDefault(); start(); }
});
let sx = 0, sy = 0, sw = false;
canvas.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; sw = true; });
canvas.addEventListener('pointermove', e => {
  if (!sw) return; const dx = e.clientX - sx, dy = e.clientY - sy;
  if (Math.hypot(dx, dy) > 22) { sw = false; if (!playBody) act(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U')); }
});
let lastTap = 0;
canvas.addEventListener('pointerup', e => {
  if (sw && mode === 'play') { const now = performance.now(); if (now - lastTap < 320) { useScooter(); lastTap = 0; } else lastTap = now; }
  sw = false;
});

// ---------------- audio ----------------
let AC = null, master = null, musicT = 0, step = 0;
function audioInit() { try { if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.connect(AC.destination); } AC.resume(); master.gain.value = soundOn ? 1 : 0; } catch (e) {} }
function tone(fr, d, type = 'triangle', vol = .05, when = 0, slide = 0) {
  if (!AC || !soundOn) return;
  const t0 = AC.currentTime + when, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(fr, t0); if (slide) o.frequency.exponentialRampToValueAtTime(fr * slide, t0 + d);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.0001, t0 + d);
  o.connect(g).connect(master); o.start(t0); o.stop(t0 + d + .02);
}
const BUZZ = { crash: [60, 40, 120], bump: 45, power: 20, buy: 15, no: [30, 30, 30] };
function sfx(n) {
  if (soundOn && BUZZ[n] && navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) try { navigator.vibrate(BUZZ[n]); } catch (e) {}
  if (n === 'jump') tone(380, .18, 'square', .035, 0, 2.2);
  if (n === 'slide') tone(300, .2, 'sawtooth', .025, 0, .4);
  if (n === 'swish') tone(700, .06, 'triangle', .02, 0, 1.6);
  if (n === 'grape') tone(988 + Math.min(S.streak || 0, 8) * 50, .08, 'triangle', .035);
  if (n === 'power') { tone(523, .12, 'square', .04); tone(659, .12, 'square', .04, .1); tone(784, .2, 'square', .04, .2); }
  if (n === 'buy') { tone(880, .08, 'triangle', .05); tone(1320, .16, 'triangle', .05, .07); }
  if (n === 'no') { tone(220, .12, 'square', .04); tone(180, .16, 'square', .04, .1); }
  if (n === 'bump') { tone(180, .15, 'square', .05, 0, .6); }
  if (n === 'gull') { tone(1200, .12, 'sawtooth', .02, 0, .6); tone(1100, .14, 'sawtooth', .02, .14, .6); }
  if (n === 'crash') { tone(220, .5, 'sawtooth', .06, 0, .3); tone(110, .6, 'square', .04, .05, .5); }
}
const PROG = [[57, 60, 64], [60, 64, 67], [55, 59, 62], [53, 57, 60]];
const midi = n => 440 * 2 ** ((n - 69) / 12);
function music(dt) {
  if (!AC || !soundOn || mode !== 'play') return;
  musicT -= dt; const beat = 60 / (120 + Math.min(56, (S.speed - 5.5) * 3)) / 2;
  while (musicT <= 0) {
    const ch = PROG[(step >> 3) % 4], i = step % 8;
    tone(midi(ch[[0, 1, 2, 1, 0, 2, 1, 2][i]] + 12), beat * 1.6, 'triangle', .02);
    if (i % 4 === 0) tone(midi(ch[0] - 12), beat * 3, 'sine', .05);
    if (i % 2 === 1) tone(midi(ch[2] + 12), beat * .5, 'square', .005);
    step++; musicT += beat;
  }
}

// ---------------- flow ----------------
const berryNum = n => `<span class="berry"></span>${n}`;
function show(id) { for (const s of SCREENS) $(s).hidden = s !== id; }
function start() {
  audioInit();
  const th0 = Math.atan2(camera.position.x - S.x, camera.position.z - S.z);
  coach(-1); reset(MENU_Z, mode !== 'menu'); S.intro = 1; S.th0 = mode === 'menu' ? th0 : Math.PI - .5; mode = 'play'; step = 0; musicT = 0; S.cnt.games = 1;
  show(null); $('hud').hidden = false; $('power').innerHTML = '';
  S.kiteOffer = save.kites ? 5 : 0; $('kiteN').textContent = save.kites; $('kiteBtn').hidden = !save.kites || !(tutDone || easy && tutEasy);
  updScoot();
  if (tutDone || easy && tutEasy) toast('Scappa dal gabbiano!', 1600); else setupTut();
  updScoot(); sfx('gull');
}
function updScoot() { const b = $('scootBtn'); b.hidden = !(mode === 'play' && save.scooters > 0 && S.scoot <= 0 && !S.tut); $('scootN').textContent = save.scooters; }
function useScooter() {
  if (mode !== 'play' || S.scoot > 0 || !save.scooters || S.tut) return;
  save.scooters--; persist(); S.scoot = S.scootMax = 25; toast('In Smart! Un urto è parato', 1300); sfx('power');
  burst(S.x, S.y + .4, S.z, '#c9ccd2', 14, 3, 2, 1); updScoot();
}
// a welcome present, then a surprise every three runs
const PRIZES = [['+60 uva', () => save.wallet += 60], ['+90 uva', () => save.wallet += 90], ['una Smart', () => save.scooters++], ['un salvavita', () => save.lives++], ['un aquilone di partenza', () => save.kites++]];
const giftLeft = () => Math.max(0, save.giftAt - save.games);
function claimGift() {
  const n = giftLeft(); if (n) { toast(n === 1 ? 'Ancora una corsa e arriva' : `Il prossimo tra ${n} corse`, 1400); return; }
  const g = save.gifts ? pick(PRIZES) : ['+80 uva di benvenuto', () => save.wallet += 80]; g[1](); save.gifts++; save.giftAt = save.games + 3;
  persist(); audioInit(); sfx('buy'); toast(`Per te: ${g[0]}!`, 2200); for (const c of ['#ff9f0a', '#ff375f', '#8e44ad', '#ffffff']) burst(S.x, 1.7, S.z - .4, c, 12, 4, 4); refreshMenu();
}
function useKite() {
  if (mode !== 'play' || !save.kites || S.tut) return;
  save.kites--; persist(); $('kiteBtn').hidden = true; S.kiteOffer = 0;
  S.fly = S.flyMax = dur('aquilone') + 3; S.roll = 0; toast('Si parte in volo!'); sfx('power');
}
function togglePause() {
  if (mode === 'play') { mode = 'pause'; $('pauseScr').hidden = false; $('pauseTip').hidden = !playBody; $('resume').focus(); }
  else if (mode === 'pause') { mode = 'play'; $('pauseScr').hidden = true; }
}
function toMenu() { coach(-1); mode = 'menu'; reset(MENU_Z); show('start'); $('hud').hidden = true; $('power').innerHTML = ''; refreshMenu(); }
function gameOver(why) {
  if (mode !== 'play') return;
  coach(-1); mode = 'ko'; S.why = why; S.koT = 0; S.shake = .45; S.face = 'oh'; paintFace('oh'); sfx('crash');
  burst(S.x, S.y + 1, S.z - .3, '#ffffff', 18, 5, 3);
  $('power').innerHTML = ''; $('kiteBtn').hidden = true; $('scootBtn').hidden = true;
  setTimeout(() => { if (mode === 'ko') save.lives > 0 ? offerContinue() : finish(); }, 900);
}
let contTimer;
function offerContinue() {
  mode = 'cont'; $('contN').textContent = save.lives; show('cont');
  const r = $('contRing'); r.classList.remove('go'); void r.offsetWidth; r.classList.add('go');
  clearTimeout(contTimer); contTimer = setTimeout(() => { if (mode === 'cont') finish(); }, 5000);
  $('useLife').focus();
}
function useLife() {
  if (mode !== 'cont' || save.lives <= 0) return;
  clearTimeout(contTimer); save.lives--; persist(); show(null);
  for (const o of objs) if (o.type !== 'power' && o.z - (o.len || 0) < S.z + 3 && o.z > S.z - 28) { o.gone = true; world.remove(o.mesh); }
  objs = objs.filter(o => !o.gone);
  S.ground = groundAt(S.x, S.z); S.vy = 0; S.koT = 0; S.stumbleT = 0; S.gullT = 0; S.roll = 0;
  S.grace = 2.5; S.face = 'happy'; S.faceT = 1.5; paintFace('happy');
  mode = 'play'; updScoot(); toast('Salvavita! Si riparte', 1200); sfx('power');
  burst(S.x, S.y + 1, S.z, '#ff375f', 20, 4, 3);
}
function countUp(id, n, pre) {
  const el = $(id), t0 = performance.now(), D = Math.min(1100, 300 + n * 2);
  const tick = now => { const u = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - u, 3); el.textContent = pre + Math.round(n * e); if (u < 1) requestAnimationFrame(tick); };
  el.textContent = pre + '0'; setTimeout(() => requestAnimationFrame(tick), 350);
}
function finish() {
  clearTimeout(contTimer); mode = 'over';
  const sc = Math.floor(S.score), rec = sc > best;
  if (rec) { best = sc; try { localStorage.setItem('zv-best', best); } catch (e) {} for (const c of ['#ff9f0a', '#ff375f', '#30d158', '#0a84ff', '#ffd60a']) burst(S.x, S.y + 1.6, S.z + .3, c, 14, 4, 5); }
  save.wallet += S.grapes; save.games = (save.games || 0) + 1;
  for (const m of save.mis) if (!m.done) { m.p = Math.min(m.n, misValue(m)); m.c0 = 0; }
  persist();
  countUp('oPts', sc, ''); countUp('oGr', S.grapes, '+'); countUp('oDist', Math.floor(S.dist), ''); $('oBest').textContent = best;
  $('oWallet').innerHTML = berryNum(save.wallet);
  $('oTip').textContent = nextGoal();
  $('overTitle').textContent = S.why === 'gull' ? 'Preso dal gabbiano!' : rec ? 'Che corsa!' : 'Oh no!'; $('recBadge').hidden = !rec;
  show('over'); $('overTip').hidden = !playBody; $('hud').hidden = true; $('again').focus();
}
function nextGoal() { // the cheapest thing still to get
  const L = [...TOPS.map(x => ({ n: 'la maglia ' + x.n.toLowerCase(), p: x.p, k: 'top:' + x.id })), ...HAIRS.map(x => ({ n: 'i capelli ' + x.n.toLowerCase(), p: x.p, k: 'hair:' + x.id }))].filter(x => !save.own.includes(x.k)).sort((a, b) => a.p - b.p);
  if (!L.length) return 'Hai già tutto il guardaroba'; const m = L[0].p - save.wallet;
  return m <= 0 ? `Puoi già prendere ${L[0].n}` : `Ti mancano ${m} uva per ${L[0].n}`;
}
function stumble() {
  sfx('bump'); S.shake = .25;
  if (S.stumbleT > 0) { sfx('gull'); gameOver('gull'); return; }
  S.stumbleT = 7; S.face = 'oh'; S.faceT = .8; sfx('gull'); toast('Attenta! Il gabbiano!', 1000);
}
let placeT;
function place(t, sub) { const el = $('place'); $('placeT').textContent = t; $('placeS').textContent = sub; el.classList.add('on'); clearTimeout(placeT); placeT = setTimeout(() => el.classList.remove('on'), 2000); }
let toastT;
function toast(t, ms = 1300) { const el = $('toast'); el.textContent = t; el.classList.toggle('on', !!t); clearTimeout(toastT); if (t) toastT = setTimeout(() => el.classList.remove('on'), ms); }
function refreshMenu() {
  $('bestStart').textContent = best || '—';
  $('walletStart').innerHTML = berryNum(save.wallet);
  $('misCount').textContent = save.mis.filter(m => m.done).length + '/3 · x' + save.level;
  const n = giftLeft(); $('giftBtn').classList.toggle('done', n > 0); $('giftBtn').classList.toggle('ready', !n);
  $('giftDay').textContent = n ? (n === 1 ? 'Tra 1 corsa' : `Tra ${n} corse`) : save.gifts ? 'Aprilo!' : 'Benvenuto!';
}
function setSound(v) { soundOn = v; try { localStorage.setItem('zv-sound', v ? '1' : '0'); } catch (e) {} for (const b of ['sound1', 'sound2']) $(b).setAttribute('aria-checked', v); if (master) master.gain.value = v ? 1 : 0; }

// ---------------- shop ----------------
let shopTab = 'up', shopFrom = 'start', misFrom = 'start';
function openShop(from) { audioInit(); shopFrom = from; show('shop'); renderShop(); $('shopClose').focus(); }
function closeShop() { if (mode === 'over') paintFace('oh'); show(shopFrom); refreshMenu(); $('oWallet').innerHTML = berryNum(save.wallet); }
function openMissions(from) { misFrom = from; show('missions'); renderMissions(); $('misClose').focus(); }
function closeMissions() { show(misFrom); refreshMenu(); }
const buyBtn = (code, price) => `<button class="buy${save.wallet < price ? ' poor' : ''}" data-buy="${code}">${berryNum(price)}</button>`;
function renderShop() {
  $('shopWallet').innerHTML = berryNum(save.wallet);
  for (const b of document.querySelectorAll('#seg button')) b.setAttribute('aria-selected', b.dataset.tab === shopTab);
  let h = '';
  if (shopTab === 'up') {
    h += '<div class="sub">Durano di più a ogni livello</div><div class="list">';
    for (const u of UPS) {
      const lv = save.lv[u.k];
      h += `<div class="row"><div class="ico" style="--c:${u.bg}">${ICON[u.k]}</div><div class="txt"><b>${u.n}</b><span>${u.d} · ${dur(u.k)} s</span>
        <div class="pips">${[0, 1, 2, 3, 4].map(i => `<i${i < lv ? ' class="on"' : ''}></i>`).join('')}</div></div>
        ${lv >= 5 ? '<button class="buy on" disabled>Max</button>' : buyBtn('up:' + u.k, UP_COST[lv])}</div>`;
    }
    h += '</div>';
  }
  if (shopTab === 'look') {
    for (const [kind, list, title] of [['top', TOPS, 'Maglia'], ['hair', HAIRS, 'Capelli']]) {
      h += `<div class="sub">${title}</div><div class="list">`;
      for (const x of list) {
        const own = save.own.includes(kind + ':' + x.id), on = save[kind] === x.id;
        h += `<div class="row"><div class="ico sw" style="--c:${x.c}"></div><div class="txt"><b>${x.n}</b>${own ? '' : '<span>Da sbloccare</span>'}</div>
          ${on ? '<button class="buy on" disabled>In uso</button>' : own ? `<button class="buy use" data-buy="use:${kind}:${x.id}">Usa</button>` : buyBtn(`look:${kind}:${x.id}`, x.p)}</div>`;
      }
      h += '</div>';
    }
  }
  if (shopTab === 'extra') {
    h += '<div class="sub">Si consumano quando li usi</div><div class="list">';
    for (const x of EXTRAS) h += `<div class="row"><div class="ico" style="--c:${x.bg}">${ICON[x.k]}</div><div class="txt"><b>${x.n}</b><span>${x.d}</span><span class="own">Ne hai ${save[x.k]}</span></div>${buyBtn('ex:' + x.k, x.p)}</div>`;
    h += '</div>';
  }
  $('shopList').innerHTML = h;
}
function pay(n) { if (save.wallet < n) { toast('Ti serve più uva!', 1200); sfx('no'); return false; } save.wallet -= n; sfx('buy'); return true; }
function buy(code) {
  const [a, b, c] = code.split(':');
  if (a === 'up') { const lv = save.lv[b]; if (lv >= 5 || !pay(UP_COST[lv])) return; save.lv[b]++; toast(`${UPS.find(u => u.k === b).n}: livello ${save.lv[b]}`, 1200); }
  if (a === 'ex') { const x = EXTRAS.find(e => e.k === b); if (!pay(x.p)) return; save[b]++; toast(`${x.n}: ne hai ${save[b]}`, 1200); }
  if (a === 'look') { const x = (b === 'top' ? TOPS : HAIRS).find(e => e.id === c); if (!pay(x.p)) return; save.own.push(b + ':' + c); save[b] = c; applyLook(); }
  if (a === 'use') { save[b] = c; applyLook(); sfx('swish'); }
  persist(); renderShop();
}
function renderMissions() {
  $('misLevel').textContent = 'x' + save.level;
  $('misNext').textContent = 'x' + Math.min(30, save.level + 1);
  $('misList').innerHTML = save.mis.map(m => {
    const v = Math.floor(Math.min(m.n, m.done ? m.n : misValue(m)));
    return `<div class="row mis${m.done ? ' done' : ''}"><div class="check">${m.done ? '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}</div>
      <div class="txt"><b>${MT[m.k].t(m.n)}</b><div class="bar"><i style="width:${v / m.n * 100}%"></i></div><span>${v} / ${m.n}</span></div><div class="rew">+${reward()}<span class="berry"></span></div></div>`;
  }).join('');
}
$('shopList').onclick = e => { const b = e.target.closest('[data-buy]'); if (b) buy(b.dataset.buy); };
for (const b of document.querySelectorAll('#seg button')) b.onclick = () => { shopTab = b.dataset.tab; renderShop(); sfx('swish'); };
$('play').onclick = () => { playBody = easy = false; start(); }; $('again').onclick = start;
for (const [id, simple] of [['playBody', false], ['playEasy', true]]) {
  if (PLAY_SITE) { $(id).href = PLAY_SITE.replace('#corpo', simple ? '#facile' : '#corpo'); $(id).target = '_blank'; $(id).rel = 'noopener'; }
  else $(id).onclick = e => { e.preventDefault(); openBody(simple); };
}
if (!PLAY_SITE && (location.hash === '#corpo' || location.hash === '#facile')) { // arriving from the QR game: one tap switches everything on, sound included
  easy = Body.easy = location.hash === '#facile';
  show('bodyScr'); $('camBig').append($('camView')); $('wrap').classList.add('wide'); $('bodyT').textContent = 'Pronto a muoverti?'; bodyTexts(); $('bodyGo').hidden = true; $('bodyRetry').hidden = false; $('bodyRetry').textContent = 'Accendi la fotocamera';
}
const FS = document.documentElement; $('fullBtn').hidden = !(FS.requestFullscreen && document.fullscreenEnabled);
$('fullBtn').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : FS.requestFullscreen().catch(() => {}); }; $('bodyGo').onclick = startBody; $('bodyRetry').onclick = () => openBody(); $('bodyBack').onclick = closeBody;
$('camSwap').onclick = () => Body.nextCamera().catch(() => toast('Questa fotocamera non risponde'));
$('pause').onclick = togglePause; $('resume').onclick = togglePause;
$('menu').onclick = $('quit').onclick = () => playBody ? closeBody() : toMenu();
$('shopBtn').onclick = () => openShop('start'); $('shopBtn2').onclick = () => openShop('over'); $('shopClose').onclick = closeShop;
$('misBtn').onclick = () => openMissions('start'); $('misClose').onclick = closeMissions;
$('useLife').onclick = useLife; $('skipLife').onclick = () => { if (mode === 'cont') finish(); };
$('kiteBtn').onclick = useKite; $('scootBtn').onclick = useScooter; $('giftBtn').onclick = claimGift;
$('sound1').onclick = $('sound2').onclick = () => { audioInit(); setSound(!soundOn); };
setSound(soundOn); refreshMenu();

// ---------------- update ----------------
let popGr = false;
function update(dt, t) {
  stepParts(dt);
  if (mode === 'over' && !$('shop').hidden) { S.phase += dt * 2; paintFace('happy'); return; }
  if (mode === 'ko' || mode === 'cont' || mode === 'over') { S.koT += dt; S.shake = Math.max(0, S.shake - dt); return; }
  const playing = mode === 'play';
  if (mode === 'pause') return;
  S.shake = Math.max(0, S.shake - dt * 1.5);
  music(dt);
  if (playBody && mode === 'play') bodyTick(dt);
  if (mode === 'play' && S.tut) dt = tutor(dt);
  if (mode === 'menu') { S.phase += dt * 2; S.face = 'happy'; paintFace('happy'); return; }
  if (!$('shop').hidden) { S.phase += dt * 2; paintFace('happy'); }
  if (!S.tut) S.runT = (S.runT || 0) + dt;
  { // starts at a walk-like pace and builds up little by little; gentler still when playing with the body
    const [v0, dv, tau] = playBody ? (easy ? [5.5, 7, 190] : [5.5, 9.5, 170]) : [7.5, 19.5, 140];
    S.speed = v0 + dv * (1 - Math.exp(-(S.runT || 0) / tau)) + (S.scoot > 0 ? 2 : 0);
  }
  const dz = S.speed * dt;
  S.z -= dz; S.dist += dz;
  S.phase += dt * (5 + S.speed * .5);
  S.mult = save.level * (S.x2 > 0 ? 2 : 1);
  S.score += dz * S.mult;
  // moving vehicles
  for (const o of objs) if (o.vz && o.z > S.z - 48) { // they set off when she is close, so they never drive through other obstacles
    o.z += o.vz * dt * (playBody ? .45 : Math.min(1, S.speed / 15)); o.mesh.position.z = o.z; }
  // horizontal
  S.x += (S.lane * LANE - S.x) * Math.min(1, dt * 14);
  // vertical
  S.ground = groundAt(S.x, S.z);
  if (S.fly > 0) {
    S.fly -= dt;
    const land = Math.min(1, S.fly / 1.4), target = S.ground + .15 + (5.2 - S.ground - .15) * (land * land * (3 - 2 * land));
    S.y += (target - S.y) * Math.min(1, dt * (land < 1 ? 5 : 2.2)); S.vy = 0;
    if (S.fly <= 0) { S.fly = 0; S.vy = 0; S.grace = Math.max(S.grace, .8); S.sq = .2; toast('Atterraggio!', 800); for (const g of grapes) if (g.y > 4) { g.gone = true; } burst(S.x, S.ground + .05, S.z, '#efe0bf', 10, 3, 1.2); }
  }
  else {
    if (S.y < S.ground && S.ground - S.y < .7) S.y = S.ground; // walk up ramps
    S.vy -= 30 * dt; S.y += S.vy * dt;
    if (S.y <= S.ground) { if (S.vy < -4) { S.sq = Math.min(.3, -S.vy / 45); sfx('swish'); burst(S.x, S.ground + .05, S.z, '#efe0bf', 8, 3, 1.2); } S.y = S.ground; S.vy = 0; }
  }
  const onG = S.y <= S.ground + .01;
  if (onG && S.ground > 1.4) S.cnt.roof += dz;
  S.dustT -= dt; if (onG && S.roll <= 0 && S.dustT <= 0) { S.dustT = .09; burst(S.x + (Math.random() - .5) * .3, S.ground + .05, S.z + .35, '#f1e3c4', 1, .6, .8); }
  if (S.roll > 0) { S.roll -= dt; S.rollT += dt / .9; if (onG && Math.random() < .5) burst(S.x + rnd(-.3, .3), S.ground + .05, S.z - .4, '#f1e3c4', 1, 1.2, 1); }
  S.stumbleT = Math.max(0, S.stumbleT - dt);
  S.gullT += dt;
  const chase = S.stumbleT > 0 || S.gullT < 2.5;
  S.gullUp += ((chase ? 0 : 9) - S.gullUp) * Math.min(1, dt * (chase ? 3 : .8));
  if (S.scoot > 0) { S.scoot -= dt; if (S.scoot <= 0) { S.scoot = 0; toast('Giro in Smart finito', 900); updScoot(); } }
  S.grace = Math.max(0, S.grace - dt);
  for (const k of ['shield', 'magnet', 'x2', 'spring']) if (S[k] > 0) S[k] = Math.max(0, S[k] - dt);
  S.faceT = Math.max(0, S.faceT - dt); if (!S.faceT) S.face = S.shield || S.fly ? 'happy' : 'run';
  paintFace(S.face);
  if (S.kiteOffer > 0) { S.kiteOffer -= dt; if (S.kiteOffer <= 0) $('kiteBtn').hidden = true; }
  // spawn & cleanup
  while (S.nextChunk > S.z - 130) {
    const n0 = objs.length, z0 = S.nextChunk; spawnChunk(z0);
    let end = z0; for (let i = n0; i < objs.length; i++) if (objs[i].type !== 'power' && !objs[i].vz) end = Math.min(end, objs[i].z - objs[i].len);
    S.nextChunk = Math.min(z0 - rnd(22, 28), end - (playBody ? Math.max(13, S.speed * 1.9) : Math.max(10, S.speed * .75)));
  }
  objs = objs.filter(o => { const keep = o.z - (o.len || 0) < S.z + 12 && !o.gone; if (!keep) world.remove(o.mesh); return keep; });
  grapes = grapes.filter(g => g.z < S.z + 8 && !g.gone);
  if (S.fly > 0) { while ((S.flyNext ?? S.z) > S.z - 60) { S.flyNext = (S.flyNext ?? S.z - 10) - 2; addGrape(pick([-1, 0, 1]), S.flyNext, 6); } }
  else S.flyNext = undefined;
  recycleDecor(S.z);
  while (zoneMarks.length && S.z < zoneMarks[0].z) { const m = zoneMarks.shift(); if (S.dist > 30 && !S.tut) place({ borgo: 'Il borgo', vigna: 'Le vigne', porto: 'Il porto' }[m.n], 'Stai entrando'); }
  if (S.dist >= (S.mile = S.mile || 500)) { place(`${S.mile} metri`, '+15 uva'); S.grapes += 15; popGr = true; S.mile += 500; sfx('power'); }
  if (best && !S.recT && S.score > best) { S.recT = 1; toast('Nuovo record!', 1600); sfx('power'); for (const c of ['#ff9f0a', '#ff375f', '#30d158', '#ffd60a']) burst(S.x, S.y + 1.8, S.z - 1, c, 10, 4, 4, 1); }
  if (S.smartHint > 0) { S.smartHint -= dt; if (S.smartHint <= 0 && save.scooters && S.scoot <= 0) toast(playBody ? 'Alza due mani: sali in Smart!' : TOUCH ? 'Doppio tocco: sali in Smart!' : 'Tasto E: sali in Smart!', 2200); }
  // hints for a first game
  if (!best && !S.tut) for (const o of objs) if (o.lane === S.lane && o.z < S.z - 7 && o.z > S.z - 16 && !S.hints[o.type]) {
    const h = { bus: o.ramp ? 'Sali sulla rampa!' : 'Cambia corsia!' }[o.type];
    if (h) { S.hints[o.type] = 1; toast(h, 1400); }
  }
  // grapes
  for (const g of grapes) {
    if (S.magnet > 0 && Math.abs(g.z - S.z) < 16) { g.x += (S.x - g.x) * Math.min(1, dt * 8); g.y += (S.y + .9 - g.y) * Math.min(1, dt * 8); g.z += (S.z - g.z) * Math.min(1, dt * 5); }
    if (Math.abs(g.x - S.x) < .75 && Math.abs(g.z - S.z) < .9 && Math.abs(g.y - (S.y + .9)) < 1.1) {
      g.gone = true; S.grapes++; S.score += 10 * S.mult; S.streak = (S.streakT > 0 ? (S.streak || 0) : 0) + 1; S.streakT = 1; sfx('grape'); if (S.streak % 15 === 0) { S.grapes += 5; toast(`${S.streak} di fila! +5 uva`, 900); } if (S.face !== 'oh') { S.face = 'happy'; S.faceT = .4; } popGr = true;
      burst(g.x, g.y, g.z - .3, '#c58bff', 5, 2.5, 2, 1);
    }
  }
  S.streakT = (S.streakT || 0) - dt;
  // collisions
  if (!(S.fly > 0) && !(S.grace > 0)) for (const o of objs) {
    if (o.hit || o.lane !== S.lane && o.type !== 'power') continue;
    if (o.type === 'power') {
      if (Math.abs(o.lane * LANE - S.x) < .8 && Math.abs(o.z - S.z) < 1 && Math.abs(o.y - (S.y + .9)) < 1.3) {
        o.gone = true; sfx('power'); S.face = 'happy'; S.faceT = 1; S.cnt.powers++;
        burst(o.lane * LANE, o.y, o.z - .3, '#ffd166', 16, 4, 3, 1);
        if (o.kind === 'caffe') { S.shield = S.shieldMax = dur('caffe'); toast('Caffè! Scudo attivo'); }
        if (o.kind === 'focaccia') { S.magnet = dur('focaccia'); toast('Focaccia: calamita per l\'uva!'); }
        if (o.kind === 'aquilone') { S.fly = S.flyMax = dur('aquilone'); S.roll = 0; toast('Aquilone! Si vola!'); }
        if (o.kind === 'x2') { S.x2 = dur('x2'); toast('Punti doppi!'); }
        if (o.kind === 'molla') { S.spring = dur('molla'); toast('Scarpe a molla: salti altissimi!'); }
      }
      continue;
    }
    if (Math.abs(o.lane * LANE - S.x) > .65) continue;
    const zf = o.z + .35, zb = o.z - o.len - .35;
    if (S.z > zf || S.z < zb) continue;
    let hit = false;
    if (o.type === 'barrier') hit = S.y < o.top - .05;
    if (o.type === 'banner') hit = S.roll <= 0 && S.y < 2.4;
    if (o.type === 'bus' || o.type === 'ape') hit = S.y < o.top - .35 && !(o.ramp && S.z > o.z);
    if (!hit) continue;
    if (S.scoot > 0 && !(S.shield > 0)) { S.scoot = 0; S.grace = 1.2; o.hit = true; world.remove(o.mesh); o.gone = true; S.shake = .3; sfx('bump'); burst(S.x, .8, S.z, '#c9ccd2', 18, 5, 3); toast('Smart ammaccata, ma sei salva!', 1100); updScoot(); continue; }
    if (S.shield > 0) { S.shield = 0; o.hit = true; world.remove(o.mesh); o.gone = true; S.shake = .3; sfx('bump'); burst(o.lane * LANE, 1, o.z, '#f2b544', 16, 5, 3); toast('Scudo usato!', 900); continue; }
    gameOver(); return;
  }
  // missions
  S.cnt.grapesRun = S.cnt.grapes = S.grapes; S.cnt.distRun = Math.floor(S.dist); S.cnt.scoreRun = Math.floor(S.score);
  S.misT -= dt; if (S.misT <= 0) { S.misT = .25; misCheck(); }
  // hud
  $('score').textContent = Math.floor(S.score);
  $('grapes').textContent = S.grapes;
  $('mult').textContent = 'x' + S.mult;
  const pw = [];
  const bar = (n, v, max) => `<div>${n}<i style="--p:${Math.min(100, v / max * 100).toFixed(0)}%"></i></div>`;
  if (S.shield) pw.push(bar('Scudo caffè', S.shield, S.shieldMax));
  if (S.magnet) pw.push(bar('Calamita', S.magnet, dur('focaccia')));
  if (S.fly > 0) pw.push(bar('Aquilone', S.fly, S.flyMax));
  if (S.x2) pw.push(bar('Punti doppi', S.x2, dur('x2')));
  if (S.spring) pw.push(bar('Scarpe a molla', S.spring, dur('molla')));
  if (S.scoot > 0) pw.push(bar('Smart', S.scoot, S.scootMax));
  if (popGr) { popGr = false; const el = $('grCap'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  const html = pw.join(''); if ($('power').innerHTML !== html) $('power').innerHTML = html;
}

// ---------------- render ----------------
let baseFov = 62;
// speed lines: streaks in camera space that thicken as she gets faster (and on the Smart / kite)
scene.add(camera);
const SPN = 36, spPos = new Float32Array(SPN * 6), spSeed = [];
const spGeo = new T.BufferGeometry(); spGeo.setAttribute('position', new T.BufferAttribute(spPos, 3));
const spMat = new T.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false });
const speedLines = new T.LineSegments(spGeo, spMat); speedLines.frustumCulled = false; camera.add(speedLines);
for (let i = 0; i < SPN; i++) { const a = Math.random() * Math.PI * 2, r = rnd(1.6, 3.2); spSeed.push({ x: Math.cos(a) * r * .75, y: Math.sin(a) * r, z: rnd(-14, -2), l: rnd(.8, 2.2) }); }
function updSpeedLines(dt) {
  const want = mode !== 'play' ? 0 : Math.min(.55, Math.max(0, (S.speed - 15) / 12) + (S.scoot > 0 ? .25 : 0) + (S.fly > 0 ? .3 : 0));
  spMat.opacity += (want - spMat.opacity) * Math.min(1, dt * 4);
  speedLines.visible = spMat.opacity > .01; if (!speedLines.visible) return;
  const v = S.speed * 1.6 * dt;
  spSeed.forEach((q, i) => {
    q.z += v; if (q.z > -1) { q.z = rnd(-16, -10); const a = Math.random() * Math.PI * 2, r = rnd(1.6, 3.2); q.x = Math.cos(a) * r * .75; q.y = Math.sin(a) * r; }
    spPos.set([q.x, q.y, q.z, q.x, q.y, q.z - q.l], i * 6);
  });
  spGeo.attributes.position.needsUpdate = true;
}
function render(t, dt) {
  updSpeedLines(dt);
  const showcase = mode === 'menu' || !$('shop').hidden;
  // hero
  hero.position.set(S.x, S.y, S.z);
  const dxl = S.lane * LANE - S.x;
  hero.rotation.set(0, -dxl * .35, dxl * -.25);
  S.sq *= Math.exp(-dt * 9); const q = S.scoot > 0 && S.roll > 0 ? Math.max(S.sq, .28) : S.sq;
  hero.scale.set(1.05 * (1 + q * .5), 1.05 * (1 - q), 1.05 * (1 + q * .5));
  scootG.visible = S.scoot > 0 && !showcase;
  hero.visible = !(S.grace > 0 && mode === 'play' && Math.floor(t * 12) % 2);
  let pose = 'run';
  if (showcase) pose = 'wave'; else if (mode === 'ko' || mode === 'cont' || mode === 'over') pose = 'ko'; else if (S.fly > 0) pose = 'fly'; else if (S.scoot > 0) pose = 'ride'; else if (S.roll > 0) pose = 'roll'; else if (S.y > S.ground + .05) pose = 'jump';
  poseHero({ pose, phase: S.phase, rollT: S.rollT, koT: S.koT }, dt);
  shieldM.visible = S.shield > 0; shieldM.material.opacity = .18 + Math.sin(t * 6) * .06;
  kiteG.visible = S.fly > 0 && !showcase; if (kiteG.visible) animKite(t);
  shadow.position.set(S.x, S.ground + .02, S.z); shadow.scale.setScalar(1 / (1 + (S.y - S.ground) * .4));
  // gull: flaps just behind Valeria, off to the side so it never hides the road
  const bob = Math.sin(t * 9);
  gull.position.set(S.x + .9 + Math.sin(t * 1.3) * .12, S.y + 2.7 + S.gullUp + bob * .1, S.z + (S.stumbleT > 0 ? -.2 : .25));
  gull.wings[0].rotation.z = bob * .6; gull.wings[1].rotation.z = -bob * .6; gull.wings[0].tip.rotation.z = bob * .5; gull.wings[1].tip.rotation.z = -bob * .5;
  gull.visible = !showcase && S.gullUp < 8.5;
  // powerups spin
  for (const o of objs) if (o.type === 'power') { o.mesh.visible = o.z < S.z + 1.6; o.mesh.rotation.y = t * 2; o.mesh.position.y = o.y + Math.sin(t * 3) * .12; }
  drawGrapes(t);
  // world strips follow the player
  for (const m of strips) m.position.z = S.z + RUNC;
  sky.position.copy(camera.position); setTime(S.dist);
  BENDU.value.x = mode === 'play' ? Math.sin(S.dist * .006) * .00042 * Math.min(1, S.dist / 80) : 0;
  roadTex.offset.y = (-S.z / 4.8) % 1; paveTex.offset.y = (-S.z / 2) % 1; sandTex.offset.y = (-S.z / 2.2) % 1; foamTex.offset.y = (-S.z / 7 + t * .03) % 1; foam.position.x = -7.95 + Math.sin(t * .9) * .16; glitTex.offset.y = (t * .05) % 1; seaTex.offset.y = (-S.z / 9 + t * .02) % 1; seaTex.offset.x = (t * .01) % 1;
  farG.position.set(0, 0, S.z);
  for (const c of clouds) { c.position.x += c.userData.v * dt; if (c.position.x > 170) c.position.x = -170; }
  for (const g of decor) if (g.userData.kind === 'boat') { g.position.y = Math.sin(t * 1.4 + g.userData.ph) * .08; g.rotation.z = Math.sin(t * 1.1 + g.userData.ph) * .06; }
  const fr = showcase ? 1 : mode === 'play' || mode === 'pause' ? S.intro * S.intro * (3 - 2 * S.intro) * (S.th0 > 1 || S.th0 < -1 ? 1 : 0) : Math.min(1, S.koT / 1.1); // light comes round to her face when the camera does
  sunL.position.set(S.x - 6 + fr * 9, 12 - fr * 3, S.z + 2 - fr * 10); sunL.target.position.set(S.x, 0, S.z - 6);
  // camera behind & above; widens a little with speed
  const onRoof = S.y <= S.ground + .05 && S.ground > 1.4;
  const cm = S.fly > 0 ? [2.2, 7.4, 2.9, 10] : S.scoot > 0 ? [2.5, 4.9, 1.55, 9] : S.roll > 0 ? [2.3, 5.0, 1.55, 8] : onRoof ? [3.6, 5.9, 2.2, 9] : [3.1, 5.6, 1.9, 9];
  S.cmH = S.cmH ?? 3.1; S.cmB = S.cmB ?? 5.6; S.cmL = S.cmL ?? 1.9;
  const kk = Math.min(1, dt * 3);
  S.cmH += (cm[0] - S.cmH) * kk; S.cmB += (cm[1] - S.cmB) * kk; S.cmL += (cm[2] - S.cmL) * kk;
  S.camX += (S.x * .75 - S.camX) * Math.min(1, dt * 6);
  S.camY += (S.y * (S.fly > 0 ? 1 : .7) + S.cmH - S.camY) * Math.min(1, dt * 5);
  const sh = S.shake ? (Math.random() - .5) * S.shake * .6 : 0;
  const ease = u => u * u * (3 - 2 * u), lerp = (a, b, u) => a + (b - a) * u;
  const orbit = (th, r, h, lx, ly, lz) => { camera.position.set(S.x + Math.sin(th) * r, h, S.z + Math.cos(th) * r); camera.lookAt(lx, ly, lz); };
  if (showcase) { // slow orbit in front of Valeria (menu), wider in the shop so the sheet does not cover her
    const a = Math.sin(t * .22) * .45 + .25, shop = !wide && !$('shop').hidden, r = shop ? 7.2 : 4.7;
    orbit(Math.PI - a, r, shop ? 1.9 : 1.35, S.x + Math.sin(a) * .6, shop ? -1.25 : .55, S.z);
    S.camX = S.x * .75; S.camY = 3.1;
  } else if (mode === 'ko' || mode === 'cont' || mode === 'over') { // swing round to a close-up of the fall
    const e = ease(Math.min(1, S.koT / 1.1));
    orbit(lerp(0, Math.PI - .55, e), lerp(S.cmB, 3.6, e), lerp(S.camY, S.y + 1.5, e), lerp(S.camX * .85, S.x, e), lerp(S.camY - S.cmL, S.y - .25, e), lerp(S.z - 9, S.z + .4, e));
  } else if (S.intro > 0) { // from the menu view round to behind her
    S.intro = Math.max(0, S.intro - dt / 1.2); const e = ease(1 - S.intro);
    orbit(S.th0 * (1 - e), lerp(4.7, S.cmB, e) - Math.sin(e * Math.PI) * 1.2, lerp(1.35, S.camY, e) + Math.sin(e * Math.PI) * 1.6, lerp(S.x, S.camX * .85, e), lerp(.55, S.camY - S.cmL, e), lerp(S.z, S.z - 9, e));
  } else {
    camera.position.set(S.camX + sh, S.camY + sh, S.z + S.cmB);
    camera.lookAt(S.camX * .85, S.camY - S.cmL, S.z - 9);
  }
  const fov = baseFov + Math.min(7, Math.max(0, S.speed - 9) * .4);
  if (Math.abs(camera.fov - fov) > .05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  // on a wide screen the panels sit on the left, so Valeria moves to the right of the picture
  const vx = !wide ? 0 : showcase ? -.19 : mode === 'ko' || mode === 'cont' || mode === 'over' ? -.19 * fr : 0;
  if (viewX === null || Math.abs(vx - viewX) > .0005) { viewX = viewX === null || mode === 'ko' ? vx : viewX + (vx - viewX) * Math.min(1, dt * 5); const w = canvas.clientWidth, h = canvas.clientHeight; if (wide) camera.setViewOffset(w, h, viewX * w, 0, w, h); else camera.clearViewOffset(); }
  renderer.render(scene, camera);
}

// ---------------- 2D hero portraits for menus ----------------
let menuT = 0;
function portrait(id, o) {
  const el = $(id), c = el.getContext('2d'), w = el.width, h = el.height;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
  c.fillStyle = '#0003'; c.beginPath(); c.ellipse(w / 2, h - 18, w * .22, 14, 0, 0, 7); c.fill();
  c.translate(w / 2, h - 18); H2.drawHero(c, h * .44, o);
}

// ---------------- loop ----------------
let tPrev = 0, qT = 0, qN = 0, quality = 2;
function lowerQuality() {
  quality--;
  if (quality === 1) renderer.setPixelRatio(Math.min(1.3, window.devicePixelRatio || 1));
  if (quality === 0) { renderer.setPixelRatio(1); renderer.shadowMap.enabled = false; sunL.castShadow = false; shadow.material.opacity = .28; scene.traverse(m => { if (m.material) [].concat(m.material).forEach(x => x.needsUpdate = true); }); }
  resize();
}
function frame(tm) {
  const raw = (tm - tPrev) / 1000 || 0, t = tm / 1000, dt = Math.min(.05, raw); tPrev = tm;
  if (mode === 'play' && !document.hidden && raw < .5) { qT += raw; qN++; if (qT > 4) { if (qN / qT < 40 && quality > 0) lowerQuality(); qT = qN = 0; } } else { qT = qN = 0; }
  update(dt, t); bodyUi();
  if ($('bodyScr').hidden) render(t, dt); // the camera screen covers the world
  menuT += dt;
  requestAnimationFrame(frame);
}
resize();
$('load').hidden = true;
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') togglePause(); });
window.claude?.hot?.snapshot?.(() => ({ best, wallet: save.wallet }));
}
