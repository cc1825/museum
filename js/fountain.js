// fountain.js — 야외 정원 소원 분수대: 던진 보석이 물속에서 반짝이고, 소원을 빌면 비둘기가 날아오른다
// 분수대 둘레의 비둘기 5마리: 머리·부리·광택 목·깃털 날개·부채꼬리·두 다리 조형, 고개 까딱이며 짧은 보폭으로 걷기 ·
// 두리번거리기 · 바닥 쪼기 · 가끔 분수대 테두리나 공중으로 날아올랐다 부드럽게 착지하기.
import * as THREE from '../vendor/three.module.js';

const GEM_COLORS = {
  sapphire: ['#3d6fe6', '#8fb4ff'],
  ruby: ['#d63b58', '#ff9db0'],
  emerald: ['#2b9a6b', '#8fe6be'],
  amethyst: ['#8a4fd3', '#d0aaff'],
  topaz: ['#d99a1f', '#ffe08a']
};

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

/* ── 비둘기 조형 도우미 ─────────────────────────────── */
const UNIT_SPHERE = new THREE.SphereGeometry(1, 16, 12);
const UNIT_CONE = new THREE.ConeGeometry(1, 1, 7);
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 7);

// 깃털 (길이 +z, 폭 x, 평면 XZ). v=0 밑동 → v=1 깃털 끝
function featherGeo(len, wid) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(wid * 0.62, len * 0.16, wid * 0.6, len * 0.72, wid * 0.18, len * 0.96);
  s.quadraticCurveTo(0, len * 1.05, -wid * 0.18, len * 0.96);
  s.bezierCurveTo(-wid * 0.6, len * 0.72, -wid * 0.62, len * 0.16, 0, 0);
  const geo = new THREE.ShapeGeometry(s, 8);
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = Math.min(1, Math.max(0, pos.getX(i) / (wid * 0.6) + 0.5));
    uv[i * 2 + 1] = Math.min(1, Math.max(0, pos.getY(i) / len));
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.rotateX(Math.PI / 2);   // +y(길이) → +z, 평면 XZ
  return geo;
}

function hexToRgb(h) {
  const n = parseInt(String(h).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const r = Math.round(A[0] + (B[0] - A[0]) * t), g = Math.round(A[1] + (B[1] - A[1]) * t), bl = Math.round(A[2] + (B[2] - A[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

// 깃털 텍스처: 밑동 색 → 끝 색, 회색 비둘기는 날개에 검은 띠 2줄, 깃가지 결
function featherTex(base, tip, bars) {
  const c = document.createElement('canvas'); c.width = 32; c.height = 64;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 64, 0, 0);
  g.addColorStop(0, base); g.addColorStop(0.62, mixHex(base, tip, 0.58)); g.addColorStop(1, tip);
  x.fillStyle = g; x.fillRect(0, 0, 32, 64);
  if (bars) {
    x.fillStyle = bars;
    [0.5, 0.68].forEach((v) => { const y = 64 * (1 - v); x.globalAlpha = 0.72; x.fillRect(2, y, 28, 4.4); });
    x.globalAlpha = 1;
  }
  x.strokeStyle = 'rgba(0,0,0,.12)'; x.lineWidth = 1;
  for (let i = -3; i <= 3; i++) { x.beginPath(); x.moveTo(16 + i * 4, 60); x.lineTo(16 + i * 7, 4); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 몸통 텍스처: 배 쪽(v=0)은 밝게, 등 쪽(v=1)은 진하게
function bodyTex(top, belly) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 32;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 32, 0, 0);
  g.addColorStop(0, belly); g.addColorStop(0.55, mixHex(belly, top, 0.5)); g.addColorStop(1, top);
  x.fillStyle = g; x.fillRect(0, 0, 16, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 목의 청록·보라·자홍 금속 광택
function neckTex(a, b) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 32;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 32, 0, 0);
  g.addColorStop(0, '#3d9a8c'); g.addColorStop(0.34, a); g.addColorStop(0.62, b); g.addColorStop(0.84, '#9a55c4'); g.addColorStop(1, '#4a4cc0');
  x.fillStyle = g; x.fillRect(0, 0, 16, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const PIGEON_VARIANTS = [
  // 흰 비둘기
  { body: '#f2f4f9', belly: '#ffffff', wingBase: '#f4f6fb', wingTip: '#dde3ee', covert: '#ffffff', bars: null, tail: '#e6eaf2', tailTip: '#cdd4e2', beak: '#e69a86', cere: '#f4ece4', legs: '#d9858b', neckA: '#49c0aa', neckB: '#7d63dc', glow: 0.26 },
  // 연회색 비둘기 (날개에 옅은 띠)
  { body: '#d7dce6', belly: '#f2f4f8', wingBase: '#d2d8e3', wingTip: '#aab4c6', covert: '#e7eaf1', bars: '#7b8498', tail: '#c9d0db', tailTip: '#8a94a8', beak: '#6d6570', cere: '#eef0f4', legs: '#cf8388', neckA: '#43b6a2', neckB: '#7a5ed4', glow: 0.17 },
  // 회색 비둘기 (진한 날개 띠 둘, 청록·보라 목)
  { body: '#8791a7', belly: '#a7b0c3', wingBase: '#7f8aa2', wingTip: '#4f5870', covert: '#9aa4b9', bars: '#2f3647', tail: '#6c7790', tailTip: '#3c4457', beak: '#3a3a42', cere: '#dfe2e8', legs: '#c26c74', neckA: '#2fae95', neckB: '#9648cc', glow: 0.13 }
];

export function createFountainFX(holder, fountainLocal) {
  const fx = new THREE.Group();
  fx.name = 'fountain-fx';
  const fc = fountainLocal && fountainLocal.pos ? fountainLocal.pos : [0, -2.0];
  fx.position.set(fc[0], 0, fc[1]);
  holder.add(fx);
  const waterY = 0.62;
  const gTex = glowTex();
  const gems = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  function addGem(hall, animate = false) {
    const col = GEM_COLORS[hall] || GEM_COLORS.sapphire;
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: col[0], emissive: col[0], emissiveIntensity: 1.35,
      metalness: 0.45, roughness: 0.18, transparent: true, opacity: 0.95
    });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), mat);
    gem.scale.set(0.9, 1.3, 0.9);
    g.add(gem);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25),
      new THREE.MeshBasicMaterial({ map: gTex, color: col[1], transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -0.02;
    g.add(glow);
    // 물 밖으로 크게 솟지 않게 분수 반경 안쪽에 흩어 놓는다
    const a = rnd() * Math.PI * 2, rr = 0.3 + rnd() * 0.95;
    const px = Math.cos(a) * rr, pz = Math.sin(a) * rr;
    g.position.set(px, waterY, pz);
    g.userData = { phase: rnd() * 6.28, baseY: waterY, spin: (rnd() - 0.5) * 1.2, dropAt: animate ? performance.now() : 0 };
    gems.push(g);
    fx.add(g);
    return g;
  }

  function hydrate(fountainGems) {
    while (fx.children.length && fx.children[0].userData && fx.children[0].userData.isFx) fx.remove(fx.children[0]);
    // 기존 보석 메쉬 정리
    for (const g of gems) fx.remove(g);
    gems.length = 0;
    (fountainGems || []).forEach((fg) => addGem(fg.hall, false));
  }

  /* ── 비둘기 조형 ─────────────────────────────────────
     발바닥이 y=0, 부리가 +z 를 향한다. 몸길이 약 0.55, 꼬리까지 0.8. */
  const matCache = new Map();
  function pigeonMats(vi) {
    if (matCache.has(vi)) return matCache.get(vi);
    const v = PIGEON_VARIANTS[vi % PIGEON_VARIANTS.length];
    const lift = Math.round(v.glow * 255);
    const em = new THREE.Color(v.body).lerp(new THREE.Color('#ffffff'), 0.5).multiplyScalar(v.glow);
    const featherMap = featherTex(v.wingBase, v.wingTip, v.bars);
    const covertMap = featherTex(v.covert, v.bars ? v.wingTip : v.wingTip, v.bars);
    const tailMap = featherTex(v.tail, v.tailTip, null);
    const bodyMap = bodyTex(v.body, v.belly);
    const neckMap = neckTex(v.neckA, v.neckB);
    const M = {
      body: new THREE.MeshStandardMaterial({ map: bodyMap, color: '#ffffff', emissive: em, emissiveIntensity: 0.55, roughness: 0.72, metalness: 0.02 }),
      wing: new THREE.MeshStandardMaterial({ map: bodyMap, color: '#ffffff', emissive: em, emissiveIntensity: 0.5, roughness: 0.7, metalness: 0.02 }),
      feather: new THREE.MeshStandardMaterial({ map: featherMap, color: '#ffffff', emissive: em, emissiveIntensity: 0.42, roughness: 0.72, metalness: 0.02, side: THREE.DoubleSide }),
      covert: new THREE.MeshStandardMaterial({ map: covertMap, color: '#ffffff', emissive: em, emissiveIntensity: 0.48, roughness: 0.7, metalness: 0.02, side: THREE.DoubleSide }),
      tail: new THREE.MeshStandardMaterial({ map: tailMap, color: '#ffffff', emissive: em, emissiveIntensity: 0.4, roughness: 0.74, metalness: 0.02, side: THREE.DoubleSide }),
      neck: new THREE.MeshStandardMaterial({ map: neckMap, color: '#ffffff', emissive: new THREE.Color(v.neckB).multiplyScalar(0.22), emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.6 }),
      beak: new THREE.MeshStandardMaterial({ color: v.beak, roughness: 0.5, metalness: 0.05 }),
      cere: new THREE.MeshStandardMaterial({ color: v.cere, roughness: 0.6 }),
      leg: new THREE.MeshStandardMaterial({ color: v.legs, roughness: 0.66, metalness: 0.02, emissive: new THREE.Color(v.legs).multiplyScalar(0.12) }),
      iris: new THREE.MeshStandardMaterial({ color: '#ffa63d', emissive: '#b35e10', emissiveIntensity: 0.85, roughness: 0.25 }),
      pupil: new THREE.MeshStandardMaterial({ color: '#141019', roughness: 0.18, metalness: 0.1 }),
      glint: new THREE.MeshBasicMaterial({ color: '#ffffff' })
    };
    matCache.set(vi, M);
    return M;
  }

  const WING_GEO = [
    featherGeo(0.36, 0.12), featherGeo(0.32, 0.115), featherGeo(0.275, 0.11), featherGeo(0.23, 0.1), featherGeo(0.19, 0.09)
  ];
  const COVERT_GEO = [featherGeo(0.21, 0.115), featherGeo(0.175, 0.105), featherGeo(0.14, 0.095)];
  const TAIL_GEO = featherGeo(0.25, 0.075);

  function buildPigeon(vi) {
    const M = pigeonMats(vi);
    const g = new THREE.Group();
    const bodyPivot = new THREE.Group();   // 쪼기·비행 자세로 몸을 기울이는 축 (다리는 g 아래 고정)
    g.add(bodyPivot);

    // 몸통 (가슴은 앞쪽으로 볼록하게)
    const body = new THREE.Mesh(UNIT_SPHERE, M.body);
    body.scale.set(0.128, 0.122, 0.225); body.position.set(0, 0.205, -0.015);
    bodyPivot.add(body);
    const breast = new THREE.Mesh(UNIT_SPHERE, M.body);
    breast.scale.set(0.112, 0.118, 0.125); breast.position.set(0, 0.19, 0.12);
    bodyPivot.add(breast);

    // 꼬리 (부채꼴 깃 7장)
    const tail = new THREE.Group();
    tail.position.set(0, 0.225, -0.205);
    tail.rotation.x = 0.2;
    for (let i = 0; i < 7; i++) {
      const k = i - 3;
      const tf = new THREE.Mesh(TAIL_GEO, M.tail);
      tf.rotation.y = Math.PI + k * 0.16;            // 뒤(-z) 로 부채꼴
      tf.position.set(0, 0.003 * (3 - Math.abs(k)), 0);
      tf.scale.setScalar(1 - Math.abs(k) * 0.06);
      tail.add(tf);
    }
    bodyPivot.add(tail);

    // 날개 (양쪽): 어깨 덮개 + 긴 첫째깃 5장 + 짧은 덮개깃 3장. fold 1 = 접힘, 0 = 펼침
    const wings = [];
    for (const s of [1, -1]) {
      const wing = new THREE.Group();
      wing.position.set(s * 0.1, 0.255, 0.02);
      const fan = new THREE.Group();
      wing.add(fan);
      for (let i = 0; i < WING_GEO.length; i++) {
        const f = new THREE.Mesh(WING_GEO[i], M.feather);
        f.rotation.y = s * (1.5 + i * 0.16);          // 바깥(+x)에서 뒤쪽으로 부채꼴
        f.position.set(s * 0.016 * i, 0.004 * i, -0.012 * i);
        fan.add(f);
      }
      for (let i = 0; i < COVERT_GEO.length; i++) {
        const f = new THREE.Mesh(COVERT_GEO[i], M.covert);
        f.rotation.y = s * (1.42 + i * 0.21);
        f.position.set(s * (0.014 + 0.012 * i), 0.022 + 0.004 * i, -0.008 * i);
        fan.add(f);
      }
      const shoulder = new THREE.Mesh(UNIT_SPHERE, M.wing);
      shoulder.scale.set(0.052, 0.034, 0.115); shoulder.position.set(s * 0.042, 0.012, -0.05);
      wing.add(shoulder);
      bodyPivot.add(wing);
      wings.push({ wing, fan, side: s });
    }

    // 머리 (목 광택 깃 + 둥근 머리 + 부리 + 혹 + 눈 두 개)
    const headG = new THREE.Group();
    headG.position.set(0, 0.315, 0.145);
    const neck = new THREE.Mesh(UNIT_SPHERE, M.neck);
    neck.scale.set(0.066, 0.086, 0.07); neck.position.set(0, -0.005, 0.008); neck.rotation.x = 0.4;
    headG.add(neck);
    const skull = new THREE.Mesh(UNIT_SPHERE, M.body);
    skull.scale.set(0.08, 0.075, 0.086); skull.position.set(0, 0.068, 0.05);
    headG.add(skull);
    const cere = new THREE.Mesh(UNIT_SPHERE, M.cere);
    cere.scale.set(0.024, 0.02, 0.024); cere.position.set(0, 0.082, 0.116);
    headG.add(cere);
    const beak = new THREE.Mesh(UNIT_CONE, M.beak);
    beak.scale.set(0.024, 0.082, 0.02); beak.rotation.x = Math.PI / 2 + 0.16; beak.position.set(0, 0.066, 0.145);
    headG.add(beak);
    for (const s of [1, -1]) {
      const iris = new THREE.Mesh(UNIT_SPHERE, M.iris);
      iris.scale.setScalar(0.0155); iris.position.set(s * 0.06, 0.082, 0.078);
      headG.add(iris);
      const pupil = new THREE.Mesh(UNIT_SPHERE, M.pupil);
      pupil.scale.setScalar(0.0085); pupil.position.set(s * 0.066, 0.083, 0.088);
      headG.add(pupil);
      const glint = new THREE.Mesh(UNIT_SPHERE, M.glint);
      glint.scale.setScalar(0.003); glint.position.set(s * 0.07, 0.088, 0.094);
      headG.add(glint);
    }
    bodyPivot.add(headG);

    // 두 다리 + 발가락 3개 + 뒷발가락
    const legs = [];
    for (const s of [1, -1]) {
      const leg = new THREE.Group();
      leg.position.set(s * 0.05, 0.11, 0.025);
      const shin = new THREE.Mesh(UNIT_CYL, M.leg);
      shin.scale.set(0.0105, 0.108, 0.0105); shin.position.y = -0.054;
      leg.add(shin);
      const foot = new THREE.Group(); foot.position.y = -0.108;
      for (const a of [-0.42, 0, 0.42]) {
        const toe = new THREE.Mesh(UNIT_CYL, M.leg);
        toe.scale.set(0.0065, 0.052, 0.0065);
        toe.rotation.x = Math.PI / 2; toe.rotation.z = -a * 0.0; toe.rotation.y = a;
        toe.position.set(Math.sin(a) * 0.026, 0.002, Math.cos(a) * 0.026);
        foot.add(toe);
      }
      const backToe = new THREE.Mesh(UNIT_CYL, M.leg);
      backToe.scale.set(0.0055, 0.028, 0.0055); backToe.rotation.x = Math.PI / 2; backToe.position.set(0, 0.002, -0.014);
      foot.add(backToe);
      leg.add(foot);
      g.add(leg);
      legs.push({ leg, foot, side: s });
    }

    return { g, bodyPivot, body, headG, wings, tail, legs, mats: M };
  }

  // ── 소원을 물고 하늘로 날아오르는 흰 비둘기 ─────────────────
  const doveParts = buildPigeon(0);
  const dove = doveParts.g;
  dove.visible = false;
  // 부리에 문 소원 두루마리(빛나는 종이) — 머리를 따라 움직이게 headG 에 붙인다
  const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.15, 8),
    new THREE.MeshStandardMaterial({ color: '#fff3c8', emissive: '#ffd86b', emissiveIntensity: 1.2, roughness: 0.4 }));
  scroll.rotation.z = Math.PI / 2; scroll.position.set(0, 0.052, 0.188);
  doveParts.headG.add(scroll);
  const wishGlow = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8),
    new THREE.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  wishGlow.position.set(0, 0.052, 0.19);
  doveParts.headG.add(wishGlow);
  dove.scale.setScalar(1.5);
  fx.add(dove);

  // ── 분수대 둘레 비둘기 5마리 ──────────────────────────
  const RING_MIN = 2.55, RING_MAX = 4.3;     // 잔디·광장 안, 분수대 밖
  const RIM_R = 1.83, RIM_Y = 0.565;          // 분수대 테두리 위
  const walkers = [];
  const walkerCount = 5;
  const VAR_PICK = [0, 1, 2, 1, 0];           // 흰2 · 연회색2 · 회색1
  let simT = 0;
  for (let i = 0; i < walkerCount; i++) {
    const parts = buildPigeon(VAR_PICK[i % VAR_PICK.length]);
    const sc = 0.72 + (i % 3) * 0.05;
    parts.g.scale.setScalar(sc);
    const ang = (i / walkerCount) * Math.PI * 2 + rnd() * 0.6;
    const rad = 2.95 + rnd() * 1.15;
    const st = {
      g: parts.g, parts, sc, variant: VAR_PICK[i % VAR_PICK.length],
      x: Math.cos(ang) * rad, z: Math.sin(ang) * rad, y: 0,
      heading: rnd() * Math.PI * 2,
      state: 'idle', timer: 0.05 + rnd() * 0.7,
      speed: 0.42 + rnd() * 0.16, curSpeed: 0,
      stepPhase: rnd() * 6.28,
      fold: 1, flapPhase: rnd() * 6.28,
      target: null,
      peckN: 0, peckT: 0, peckDur: 0.3 + rnd() * 0.06,
      lookYaw: 0, lookTarget: 0, lookT: 0,
      tailFlick: 0, tailFlickT: 0.25,
      foldAt: 0.5, headTilt: rnd() * 0.3 - 0.15,
      fly: null,
      nextFlyAt: 5 + rnd() * 13,
      phase: rnd() * 6.28
    };
    parts.g.position.set(st.x, st.y, st.z);
    walkers.push(st);
    fx.add(parts.g);
  }
  // 처음부터 한 바퀴 걷고 있게 한다 (서로 엇갈려 걷도록 시작 시각을 흘터짐)
  walkers.forEach((w, i) => { w.state = 'idle'; w.timer = 0.01; w.peckN = 0; w.nextFlyAt = 8 + ((i * 3.7) % 11); w.x += Math.cos(i * 1.3) * 0.05; w.z += Math.sin(i * 1.3) * 0.05; pickGroundTarget(w); w.curSpeed = w.speed * 0.5; });

  function pickGroundTarget(w) {
    let rad = Math.hypot(w.x, w.z) + (Math.random() - 0.5) * 1.2;
    if (w.state === 'perch' || w.y > 0.1) rad = 2.9 + Math.random() * 1.2;   // 테두리에서 내려올 때는 바깥으로
    rad = Math.max(RING_MIN, Math.min(RING_MAX, rad));
    const curAng = Math.atan2(w.z, w.x);
    const ang = curAng + (Math.random() - 0.5) * 1.7;
    w.target = { x: Math.cos(ang) * rad, z: Math.sin(ang) * rad };
    w.state = 'walk';
  }

  function startFly(w) {
    if (w.fly) return;
    // 한 마리가 날고 있으면 다른 새는 조금 기다린다 (가끔은 같이 날기도)
    if (walkers.some((x) => x !== w && x.fly) && Math.random() < 0.7) { w.nextFlyAt = simT + 3 + Math.random() * 5; return; }
    const onGround = w.y < 0.1;
    const toRim = onGround && Math.random() < 0.55;
    let dest;
    if (toRim) {
      const ang = Math.atan2(w.z, w.x) + (Math.random() - 0.5) * 0.9;
      dest = { x: Math.cos(ang) * RIM_R, z: Math.sin(ang) * RIM_R, y: RIM_Y, type: 'perch', ang };
    } else {
      let rad = Math.hypot(w.x, w.z) + (Math.random() - 0.5) * 1.5;
      rad = Math.max(RING_MIN, Math.min(RING_MAX, rad));
      const ang = Math.atan2(w.z, w.x) + (Math.random() - 0.5) * 1.5;
      dest = { x: Math.cos(ang) * rad, z: Math.sin(ang) * rad, y: 0, type: 'idle', ang };
    }
    const dist = Math.hypot(dest.x - w.x, dest.z - w.z);
    const dur = Math.max(0.85, Math.min(2.2, 0.55 + dist * 0.42));
    const peak = toRim ? 0.4 + Math.random() * 0.25 : 0.45 + Math.random() * 0.7;
    w.fly = { t: 0, dur, x0: w.x, y0: w.y, z0: w.z, x1: dest.x, y1: dest.y, z1: dest.z, peak, dest, bank: (Math.random() > 0.5 ? 1 : -1) * 0.2 };
    w.state = 'fly';
    w.curSpeed = 0;
  }

  function updateWalker(w, dt, t) {
    const P = w.parts;
    let flyAmt = 0;
    if (w.state === 'fly' && w.fly) {
      const f = w.fly;
      f.t += dt;
      const p = Math.min(1, f.t / f.dur);
      const e = p * p * (3 - 2 * p);                    // smoothstep 수평 이동
      w.x = f.x0 + (f.x1 - f.x0) * e;
      w.z = f.z0 + (f.z1 - f.z0) * e;
      w.y = f.y0 + (f.y1 - f.y0) * e + Math.sin(Math.PI * p) * f.peak;   // 포물선 호
      const dx = f.x1 - f.x0, dz = f.z1 - f.z0;
      if (Math.hypot(dx, dz) > 0.01) w.heading = Math.atan2(dx, dz);
      flyAmt = Math.sin(Math.PI * Math.min(1, p * 1.15)) * 0.85 + 0.15;
      if (p >= 1) {
        w.x = f.x1; w.z = f.z1; w.y = f.y1;
        if (f.dest.type === 'perch') {
          w.state = 'perch'; w.timer = 2.0 + Math.random() * 2.6;
          w.nextFlyAt = simT + w.timer;
          w.heading = Math.atan2(-Math.sin(f.dest.ang), Math.cos(f.dest.ang)) + (Math.random() > 0.5 ? 0.35 : -0.35);
        } else {
          w.state = 'idle'; w.timer = 0.1 + Math.random() * 0.3;
          w.nextFlyAt = simT + 11 + Math.random() * 15;
        }
        w.fly = null;
      }
    } else if (w.state === 'walk') {
      if (!w.target) pickGroundTarget(w);
      const dx = w.target.x - w.x, dz = w.target.z - w.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.07) {
        w.state = 'idle'; w.curSpeed = 0;
        w.timer = 0.12 + Math.random() * 0.32;
        w.peckN = Math.random() < 0.32 ? 1 + Math.floor(Math.random() * 2) : 0;
      } else {
        const want = Math.atan2(dx, dz);
        let d = ((want - w.heading + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        w.heading += d * Math.min(1, dt * 6.5);
        w.curSpeed += (w.speed - w.curSpeed) * Math.min(1, dt * 5);
        const step = w.curSpeed * dt;
        w.x += Math.sin(w.heading) * step;
        w.z += Math.cos(w.heading) * step;
        // 분수대·광장 밖으로 벗어나지 않게
        const r = Math.hypot(w.x, w.z);
        if (r < RING_MIN - 0.25 || r > RING_MAX + 0.25) { w.x = Math.cos(Math.atan2(w.z, w.x)) * Math.max(RING_MIN, Math.min(RING_MAX, r)); w.z = Math.sin(Math.atan2(w.z, w.x)) * Math.max(RING_MIN, Math.min(RING_MAX, r)); pickGroundTarget(w); }
        w.stepPhase += step * 38;                        // 짧은 보폭 (약 8cm)
      }
    } else if (w.state === 'idle') {
      w.curSpeed += (0 - w.curSpeed) * Math.min(1, dt * 7);
      w.timer -= dt;
      if (w.timer <= 0) {
        if (w.peckN > 0) { w.state = 'peck'; w.peckT = 0; }
        else if (simT >= w.nextFlyAt) startFly(w);
        else pickGroundTarget(w);
      }
    } else if (w.state === 'peck') {
      w.curSpeed = 0;
      w.peckT += dt;
      const total = w.peckN * w.peckDur + 0.36;
      if (w.peckT >= total) {
        w.peckN = 0; w.state = 'idle'; w.timer = 0.02 + Math.random() * 0.1;
        if (simT >= w.nextFlyAt) w.timer = 0.15;          // 쪼아 먹고 나서 날아오르기도
      }
    } else if (w.state === 'perch') {
      w.curSpeed = 0;
      w.timer -= dt;
      if (w.timer <= 0) startFly(w);
    }

    // ── 날개 접힘/펼침 ──
    const foldTo = (w.state === 'fly') ? 0 : 1;
    w.fold += (foldTo - w.fold) * Math.min(1, dt * (w.state === 'fly' ? 16 : 10));
    if (w.state === 'fly') w.flapPhase += dt * 54;       // 초당 약 8.6번 퍼덕
    const flap = Math.sin(w.flapPhase);
    const zSpread = 0.14 + flap * 0.95;
    const zFold = -1.2;
    // 가끔 날개 다듬기(접은 날개를 살짝 들썩)
    w.tailFlickT -= dt;
    if (w.tailFlickT <= 0 && (w.state === 'idle' || w.state === 'walk')) {
      w.tailFlick = 0.22; w.tailFlickT = 1.6 + Math.random() * 4;
      if (Math.random() < 0.4) w.foldAt = 0.32;          // 접힌 날개 살짝 펴기
    }
    w.tailFlick = Math.max(0, w.tailFlick - dt);
    w.foldAt += (0.5 - w.foldAt) * Math.min(1, dt * 3);
    const shuffle = (w.state !== 'fly') ? Math.max(0, 0.5 - w.foldAt) * 1.4 : 0;
    for (const wg of P.wings) {
      const s = wg.side;
      wg.wing.rotation.z = s * (zSpread * (1 - w.fold) + zFold * w.fold + shuffle);
      wg.fan.rotation.y = s * (0.04 * (1 - w.fold) + 0.96 * w.fold);
    }

    // ── 걷기: 고개 앞뒤 까딱임 · 두 다리 교차 · 몸 살짝 흔들 ──
    const walkAmt = Math.min(1, w.curSpeed / 0.28) * (1 - w.fold * 0);
    const swing = Math.sin(w.stepPhase) * 0.62 * walkAmt;
    P.legs[0].leg.rotation.x = -swing * w.fold + 1.15 * (1 - w.fold);       // 걷기 ↔ 비행 중 다리 접기
    P.legs[1].leg.rotation.x = swing * w.fold + 1.15 * (1 - w.fold);
    P.legs[0].leg.rotation.z = 0.04 * w.fold;
    P.legs[1].leg.rotation.z = -0.04 * w.fold;

    // ── 쪼기 자세 ──
    let peckMix = 0, peckDip = 0;
    if (w.state === 'peck') {
      const total = w.peckN * w.peckDur + 0.36;
      peckMix = Math.min(1, w.peckT / 0.16) * Math.min(1, Math.max(0, (total - w.peckT) / 0.2));
      const c = (w.peckT % w.peckDur) / w.peckDur;
      peckDip = Math.max(0, Math.sin(Math.PI * Math.min(1, c * 1.2)));
    }

    // ── 두리번거리기 ──
    if (w.state === 'idle' || w.state === 'perch') {
      w.lookT -= dt;
      if (w.lookT <= 0) { w.lookTarget = (Math.random() - 0.5) * 1.5; w.lookT = 0.45 + Math.random() * 1.1; }
    } else {
      w.lookTarget = 0;
    }
    w.lookYaw += (w.lookTarget - w.lookYaw) * Math.min(1, dt * 6);

    // ── 몸 자세 ──
    const hop = Math.abs(Math.sin(w.stepPhase)) * 0.007 * walkAmt;      // 짧은 보폭의 통통 튐
    w.g.position.set(w.x, w.y + hop + (w.state === 'fly' ? 0 : 0), w.z);
    w.g.rotation.y = w.heading;
    const flyPitch = flyAmt * (w.fly ? Math.min(0.5, w.fly.peak * 0.45) : 0);
    P.bodyPivot.rotation.x = peckMix * 0.5 - flyPitch * 0.35;
    P.bodyPivot.rotation.z = Math.sin(w.stepPhase) * 0.055 * walkAmt + (w.fly ? w.fly.bank * Math.sin(Math.PI * Math.min(1, w.fly.t / w.fly.dur)) : 0);
    P.bodyPivot.position.y = -peckMix * 0.015 + Math.sin(t * 2.2 + w.phase) * 0.002;

    // 머리: 걷는 동안 한 걸음에 한 번 앞뒤로 까딱 (몸과 반대로 목을 뻗었다 당김)
    const bobZ = Math.cos(w.stepPhase) * 0.03 * walkAmt;
    const bobY = Math.sin(w.stepPhase * 2) * 0.004 * walkAmt;
    P.headG.position.set(0, 0.315 + bobY + peckMix * 0.01, 0.145 + bobZ - peckMix * 0.02);
    P.headG.rotation.y = w.lookYaw * (1 - walkAmt * 0.85) + Math.sin(t * 0.7 + w.phase) * 0.06;
    P.headG.rotation.x = -bobZ * 1.6 + peckMix * (0.62 + peckDip * 0.52) - flyPitch * 0.3 + w.headTilt * (1 - walkAmt) * 0.2;
    P.headG.rotation.z = w.lookYaw * 0.16;

    // 꼬리: 살짝 들었다 내리기 · flick · 비행 중엔 부채 펴기
    P.tail.rotation.x = 0.2 - Math.sin(t * 1.6 + w.phase) * 0.03 - w.tailFlick * 1.4 - (1 - w.fold) * 0.3 + peckMix * 0.25;
    P.tail.scale.x = 1 + (1 - w.fold) * 0.45;
  }

  let flyT = -1;
  let flyStart = 0;
  const flyDur = 6.5;
  const doveState = { flap: 0, prev: new THREE.Vector3(), heading: 0 };
  function dovePos(t) {
    const p = Math.min(1, t / flyDur);
    const e = 1 - Math.pow(1 - p, 2.2);
    const ang = t * 2.4;
    const rad = 0.4 + e * 5.2;
    return new THREE.Vector3(Math.cos(ang) * rad * 0.55, 1.15 + Math.pow(p, 1.25) * 11.5, Math.sin(ang) * rad * 0.55 + e * 1.2);
  }
  function fly() {
    flyT = 0; flyStart = performance.now();
    dove.visible = true;
    const p0 = dovePos(0);
    dove.position.copy(p0);
    dove.rotation.set(0, 0, 0);
    doveState.flap = 0;
    doveState.prev.copy(p0);
    doveState.heading = 0;
  }

  function update(dt, t) {
    simT += dt;
    // 분수대 둘레를 서성이는 비둘기들
    for (const w of walkers) updateWalker(w, dt, t);
    // 서로 너무 붙지 않게 살짝 비켜 주기
    for (let i = 0; i < walkers.length; i++) {
      for (let j = i + 1; j < walkers.length; j++) {
        const a = walkers[i], b = walkers[j];
        if (a.y > 0.1 || b.y > 0.1 || a.state === 'fly' || b.state === 'fly') continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.42) {
          const push = (0.42 - d) * 0.5;
          a.x -= (dx / d) * push; a.z -= (dz / d) * push;
          b.x += (dx / d) * push; b.z += (dz / d) * push;
        }
      }
    }
    // 물속 보석 반짝임
    for (const g of gems) {
      const u = g.userData;
      // 던진 보석은 실제 시간 기준 0.7초 동안 포물선으로 물속에 들어간다
      let fall = 0;
      if (u.dropAt) {
        const el = (performance.now() - u.dropAt) / 1000;
        if (el < 0.7) fall = (1 - el / 0.7) * 1.6;
        else u.dropAt = 0;
      }
      g.position.y = u.baseY + fall * fall * 0.6 + (fall > 0 ? 0 : Math.sin(t * 2.1 + u.phase) * 0.045);
      g.rotation.y += dt * u.spin;
      g.rotation.z = Math.sin(t * 1.5 + u.phase) * 0.18;
      g.children[1].material.opacity = 0.45 + 0.3 * Math.sin(t * 3.2 + u.phase);
    }
    // 비둘기 비행 (프레임 속도와 무관하게 실제 시간 기준)
    if (flyT >= 0) {
      flyT = (performance.now() - flyStart) / 1000;
      const p = Math.min(1, flyT / flyDur);
      const pos = dovePos(flyT);
      dove.position.copy(pos);
      // 진행 방향을 바라보며 날개를 힘차게 퍼덕인다
      const dx = pos.x - doveState.prev.x, dz = pos.z - doveState.prev.z;
      if (Math.hypot(dx, dz) > 0.0005) {
        let want = Math.atan2(dx, dz);
        let d = ((want - doveState.heading + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        doveState.heading += d * Math.min(1, dt * 8 + 0.12);
      }
      doveState.prev.copy(pos);
      dove.rotation.y = doveState.heading;
      dove.rotation.x = -0.34 * Math.max(0, 1 - p * 1.6) + 0.06;
      dove.rotation.z = Math.sin(flyT * 6) * 0.1;
      doveState.flap += dt * 52;
      const flap = Math.sin(doveState.flap);
      for (const wg of doveParts.wings) {
        wg.wing.rotation.z = wg.side * (0.14 + flap * 1.0);
        wg.fan.rotation.y = wg.side * 0.04;
      }
      doveParts.legs[0].leg.rotation.x = 1.15; doveParts.legs[1].leg.rotation.x = 1.15;
      doveParts.tail.rotation.x = -0.1; doveParts.tail.scale.x = 1.45;
      doveParts.headG.rotation.x = -0.15;
      wishGlow.scale.setScalar(0.9 + Math.sin(flyT * 5) * 0.2);
      if (p >= 1) { flyT = -1; dove.visible = false; }
    }
  }

  return {
    group: fx, gems, dove, walkers,
    addGem, hydrate, fly, update, startFly,
    get flying() { return flyT >= 0; },
    get gemCount() { return gems.length; }
  };
}
