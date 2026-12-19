// friend.js — 날아다니는 3D 별빛 날개 친구 (어린이 도슨트)
// 원래 피규어 사진(attachments/2026-12-16/IMG_0161~0164) 기준으로 다시 깎은 모델:
//   · 눈표범/고양이과 얼굴 — 뾰족한 두 귀, 앞으로 나온 주둥이·코·볼, 빛나는 금빛 눈, 이마·가슴·앞발의 흰 초승달
//   · 3D 아티큘레이션 피규어처럼 마디진 몸통 3절
//   · 유연하게 S자로 살랑이는 마디 꼬리 9절 + 부채/물고기 지느러미 모양 꼬리 끝
//   · 2026-12-20: 너무 통통하다는 피드백으로 얼굴(두개골·볼·주둥이)·몸통 3절·다리·꼬리를 날씬한 눈표범 실루엣으로 슬림화.
//     등 윗면 높이(모델 y≈0.40 → 스케일 1.1 에서 0.44m)와 탑승 계약(model.scale·wings[].flap·tail[]·mountTop)은 그대로 유지.
//   · 어깨에 붙은 안쪽 날개 + 꺾여 펼쳐지는 바깥쪽 깃털 날개(2단, 여러 겹 깃털 끝)
//   · 보라(인디고/바이올렛)~마젠타(로즈핑크) 실크/메탈릭 그라데이션 + 온몸의 흰 별·초승달·금빛 점
import * as THREE from '../vendor/three.module.js';

const D2R = Math.PI / 180;
const std = (o) => new THREE.MeshStandardMaterial(o);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ── 텍스처 ─────────────────────────────────────────── */
function silkTex(stops) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 64);
  stops.forEach(([p, col]) => g.addColorStop(p, col));
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  // 3D 프린팅 층무늬 (실크 광택 결)
  x.globalAlpha = 0.10; x.strokeStyle = '#ffffff'; x.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    x.beginPath(); x.moveTo(0, i * 4 + 2);
    x.bezierCurveTo(16, i * 4, 44, i * 4 + 3, 64, i * 4 + 1); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 깃털 텍스처 — v=0 밑동(보라/블루) → v=1 깃털 끝(로즈핑크)
function featherTex(base, mid, tip) {
  const c = document.createElement('canvas'); c.width = 48; c.height = 128;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, base); g.addColorStop(0.52, mid); g.addColorStop(1, tip);
  x.fillStyle = g; x.fillRect(0, 0, 48, 128);
  // 깃가지 결
  x.strokeStyle = 'rgba(255,255,255,.17)'; x.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) {
    const y = 122 - i * 9;
    x.beginPath(); x.moveTo(24, y); x.quadraticCurveTo(11, y - 5, 1, y - 12); x.stroke();
    x.beginPath(); x.moveTo(24, y); x.quadraticCurveTo(37, y - 5, 47, y - 12); x.stroke();
  }
  // 3D 프린팅 층무늬
  x.globalAlpha = 0.10; x.strokeStyle = '#ffffff'; x.lineWidth = 1;
  for (let i = 0; i < 8; i++) {
    x.beginPath(); x.moveTo(0, i * 16 + 6); x.quadraticCurveTo(24, i * 16 + 9, 48, i * 16 + 5); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ── 재질 ───────────────────────────────────────────── */
function silkMat(map, o = {}) {
  return new THREE.MeshPhysicalMaterial({
    map: map || null, color: o.color || '#ffffff',
    metalness: o.metalness ?? 0.32, roughness: o.roughness ?? 0.3,
    clearcoat: o.clearcoat ?? 0.5, clearcoatRoughness: 0.28,
    sheen: o.sheen ?? 0.85, sheenColor: new THREE.Color(o.sheenColor || '#ff8ae2'), sheenRoughness: 0.5,
    emissive: new THREE.Color(o.emissive || '#341b74'), emissiveIntensity: o.emissiveIntensity ?? 0.34,
    side: o.side || THREE.FrontSide
  });
}

// 흰 초승달 (C자 아크). 기본은 XY 평면, +z 가 바깥.
function crescent(mat, r = 0.05, tube = 0.014, arc = 4.3) {
  return new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 22, arc), mat);
}

// 별 모양 (작은 흰 별)
function starGeo(r = 0.03) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.46;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
    if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false });
  geo.center();
  return geo;
}

// 깃털 (길이 +z, 폭 x, 평면 XZ). v=0 밑동 → v=1 끝
function wingFeatherGeo(len, wid) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(wid * 0.42, len * 0.14, wid * 0.66, len * 0.58, wid * 0.46, len * 0.88);
  s.quadraticCurveTo(wid * 0.34, len * 1.02, 0, len * 0.97);
  s.quadraticCurveTo(-wid * 0.34, len * 1.02, -wid * 0.46, len * 0.88);
  s.bezierCurveTo(-wid * 0.66, len * 0.58, -wid * 0.42, len * 0.14, 0, 0);
  const geo = new THREE.ShapeGeometry(s, 10);
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = Math.min(1, Math.max(0, pos.getX(i) / (wid * 0.62) + 0.5));
    uv[i * 2 + 1] = Math.min(1, Math.max(0, pos.getY(i) / len));
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.rotateX(Math.PI / 2);   // +y(길이) → +z, 평면 XZ
  return geo;
}

// 꼬리 끝 부채/물고기 지느러미 (세로로 세운 두 갈래 꼬리지느러미) — 길이 -z
function flukeGeo() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.10, 0.04, 0.21, 0.14, 0.19, 0.34);
  s.bezierCurveTo(0.14, 0.30, 0.06, 0.24, 0, 0.19);
  s.bezierCurveTo(-0.06, 0.24, -0.14, 0.30, -0.19, 0.34);
  s.bezierCurveTo(-0.21, 0.14, -0.10, 0.04, 0, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.028, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 10 });
  geo.center();
  geo.rotateX(-Math.PI / 2);   // 길이 +y → -z, 두께 y
  geo.rotateZ(Math.PI / 2);    // 폭 → 세로(y), 두께 → 옆(x)
  return geo;
}

// 타원체 표면 위의 한 점에 마커(별·초승달)를 바깥을 향하게 올린다 (모델 좌표)
function markOn(mesh, center, radii, dir, lift = 0.006) {
  const d = V3(dir[0], dir[1], dir[2]).normalize();
  const p = V3(center.x + d.x * radii.x, center.y + d.y * radii.y, center.z + d.z * radii.z);
  const n = V3(d.x / radii.x, d.y / radii.y, d.z / radii.z).normalize();
  mesh.position.copy(p).addScaledVector(n, lift);
  mesh.lookAt(p.clone().add(n));
  return mesh;
}

export function createStarFriend(camera) {
  const root = new THREE.Group();
  root.name = 'star-friend';
  camera.add(root);

  const bob = new THREE.Group();     // 상하 흔들림·기울임
  root.add(bob);
  const model = new THREE.Group();
  model.scale.setScalar(0.27);
  bob.add(model);

  /* ── 공용 재질 ─────────────────────────────────────── */
  const bodyTexA = silkTex([[0, '#5e54e6'], [0.42, '#8a50dc'], [1, '#d055b8']]);   // 가슴: 윗면 보라 → 아래 로즈핑크
  const bodyTexB = silkTex([[0, '#8f4fda'], [0.5, '#b84fd0'], [1, '#e05bb8']]);   // 가운데: 핑크 기운
  const bodyTexC = silkTex([[0, '#6f52e2'], [0.5, '#a850d6'], [1, '#d257ba']]);   // 엉덩이
  const headTex = silkTex([[0, '#c852cc'], [0.46, '#a452de'], [1, '#6557e4']]);   // 머리: 윗면 마젠타 → 아래 바이올렛
  const limbTex = silkTex([[0, '#8a50dc'], [0.55, '#b050d4'], [1, '#e05ab6']]);

  const bodyMatA = silkMat(bodyTexA, { metalness: 0.34, roughness: 0.28, sheenColor: '#ff8ae2', emissive: '#30186e', emissiveIntensity: 0.36 });
  const bodyMatB = silkMat(bodyTexB, { metalness: 0.34, roughness: 0.28, sheenColor: '#ff8ae2', emissive: '#3a186e', emissiveIntensity: 0.38 });
  const bodyMatC = silkMat(bodyTexC, { metalness: 0.34, roughness: 0.28, sheenColor: '#ff8ae2', emissive: '#30186e', emissiveIntensity: 0.36 });
  const headMat = silkMat(headTex, { metalness: 0.34, roughness: 0.28, sheenColor: '#ffa0ea', emissive: '#3a1878', emissiveIntensity: 0.38 });
  const limbMat = silkMat(limbTex, { metalness: 0.32, roughness: 0.3, sheenColor: '#ff8ae2', emissive: '#30186e', emissiveIntensity: 0.34 });
  const pinkMat = silkMat(null, { color: '#c65ad8', metalness: 0.36, roughness: 0.28, sheenColor: '#ff9eea', emissive: '#4a1a72', emissiveIntensity: 0.38 });
  const blueMat = silkMat(null, { color: '#5a54e4', metalness: 0.36, roughness: 0.28, sheenColor: '#9f8aff', emissive: '#1e1a66', emissiveIntensity: 0.38 });
  const violetMat = silkMat(null, { color: '#8a4fda', metalness: 0.34, roughness: 0.3, sheenColor: '#d59aff', emissive: '#34186a', emissiveIntensity: 0.36 });
  const grooveMat = silkMat(null, { color: '#4a36b0', metalness: 0.4, roughness: 0.36, sheenColor: '#8f7aff', emissive: '#1a1050', emissiveIntensity: 0.3 });
  const whiteMat = std({ color: '#fcf9ff', emissive: '#c8ccff', emissiveIntensity: 0.55, roughness: 0.38, metalness: 0.05 });
  const goldMat = std({ color: '#ffd24a', emissive: '#cf8f12', emissiveIntensity: 0.85, metalness: 0.55, roughness: 0.3 });
  const darkMat = std({ color: '#221238', roughness: 0.32, metalness: 0.15 });
  const noseMat = std({ color: '#2c1840', roughness: 0.25, metalness: 0.2 });
  const eyeGold = std({ color: '#ffc93a', emissive: '#ff9a1e', emissiveIntensity: 1.05, metalness: 0.35, roughness: 0.18 });
  const eyeDark = std({ color: '#150c20', roughness: 0.12, metalness: 0.25 });
  const glintMat = std({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.1, roughness: 0.2 });
  const innerEarMat = std({ color: '#ffb4e8', emissive: '#a03a90', emissiveIntensity: 0.4, roughness: 0.45 });
  const linerMat = std({ color: '#2a1444', roughness: 0.4, metalness: 0.1 });

  const SPH = new THREE.SphereGeometry(1, 28, 20);

  /* ── 몸통 3절 (볼록하고 마디진 아티큘레이션 피규어) ─────────── */
  // 슬림화(2026-12-20): x 폭을 0.25/0.235/0.195 로 줄이고 z 로 길게 늘인 타원체 — 날씬한 눈표범 몸통.
  //  윗면 높이(0.085+0.315≈0.40)는 예전과 같게 유지해 은서가 타는 등 높이(0.46m)가 변하지 않는다.
  const SEGS = [
    { c: V3(0, 0.085, 0.13), r: 0.25, s: V3(1.0, 1.26, 1.48), mat: bodyMatA },    // 가슴(앞)
    { c: V3(0, 0.09, -0.26), r: 0.235, s: V3(1.0, 1.277, 1.468), mat: bodyMatB }, // 가운데
    { c: V3(0, 0.06, -0.60), r: 0.195, s: V3(1.0, 1.205, 1.538), mat: bodyMatC }  // 엉덩이(뒤)
  ];
  const bodyMeshes = [];
  SEGS.forEach((sg) => {
    const m = new THREE.Mesh(SPH, sg.mat);
    m.scale.set(sg.r * sg.s.x, sg.r * sg.s.y, sg.r * sg.s.z);
    m.position.copy(sg.c);
    model.add(m);
    bodyMeshes.push(m);
  });
  // 절과 절 사이의 마디 홈(고리) — 슬림한 타원 단면에 맞춰 y 로 늘여 입힌다
  [[V3(0, 0.088, -0.10), 0.212, 1.28, 0.021], [V3(0, 0.078, -0.43), 0.208, 1.28, 0.019]].forEach(([p, r, ys, tube]) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 30), grooveMat);
    ring.position.copy(p); ring.scale.set(1.0, ys, 1.0);
    model.add(ring);
  });

  // 몸통 문양: 흰 별·금빛 점·가슴 초승달
  const segRadii = SEGS.map((sg) => V3(sg.r * sg.s.x, sg.r * sg.s.y, sg.r * sg.s.z));
  function segMark(mesh, idx, dir, lift) { return markOn(mesh, SEGS[idx].c, segRadii[idx], dir, lift); }
  const bodyStarGeo = starGeo(0.04);
  const smallStarGeo = starGeo(0.026);
  // 가슴 앞 초승달 (사진: 가슴 가운데 흰 초승달)
  const chestCres = crescent(whiteMat, 0.058, 0.016, 4.3);
  segMark(chestCres, 0, [0.05, -0.42, 0.9], 0.008);
  chestCres.rotateZ(-0.7);
  model.add(chestCres);
  // 몸통 별들
  [[1, [-0.55, 0.55, 0.55], 1], [1, [0.5, 0.62, 0.2], 0], [1, [0.15, 0.82, -0.35], 1], [1, [-0.7, 0.3, -0.25], 0],
   [2, [-0.35, 0.62, 0.35], 1], [2, [0.55, 0.4, 0.45], 0], [2, [0.1, 0.75, -0.35], 0],
   [0, [0.75, 0.1, 0.4], 1], [0, [0.35, 0.66, 0.5], 0]].forEach(([idx, d, big]) => {
    const st = new THREE.Mesh(big ? bodyStarGeo : smallStarGeo, whiteMat);
    segMark(st, idx, d, 0.008);
    model.add(st);
  });
  // 금빛 작은 점들
  [[0, [0.62, -0.25, 0.6]], [0, [-0.5, 0.45, 0.55]], [0, [0.2, -0.6, 0.55]], [1, [0.72, -0.05, 0.32]], [1, [-0.4, 0.1, 0.7]],
   [1, [0.25, 0.2, 0.85]], [2, [0.6, 0.15, 0.35]], [2, [-0.55, 0.1, 0.4]], [2, [0.05, 0.55, -0.6]]].forEach(([idx, d]) => {
    const dot = new THREE.Mesh(SPH, goldMat);
    dot.scale.setScalar(0.022);
    segMark(dot, idx, d, 0.01);
    model.add(dot);
  });

  /* ── 머리 (눈표범/고양이과) ───────────────────────────── */
  const hp = V3(0, 0.20, 0.33);                 // 목 관절(머리 회전축)
  const head = new THREE.Group();
  head.position.copy(hp);
  model.add(head);
  // 슬림한 눈표범 얼굴: 두개골을 가로로 좁히고(0.318→0.238) 세로로 길게, 볼·주둥이·눈·귀도 그 비율에 맞춰 다시 배치.
  const G = V3(0, 0.375, 0.58);                 // 두개골 중심 (모델 좌표)
  const GR = V3(0.218, 0.248, 0.27);            // 두개골 반지름 (갸름한 고양이과 얼굴)
  const H = (x, y, z) => V3(x - hp.x, y - hp.y, z - hp.z);   // 모델 좌표 → 머리 로컬

  const skull = new THREE.Mesh(SPH, headMat);
  skull.scale.copy(GR); skull.position.copy(H(G.x, G.y, G.z));
  head.add(skull);
  // 아래턱·볼 — 위 두개골보다 좁은 타원체로 아래로 갈수록 가벼보이게 (고양이과의 갸름한 턱선)
  const jaw = new THREE.Mesh(SPH, headMat);
  jaw.scale.set(0.125, 0.115, 0.14); jaw.position.copy(H(0, 0.275, 0.60));
  head.add(jaw);
  // 옆뺨 털 (작게 뒤로 — 옆 실루엣이 부풀지 않게)
  for (const s of [-1, 1]) {
    const cheekTuft = new THREE.Mesh(SPH, pinkMat);
    cheekTuft.scale.set(0.036, 0.04, 0.07); cheekTuft.position.copy(H(s * 0.165, 0.275, 0.62));
    head.add(cheekTuft);
  }
  // 주둥이·코·입 (가운데로 모으고 앞으로 길게 — 뾰족한 고양이 주둥이)
  const muzzle = new THREE.Mesh(SPH, headMat);
  muzzle.scale.set(0.086, 0.062, 0.1); muzzle.position.copy(H(0, 0.29, 0.805));
  head.add(muzzle);
  for (const s of [-1, 1]) {
    const pad = new THREE.Mesh(SPH, pinkMat);
    pad.scale.set(0.028, 0.02, 0.024); pad.position.copy(H(s * 0.028, 0.266, 0.858));
    head.add(pad);
    // 고양이 입꼬리 선
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 6, 12, Math.PI), linerMat);
    lip.position.copy(H(s * 0.016, 0.262, 0.884)); lip.rotation.z = Math.PI; lip.rotation.y = -s * 0.25;
    head.add(lip);
  }
  const nose = new THREE.Mesh(SPH, noseMat);
  nose.scale.set(0.032, 0.024, 0.022); nose.position.copy(H(0, 0.316, 0.88));
  head.add(nose);
  // 콧등 (이마에서 코로 내려오는 선)
  const bridge = new THREE.Mesh(SPH, headMat);
  bridge.scale.set(0.036, 0.07, 0.09); bridge.position.copy(H(0, 0.40, 0.775));
  head.add(bridge);

  // 빛나는 금빛 눈 — 고양이과의 가늘고 살짝 올라간 아몬드형 (금빛 홍채 + 세로 동공 + 반짝임 + 눈테)
  const eyeGroups = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.copy(H(s * 0.108, 0.405, 0.80));
    eg.rotation.y = -s * 0.40; eg.rotation.z = s * 0.24;
    const iris = new THREE.Mesh(SPH, eyeGold); iris.scale.set(0.042, 0.038, 0.024);
    eg.add(iris);
    const pupil = new THREE.Mesh(SPH, eyeDark); pupil.scale.set(0.013, 0.03, 0.016); pupil.position.set(0, 0, 0.017);
    eg.add(pupil);
    const glint = new THREE.Mesh(SPH, glintMat); glint.scale.setScalar(0.008); glint.position.set(-s * 0.01, 0.013, 0.03);
    eg.add(glint);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 8, 22), linerMat);
    rim.position.z = 0.002; rim.scale.y = 0.8;
    eg.add(rim);
    head.add(eg);
    eyeGroups.push(eg);
  }
  // 뾰족한 두 귀 (겉: 보라, 안: 분홍)
  const ears = [];
  for (const s of [-1, 1]) {
    const earG = new THREE.Group();
    earG.position.copy(H(s * 0.135, 0.575, 0.47));
    earG.rotation.z = -s * 0.27; earG.rotation.x = -0.08;
    const cone = new THREE.ConeGeometry(1, 1, 16);
    const outer = new THREE.Mesh(cone, blueMat);
    outer.scale.set(0.092, 0.275, 0.062); outer.position.y = 0.132;
    earG.add(outer);
    const inner = new THREE.Mesh(cone, innerEarMat);
    inner.scale.set(0.05, 0.17, 0.03); inner.position.set(0, 0.12, 0.03);
    earG.add(inner);
    head.add(earG);
    ears.push(earG);
  }

  // 이마의 흰 초승달 + 얼굴 별·금빛 점
  const hlMark = (mesh, dir, lift) => { markOn(mesh, G, GR, dir, lift); mesh.position.sub(hp); return mesh; };
  const browCres = crescent(whiteMat, 0.032, 0.01, 4.4);
  hlMark(browCres, [0.02, 0.55, 0.85], 0.009);
  browCres.rotateZ(-0.55);
  head.add(browCres);
  const faceStars = [[[0.8, -0.1, 0.6], 0.026], [[-0.74, 0.18, 0.66], 0.02], [[0.36, 0.6, 0.72], 0.018]];
  faceStars.forEach(([d, r]) => {
    const st = new THREE.Mesh(starGeo(r), whiteMat);
    hlMark(st, d, 0.008);
    head.add(st);
  });
  // 눈썹 위 표범 무늬 점 (금빛) — 작고 촘촘하게 눈 위 아치로만
  [[0.26, 0.5, 0.82], [0.42, 0.42, 0.8], [0.58, 0.3, 0.76], [-0.26, 0.5, 0.82], [-0.42, 0.42, 0.8], [-0.58, 0.3, 0.76],
   [0.74, 0.04, 0.67], [-0.74, 0.04, 0.67], [0.08, 0.72, 0.69], [0.0, 0.72, -0.68]].forEach((d) => {
    const dot = new THREE.Mesh(SPH, goldMat);
    dot.scale.setScalar(0.012);
    hlMark(dot, d, 0.007);
    head.add(dot);
  });

  /* ── 앞발 2개 (흰 초승달 무늬) + 뒷다리 — 슬림화: 얇고 긴 날렵한 다리·작은 발 ─────────────── */
  for (const s of [-1, 1]) {
    // 앞다리: 어깨에서 앞쪽으로 뻗어 바닥을 짚는다
    const sh = V3(s * 0.155, -0.03, 0.28), end = V3(s * 0.175, -0.30, 0.55);
    const dir = end.clone().sub(sh); const len = dir.length(); dir.normalize();
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, len - 0.05, 6, 14), limbMat);
    leg.position.copy(sh).add(end).multiplyScalar(0.5);
    leg.quaternion.setFromUnitVectors(V3(0, 1, 0), dir);
    model.add(leg);
    // 발 (앞코 쪽 세 개 발가락)
    const paw = new THREE.Mesh(SPH, limbMat);
    paw.scale.set(0.08, 0.05, 0.11); paw.position.set(s * 0.18, -0.36, 0.61);
    model.add(paw);
    for (let t = -1; t <= 1; t++) {
      const toe = new THREE.Mesh(SPH, pinkMat);
      toe.scale.set(0.029, 0.031, 0.039); toe.position.set(s * 0.18 + t * 0.043, -0.385, 0.70);
      model.add(toe);
    }
    // 발등의 흰 초승달
    const pm = crescent(whiteMat, 0.03, 0.009, 4.2);
    pm.position.set(s * 0.18, -0.325, 0.63);
    pm.lookAt(pm.position.clone().add(V3(0, 0.95, 0.32)));
    pm.rotateZ(s * 0.7);
    model.add(pm);
    // 뒷다리 (엉덩이 옆에 접힌 넓적다리 + 작은 뒷발)
    const thigh = new THREE.Mesh(SPH, limbMat);
    thigh.scale.set(0.085, 0.125, 0.165); thigh.position.set(s * 0.18, -0.12, -0.55);
    model.add(thigh);
    const hpaw = new THREE.Mesh(SPH, limbMat);
    hpaw.scale.set(0.066, 0.044, 0.098); hpaw.position.set(s * 0.20, -0.29, -0.41);
    model.add(hpaw);
    for (let t = -1; t <= 1; t++) {
      const toe = new THREE.Mesh(SPH, pinkMat);
      toe.scale.set(0.026, 0.026, 0.035); toe.position.set(s * 0.20 + t * 0.037, -0.312, -0.335);
      model.add(toe);
    }
  }

  /* ── 2단 깃털 날개: 어깨의 안쪽 날개 + 꺾여 펼쳐지는 바깥쪽 날개 ── */
  const wBase = '#5450e4', wMid = '#9250da', wTip = '#ee5cb4';
  const featherMapLong = featherTex(wBase, wMid, wTip);
  const featherMapShort = featherTex('#6a52e0', '#b550d2', '#ff6cc0');
  const wingLongMat = silkMat(featherMapLong, { metalness: 0.3, roughness: 0.34, sheen: 0.85, emissive: '#341766', emissiveIntensity: 0.36, side: THREE.DoubleSide });
  const wingShortMat = silkMat(featherMapShort, { metalness: 0.3, roughness: 0.34, sheen: 0.85, emissive: '#3a1868', emissiveIntensity: 0.38, side: THREE.DoubleSide });

  const innerLen = [0.40, 0.44, 0.42, 0.36, 0.30], innerWid = [0.20, 0.22, 0.22, 0.2, 0.17];
  const innerGeos = innerLen.map((l, i) => wingFeatherGeo(l, innerWid[i]));
  const outerLen = [0.58, 0.62, 0.60, 0.54, 0.46, 0.38], outerWid = [0.22, 0.24, 0.24, 0.22, 0.2, 0.18];
  const outerGeos = outerLen.map((l, i) => wingFeatherGeo(l, outerWid[i]));
  const covLen = [0.34, 0.36, 0.32, 0.26], covWid = [0.2, 0.21, 0.19, 0.17];
  const covGeos = covLen.map((l, i) => wingFeatherGeo(l, covWid[i]));

  const wings = [];
  for (const s of [1, -1]) {
    const wg = new THREE.Group();                 // 어깨 (슬림해진 몸통 폭에 맞춰 안쪽으로)
    wg.position.set(s * 0.205, 0.17, 0.03);
    const flap = new THREE.Group();               // 팔랑임 회전축
    wg.add(flap);
    const tilt = new THREE.Group();               // 날개 면을 앞·위로 기울여 카메라에서도 부채꼴 깃이 보이게
    tilt.rotation.x = 0.52;
    flap.add(tilt);

    // 1) 안쪽 날개 — 어깨에 붙어 뒤로 부채꼴
    for (let i = 0; i < innerGeos.length; i++) {
      const f = new THREE.Mesh(innerGeos[i], i % 2 ? wingLongMat : wingShortMat);
      f.rotation.y = s * (1.02 + i * 0.29);       // 58° ~ 125°
      f.position.set(s * 0.035 * i, 0.006 * i, -0.025 * i);
      tilt.add(f);
    }
    // 2) 바깥쪽 날개 — 안쪽 날개 끝 관절에서 꺾여 펼쳐지는 큰 부채 + 덮개 깃 한 겹
    const outer = new THREE.Group();
    outer.position.set(s * 0.235, 0.012, -0.055);
    for (let i = 0; i < outerGeos.length; i++) {
      const f = new THREE.Mesh(outerGeos[i], i % 2 ? wingShortMat : wingLongMat);
      f.rotation.y = s * (1.10 + i * 0.20);       // 63° ~ 120°
      f.position.set(s * 0.042 * i, 0.006 * i, -0.022 * i);
      outer.add(f);
    }
    for (let i = 0; i < covGeos.length; i++) {
      const f = new THREE.Mesh(covGeos[i], wingShortMat);
      f.rotation.y = s * (0.98 + i * 0.24);
      f.position.set(s * (0.03 + 0.045 * i), 0.03 + 0.006 * i, -0.03 * i);
      outer.add(f);
    }
    tilt.add(outer);
    // 어깨 덮개 (둥근 견갑)
    const shoulderPad = new THREE.Mesh(SPH, violetMat);
    shoulderPad.scale.set(0.085, 0.078, 0.135); shoulderPad.position.set(s * 0.045, 0.03, -0.03);
    flap.add(shoulderPad);
    // 날개 위의 흰 별 장식
    const wstar = new THREE.Mesh(starGeo(0.045), whiteMat);
    wstar.position.set(s * 0.42, 0.05, -0.10); wstar.rotation.x = -Math.PI / 2 + 0.35;
    outer.add(wstar);
    const wdot = new THREE.Mesh(SPH, goldMat);
    wdot.scale.setScalar(0.024); wdot.position.set(s * 0.3, 0.05, -0.03);
    outer.add(wdot);

    model.add(wg);
    wings.push({ wg, flap, outer, tilt, side: s });
  }

  /* ── 마디 꼬리 9절 + 부채꼴 꼬리 끝 ─────────────────── */
  const tailRoot = new THREE.Group();
  tailRoot.position.set(0, 0.06, -0.85);
  model.add(tailRoot);
  const tailMats = [bodyMatB, bodyMatC, violetMat];
  const segs = [];
  // 슬림해진 꼬리: 굵기를 줄이고(0.155→0.125) 마디 간격을 살짝 늘려 길고 가는 눈표범 꼬리로
  const tailR = [0.125, 0.118, 0.111, 0.104, 0.097, 0.09, 0.084, 0.078, 0.072];
  const N = tailR.length;
  let parent = tailRoot;
  for (let i = 0; i < N; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, 0, i === 0 ? 0 : -(tailR[i - 1] * 0.5 + tailR[i] * 0.5) * 1.06);
    const r = tailR[i];
    const bead = new THREE.Mesh(SPH, tailMats[i % tailMats.length]);
    bead.scale.set(r, r * 0.94, r * 0.5);
    seg.add(bead);
    // 마디 홈 고리 (3D 프린팅 마디 느낌)
    const groove = new THREE.Mesh(new THREE.TorusGeometry(r * 0.86, r * 0.11, 6, 20), grooveMat);
    groove.position.z = r * 0.26;
    seg.add(groove);
    // 흰 별·금빛 점
    if (i % 3 === 1) {
      const st = new THREE.Mesh(starGeo(r * 0.42), whiteMat);
      st.position.set(r * 0.45 * (i % 2 ? 1 : -1), r * 0.82, 0); st.rotation.x = -0.5; st.rotation.y = 0.3;
      seg.add(st);
    } else if (i % 3 === 2) {
      const dot = new THREE.Mesh(SPH, goldMat);
      dot.scale.setScalar(r * 0.2); dot.position.set(-r * 0.5, r * 0.78, 0.02);
      seg.add(dot);
    } else if (i === 0) {
      const st = new THREE.Mesh(starGeo(r * 0.5), whiteMat);
      st.position.set(0, r * 0.86, 0.02); st.rotation.x = -0.4;
      seg.add(st);
    }
    // 양옆 금빛 점
    if (i < N - 1) {
      const dot2 = new THREE.Mesh(SPH, goldMat);
      dot2.scale.setScalar(r * 0.16); dot2.position.set(r * 0.72, r * 0.45, 0.0);
      seg.add(dot2);
    }
    parent.add(seg);
    parent = seg;
    segs.push(seg);
  }
  // 꼬리 끝 부채/물고기 지느러미
  const fluke = new THREE.Mesh(flukeGeo(), silkMat(null, { color: '#e058c0', metalness: 0.32, roughness: 0.3, sheenColor: '#ffb0f0', emissive: '#5a1a6a', emissiveIntensity: 0.42 }));
  fluke.scale.setScalar(0.82);
  fluke.position.set(0, 0.02, -(tailR[N - 1] * 0.5) - 0.115);
  parent.add(fluke);
  // 꼬리 끝의 작은 흰 별
  const tipStar = new THREE.Mesh(starGeo(0.028), whiteMat);
  tipStar.position.set(0, 0.02, 0.12); tipStar.rotation.x = -0.3;
  parent.add(tipStar);

  /* ── 주변 반짝이 ───────────────────────────────────── */
  const sparkles = [];
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Mesh(starGeo(0.035), goldMat);
    sp.position.set([-0.5, 0.55, 0.08][i], [0.5, 0.62, 0.72][i], [-0.3, -0.05, -0.82][i]);
    model.add(sp);
    sparkles.push(sp);
  }

  /* ── 상태 ──────────────────────────────────────────── */
  let enabled = true;
  let time = 0;
  let celebrateT = 0;
  let moveMix = 0;
  const pos = new THREE.Vector3(0.8, 0.45, -1.35);
  let sayText = '';
  let sayUntil = 0;
  const bubble = document.getElementById('friend-bubble');
  const tmpV = new THREE.Vector3();

  // ── 탑승(탈것) 모드 ─────────────────────────────────
  const scene = camera.parent || camera;
  let mounted = false;
  let mountScale = 1.1;
  let mountPose = { x: 0, y: 0, z: 0, yaw: 0, roll: 0, pitch: 0 };
  let blendT = 1;
  const blendFrom = new THREE.Vector3();
  let yawFrom = 0;

  function setMounted(on) {
    const want = !!on;
    if (want === mounted) return;
    if (want) {
      camera.updateMatrixWorld(true);
      root.updateMatrixWorld(true);
      root.getWorldPosition(blendFrom);
      yawFrom = root.rotation.y;
      blendT = 0;
      mounted = true;
      if (scene && scene !== camera) scene.attach(root);
    } else {
      mounted = false;
      if (camera) camera.attach(root);
      pos.set(0.8, 0.45, -1.35);
      root.rotation.set(0.06, -0.42, 0);
      root.position.copy(pos);
      model.scale.setScalar(0.27);
      blendT = 1;
    }
  }

  function setMountPose(p) {
    if (!p) return;
    mountPose.x = p.x; mountPose.y = p.y; mountPose.z = p.z;
    mountPose.yaw = p.yaw || 0;
    mountPose.roll = p.roll || 0;
    mountPose.pitch = p.pitch || 0;
  }

  function say(text, ms = 5200) {
    if (!enabled || !text) return;
    sayText = text;
    sayUntil = performance.now() + ms;
    if (bubble) {
      bubble.textContent = text;
      bubble.classList.remove('hidden');
      bubble.classList.add('show');
    }
  }
  function celebrate(msg) {
    celebrateT = 1.25;
    say(msg || '와! 정답이야! 💎 보석을 얻었어!', 3600);
  }
  function setEnabled(v) {
    enabled = !!v;
    root.visible = enabled;
    if (bubble) bubble.classList.toggle('hidden', !enabled);
  }

  function update(dt, camera, isMoving) {
    if (!enabled) { if (bubble) bubble.classList.add('hidden'); return; }
    time += dt;
    moveMix += ((isMoving ? 1 : 0) - moveMix) * Math.min(1, dt * 5);

    const narrow = window.innerWidth <= 768 || camera.aspect < 0.72;
    const mapHidden = document.body.classList.contains('map-hidden');

    if (mounted) {
      // ── 탑승: 은서를 태우고 월드 좌표를 따라간다 ──
      blendT = Math.min(1, blendT + dt * 3.0);
      const e = 1 - Math.pow(1 - blendT, 3);
      const px = mountPose.x, py = mountPose.y, pz = mountPose.z;
      root.position.set(
        blendFrom.x + (px - blendFrom.x) * e,
        blendFrom.y + (py - blendFrom.y) * e,
        blendFrom.z + (pz - blendFrom.z) * e
      );
      const wantYaw = mountPose.yaw + Math.PI;          // 모델의 얼굴은 로컬 +z
      let d = ((wantYaw - yawFrom + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      root.rotation.y = yawFrom + d * e;
      root.rotation.x = mountPose.pitch * 0.5;
      root.rotation.z = mountPose.roll;
      const cs = model.scale.x + (mountScale - model.scale.x) * Math.min(1, dt * 3.2);
      model.scale.setScalar(cs);
    } else {
      // 카메라 시야 기준 위치 (줌 FOV 에도 맞춘다)
      const dist = 1.4;
      const halfH = Math.tan(camera.fov * D2R / 2) * dist;
      const halfW = halfH * Math.max(0.5, camera.aspect);
      const ndcX = narrow ? (mapHidden ? 0.52 : 0.50) : 0.47;
      const ndcY = narrow ? (mapHidden ? 0.18 : 0.02) : 0.36;
      const tx = halfW * ndcX + Math.sin(time * 0.8) * (narrow ? 0.01 : 0.025);
      const ty = halfH * ndcY + Math.sin(time * 1.9) * (narrow ? 0.016 : 0.035) + moveMix * 0.02;
      const tz = -dist;
      const k = 1 - Math.exp(-dt * 6);
      pos.x += (tx - pos.x) * k;
      pos.y += (ty - pos.y) * k;
      pos.z += (tz - pos.z) * k;
      root.position.copy(pos);
      const scTo = narrow ? (mapHidden ? 0.105 : 0.09) : 0.27;
      const cs = model.scale.x + (scTo - model.scale.x) * Math.min(1, dt * 6);
      model.scale.setScalar(cs);
      root.rotation.y = -0.42 + Math.sin(time * 0.6) * 0.14 + moveMix * 0.06;
      root.rotation.x = 0.06 + Math.sin(time * 1.1) * 0.03;
      root.rotation.z = Math.sin(time * 0.9) * 0.05;
    }

    // 팔랑이는 날개 (탑승 중에는 힘차게 크게) — 바깥쪽 날개는 살짝 늦게 따라 퍼덕인다
    const flapAmp = mounted ? 0.55 : 0.42 + moveMix * 0.14;
    const flap = Math.sin(time * (mounted ? 11.5 : (7.5 + moveMix * 2.5))) * flapAmp;
    const flapLag = Math.sin(time * (mounted ? 11.5 : (7.5 + moveMix * 2.5)) - 0.7) * flapAmp;
    for (const w of wings) {
      w.flap.rotation.z = w.side * (0.12 + flap * 0.55);
      w.flap.rotation.y = w.side * -0.1;
      w.outer.rotation.z = w.side * (flapLag * 0.22);
      w.outer.rotation.y = w.side * (0.04 + flapLag * 0.1);
      w.tilt.rotation.x = 0.5 + flapLag * 0.1;
    }

    // 살랑살랑 마디 꼬리 — 뿌리부터 끝까지 파도처럼 (S자)
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      const amp = 0.09 + i * 0.03;
      seg.rotation.y = Math.sin(time * 3.4 - i * 0.7) * amp;
      seg.rotation.x = Math.sin(time * 2.1 - i * 0.5) * amp * 0.35 - 0.03;
      seg.rotation.z = Math.cos(time * 2.6 - i * 0.6) * amp * 0.3;
    }

    // 고개 갸웃·둘러보기 + 가끔 깜빡임 + 귀 씰룩
    head.rotation.y = Math.sin(time * 0.85) * 0.13 + moveMix * 0.04;
    head.rotation.x = Math.sin(time * 1.35) * 0.045;
    head.rotation.z = Math.sin(time * 0.6) * 0.045;
    const blinkPh = (time + 1.2) % 3.9;
    const blink = blinkPh < 0.13 ? Math.sin(blinkPh / 0.13 * Math.PI) : 0;
    for (const eg of eyeGroups) eg.scale.y = 1 - blink * 0.88;
    ears[0].rotation.z = 0.27 + Math.sin(time * 2.2) * 0.025;
    ears[1].rotation.z = -0.27 - Math.sin(time * 2.2 + 0.4) * 0.025;

    // 둥실둥실 + 축하 점프
    let jump = 0, spin = 0;
    if (celebrateT > 0) {
      celebrateT = Math.max(0, celebrateT - dt);
      const ct = 1.25 - celebrateT;
      jump = Math.abs(Math.sin(ct * 9)) * 0.09;
      spin = Math.sin(ct * 7) * 0.35;
      model.rotation.y = spin;
    } else {
      model.rotation.y += (0 - model.rotation.y) * Math.min(1, dt * 6);
    }
    bob.position.y = Math.sin(time * 1.7) * 0.035 + jump;
    bob.rotation.z = Math.sin(time * 1.3) * 0.06 - spin * 0.25;

    // 반짝이 회전
    for (let i = 0; i < sparkles.length; i++) {
      const sp = sparkles[i];
      sp.rotation.y += dt * 1.8;
      sp.position.y = [0.5, 0.62, 0.74][i] + Math.sin(time * 2 + i) * 0.07;
    }

    // 말풍선 위치 (친구의 화면 좌표 위)
    if (bubble && !bubble.classList.contains('hidden')) {
      if (performance.now() > sayUntil) {
        bubble.classList.remove('show');
        bubble.classList.add('hidden');
      } else {
        camera.updateMatrixWorld(true);
        if (mounted) root.getWorldPosition(tmpV);
        else { tmpV.copy(pos); camera.localToWorld(tmpV); }
        tmpV.project(camera);
        const sx = (tmpV.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
        const narrowB = window.innerWidth <= 768;
        const halfBubble = narrowB ? Math.min(125, window.innerWidth * 0.3) : 150;
        const bx = Math.max(halfBubble, Math.min(window.innerWidth - halfBubble, sx - (narrowB ? 20 : 30)));
        const bh = bubble.offsetHeight || 54;
        const radius = narrowB ? (document.body.classList.contains('map-hidden') ? 72 : 58) : 118;
        const by = Math.max(narrowB ? 200 : 96, sy - radius - bh);
        bubble.style.left = `${Math.round(bx)}px`;
        bubble.style.top = `${Math.round(by)}px`;
      }
    }
  }

  setEnabled(true);
  return {
    root, model, head, wings, tail: segs, bubble, fluke, body: bodyMeshes,
    backTop: 0.40,                      // 모델 좌표 등 윗면 높이(탑승 좌석 계약: 0.40×1.1≈0.44m)
    update, say, celebrate, setEnabled,
    setMounted, setMountPose,
    set mountScale(v) { mountScale = v; },
    get mountScale() { return mountScale; },
    get mounted() { return mounted; },
    get enabled() { return enabled; },
    get saying() { return sayText && performance.now() < sayUntil; },
    get screenPos() {
      camera.updateMatrixWorld(true);
      tmpV.copy(pos); camera.localToWorld(tmpV); tmpV.project(camera);
      return { x: (tmpV.x * 0.5 + 0.5) * window.innerWidth, y: (-tmpV.y * 0.5 + 0.5) * window.innerHeight };
    },
    get screenRect() {
      camera.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const xs = [], ys = [];
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        tmpV.set(x, y, z).project(camera);
        xs.push((tmpV.x * 0.5 + 0.5) * window.innerWidth);
        ys.push((-tmpV.y * 0.5 + 0.5) * window.innerHeight);
      }
      const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
      return { left: Math.round(left), right: Math.round(right), top: Math.round(top), bottom: Math.round(bottom),
        w: Math.round(right - left), h: Math.round(bottom - top) };
    }
  };
}
