// builders.js — 로툰다 · 5개 컨셉 룸 · 야외 정원을 로컬 좌표로 짓는다.
import * as THREE from '../vendor/three.module.js';
import { TEX } from './textures.js';
import { slotCorners, slotTransform, worldToLocal, localToWorld } from './geometry.js';
import { buildSecretDoor, buildDoubleGlassDoors, SECRET_DOOR_W, SECRET_DOOR_H } from './doors.js';

const D2R = Math.PI / 180;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// 미술관 큐레이션 기준: 액자 아랫변을 눈높이(HANG_BOTTOM)에 맞춰 건다.
// 층고가 10~11m 로 높아도 그림이 벽 가운데로 떠오르지 않게, 벽 높이 비율(v)이 아니라
// 사람 눈높이를 기준으로 삼는다. 데이터에서 v 를 0.5 가 아니게 준 작품만 비율을 그대로 쓴다.
const HANG_BOTTOM = 1.45;
export function hangHeight(H, h, v) {
  const byEye = HANG_BOTTOM + h / 2;
  const want = (v != null && Math.abs(v - 0.5) > 1e-6) ? v * H : byEye;
  const lo = h / 2 + 0.35;                 // 바닥에서 최소 35cm
  const hi = H - 0.45 - h / 2;             // 천장 몰딩 아래로
  return Math.min(hi, Math.max(lo, want));
}
const CORRIDOR_W = 4.6;
const CORRIDOR_H = 5.0;
const DOOR_W = 4.6;
const DOOR_H = 4.6;

/* ── 공용 재질 ─────────────────────────────────────────────── */
export function createMaterials() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const frames = {
    gold: std({ color: '#c9a558', metalness: 0.7, roughness: 0.38 }),
    dark: std({ color: '#3a2b20', metalness: 0.15, roughness: 0.55 }),
    thin: std({ color: '#1d1d1d', roughness: 0.7 }),
    white: std({ color: '#f2f2ef', roughness: 0.65 }),
    woodRod: std({ color: '#4a3826', roughness: 0.6 })
  };
  return {
    frames,
    stone: std({ color: '#cfc6b4', roughness: 0.85 }),
    wood: std({ color: '#8a6240', roughness: 0.65 }),
    woodDark: std({ color: '#5a3f29', roughness: 0.7 }),
    metal: std({ color: '#2c2f33', metalness: 0.8, roughness: 0.4 }),
    bronze: std({ color: '#6f5a3a', metalness: 0.85, roughness: 0.38 }),
    glass: new THREE.MeshStandardMaterial({
      color: '#cfe6ee', transparent: true, opacity: 0.10, roughness: 0.08,
      metalness: 0.0, side: THREE.DoubleSide, depthWrite: false
    }),
    black: std({ color: '#17181a', roughness: 0.7 }),
    cloth: std({ color: '#e8e2d4', roughness: 0.9 })
  };
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(UNIT_BOX, mat);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  return mesh;
}
function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 20) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  mesh.position.set(x, y, z);
  return mesh;
}

// 접지 그림자
let _blobTex = null;
export function blobShadow(radius = 1, opacity = 0.34) {
  if (!_blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.55, 'rgba(0,0,0,0.32)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    _blobTex = new THREE.CanvasTexture(c);
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: _blobTex, transparent: true, opacity, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.015;
  return mesh;
}

function signTexture(text, sub = '', o = {}) {
  const w = o.w || 512, h = o.h || 160;
  const bg = o.bg || '#22262b', fg = o.fg || '#f0e8d8', border = o.border || 'rgba(255,255,255,0.25)';
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  x.strokeStyle = border; x.lineWidth = 3; x.strokeRect(10, 10, w - 20, h - 20);
  x.fillStyle = fg; x.textAlign = 'center';
  x.font = `600 ${Math.round(h * 0.27)}px "Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif`;
  x.fillText(text, w / 2, h * 0.5);
  if (sub) {
    x.fillStyle = fg; x.globalAlpha = 0.6;
    x.font = `400 ${Math.round(h * 0.14)}px system-ui,sans-serif`;
    x.fillText(sub, w / 2, h * 0.76);
    x.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 벽에 붙는 명판 (plane 1장)
function signPlane(text, sub, wM = 2.0, hM = 0.62, y = 1.5) {
  const mat = new THREE.MeshBasicMaterial({ map: signTexture(text, sub), toneMapped: false });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(wM, hM), mat);
  plane.position.y = y;
  return plane;
}

/* ── 액자 ─────────────────────────────────────────────────── */
function frameRingGeo(w, h, t, d) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 - t, -h / 2 - t); shape.lineTo(w / 2 + t, -h / 2 - t);
  shape.lineTo(w / 2 + t, h / 2 + t); shape.lineTo(-w / 2 - t, h / 2 + t); shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-w / 2, -h / 2); hole.lineTo(w / 2, -h / 2);
  hole.lineTo(w / 2, h / 2); hole.lineTo(-w / 2, h / 2); hole.closePath();
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 1 });
  geo.translate(0, 0, -d / 2);
  return geo;
}

let _sharedPlaceholder = null;
export function buildArtworkFrame(art, style, heightM, mats) {
  const ratio = art.ratio || 0.8;
  const group = new THREE.Group();
  // 모든 액자가 같은 플레이스홀더 텍스처 하나를 공유한다 (50점 텍스처 메모리 절약)
  // 어두운 '명화' 카드 대신 밝은 갤러리 카드 — 잠긐 불러오는 동안에도 깨진 액자처럼 보이지 않게
  if (!_sharedPlaceholder) _sharedPlaceholder = TEX.labelCard('그림 거는 중', '잠시만요', '#efe7d8', '이야기 미술관');
  const placeholderColor = new THREE.Color('#ffffff');
  const planeMat = new THREE.MeshStandardMaterial({
    map: _sharedPlaceholder,
    color: placeholderColor.clone(),
    roughness: 0.92, metalness: 0.0
  });
  const plane = new THREE.Mesh(UNIT_PLANE, planeMat);
  plane.position.z = 0.004;
  group.add(plane);

  const parts = new THREE.Group();
  group.add(parts);
  let currentH = heightM;

  const build = (h) => {
    const w = h * ratio;
    plane.scale.set(w, h, 1);
    // 이전 프레임 기하 정리
    while (parts.children.length) {
      const c = parts.children.pop();
      if (c.geometry && c.geometry !== UNIT_PLANE && c.geometry !== UNIT_BOX) c.geometry.dispose();
    }
    if (style === 'scroll') {
      const mount = new THREE.Mesh(UNIT_PLANE, mats.cloth);
      mount.scale.set(w * 1.3, h * 1.14, 1);
      mount.position.z = -0.014;
      parts.add(mount);
      const rodTop = cyl(0.032, 0.032, w * 1.4, mats.frames.woodRod, 0, h * 0.57, 0.03, 10);
      rodTop.rotation.z = Math.PI / 2;
      const rodBot = cyl(0.042, 0.042, w * 1.4, mats.frames.woodRod, 0, -h * 0.57, 0.03, 10);
      rodBot.rotation.z = Math.PI / 2;
      parts.add(rodTop, rodBot);
    } else {
      const fm = mats.frames[style] || mats.frames.gold;
      const t = style === 'thin' ? 0.028 : 0.06;
      const d = style === 'thin' ? 0.04 : 0.08;
      // 4개의 막대 대신 사각 테두리 하나(ExtrudeGeometry with hole) → draw call 감소
      const ring = new THREE.Mesh(frameRingGeo(w, h, t, d), fm);
      ring.position.z = d / 2;
      parts.add(ring);
    }
  };
  build(heightM);

  group.userData = {
    kind: 'artwork',
    artId: art.id,
    title: art.title,
    plane,
    planeMat,
    placeholder: planeMat.map,
    placeholderColor,
    setSize: (h) => { currentH = h; build(h); },
    // 실제 명화 텍스처가 들어오면 색을 흰색으로 되돌려 원래 색 그대로 보이게 한다
    setTexture(tex) { planeMat.map = tex; planeMat.color.set('#ffffff'); planeMat.needsUpdate = true; },
    showPlaceholder() { planeMat.map = _sharedPlaceholder; planeMat.color.copy(placeholderColor); planeMat.needsUpdate = true; },
    get height() { return currentH; }
  };
  return group;
}

/* ── 벤치 ─────────────────────────────────────────────────── */
function buildBench(len = 3.2, { back = false, wood = '#8a6240', metal = false } = {}, mats) {
  const g = new THREE.Group();
  const mat = metal ? mats.stone : new THREE.MeshStandardMaterial({ color: wood, roughness: 0.6 });
  g.add(box(len, 0.12, 0.62, mat, 0, 0.46, 0));
  g.add(blobShadow(len * 0.46, 0.28));
  const legMat = metal ? mats.metal : mats.woodDark;
  for (const s of [-1, 1]) g.add(box(0.1, 0.46, 0.5, legMat, s * (len / 2 - 0.25), 0.23, 0));
  if (back) {
    const backRest = box(len, 0.36, 0.08, mat, 0, 0.8, -0.28);
    backRest.rotation.x = -0.12;
    g.add(backRest);
    for (const s of [-1, 1]) g.add(box(0.08, 0.42, 0.08, legMat, s * (len / 2 - 0.3), 0.68, -0.27));
  }
  return g;
}

/* ── 벽면 위 작품 좌표 ────────────────────────────────────── */
export function wallPlacement(room, wall, u, v, height) {
  const W = room.width, D = room.depth, H = room.height || 6;
  const inset = 0.1;
  let z1 = -D / 2 + inset, x3 = -W / 2 + inset, x2 = W / 2 - inset, z4 = D / 2 - inset;
  if (room.preset === 'pavilion') {
    const parts = room.partitions || [];
    if (parts[0]) z1 = parts[0].pos[1] + 0.13;
    if (parts[1]) x3 = parts[1].pos[0] + 0.13;
  }
  const y = Math.min(H - 0.55, Math.max(1.4, v * H));
  switch (wall) {
    case 'Wall-2': return { pos: V(x2, y, (0.5 - u) * D), rotY: -Math.PI / 2 };
    case 'Wall-3': return { pos: V(x3, y, (0.5 - u) * D), rotY: Math.PI / 2 };
    case 'Wall-4': return { pos: V((u - 0.5) * W, y, z4), rotY: Math.PI };
    default: return { pos: V((u - 0.5) * W, y, z1), rotY: 0 };
  }
}

function addLight(group, deps, zoneId, light, base) {
  light.intensity = base;
  group.add(light);
  deps.lights.push({ zoneId, light, base });
}

/* ── 하늘 (야외 전용) ───────────────────────────────────── */
export function buildSky() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 512;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#5b93c9');
  g.addColorStop(0.45, '#9dc4e2');
  g.addColorStop(0.62, '#d9e8f1');
  g.addColorStop(0.72, '#eef2e4');
  g.addColorStop(1.0, '#cfd8c6');
  x.fillStyle = g; x.fillRect(0, 0, 32, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.62),
    new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false })
  );
  dome.name = 'sky';
  return dome;
}

/* ── 중앙 로툰다 ─────────────────────────────────────────── */
export function buildRotunda(layout, slots, mats, deps) {  const R = layout.rotunda;
  const g = new THREE.Group();
  g.name = 'rotunda';
  const H = R.wallHeight, rad = R.radius, pal = R.palette;

  const floorMap = TEX.marble(pal.floor, pal.floorInlay, 512);
  floorMap.repeat.set(4, 4);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(rad, 64),
    new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.35, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2;
  g.add(floor);

  const ringMat = new THREE.MeshStandardMaterial({ color: pal.floorInlay, roughness: 0.45 });
  for (const [rr, w] of [[2.9, 0.16], [4.9, 0.1], [7.0, 0.08]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rr - w, rr, 72), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012;
    g.add(ring);
  }
  for (const s of slots) {
    const a = s.angleDeg * D2R;
    const spoke = new THREE.Mesh(new THREE.PlaneGeometry(0.16, rad - 3.1), ringMat);
    spoke.rotation.x = -Math.PI / 2;
    spoke.rotation.z = -a + Math.PI / 2;
    spoke.position.set(Math.cos(a) * (rad + 3.1) / 2, 0.016, Math.sin(a) * (rad + 3.1) / 2);
    g.add(spoke);
  }

  // 벽 (도어 개구부를 남긴 원호)
  const wallMap = TEX.plaster(pal.wall);
  wallMap.repeat.set(6, 2);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallMap, color: '#ffffff', roughness: 0.92, side: THREE.DoubleSide });
  const halfAng = Math.asin(Math.min(0.9, (R.openingWidth / 2) / rad));
  const angles = slots
    .map((s) => ((Math.PI / 2 - s.angleDeg * D2R) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2))
    .sort((a, b) => a - b);
  for (let i = 0; i < angles.length; i++) {
    const a0 = angles[i] + halfAng;
    const a1 = (i + 1 < angles.length ? angles[i + 1] : angles[0] + Math.PI * 2) - halfAng;
    const len = a1 - a0;
    if (len <= 0.002) continue;
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(rad, rad, H, Math.max(6, Math.round(len * 14)), 1, true, a0, len), wallMat);
    seg.position.y = H / 2;
    g.add(seg);
  }
  // 출입구 위 인방(도어 상단 ~ 벽 상단): 개구부를 가로지르는 원호 패널
  const lintelH = H - R.openingHeight;
  if (lintelH > 0.05) {
    for (const s of slots) {
      const th = Math.PI / 2 - s.angleDeg * D2R;
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(rad, rad, lintelH, 12, 1, true, th - halfAng, halfAng * 2), wallMat);
      seg.position.y = R.openingHeight + lintelH / 2;
      g.add(seg);
    }
  }
  const cornice = new THREE.Mesh(new THREE.TorusGeometry(rad - 0.05, 0.15, 8, 72),
    new THREE.MeshStandardMaterial({ color: pal.trim, roughness: 0.8 }));
  cornice.rotation.x = Math.PI / 2; cornice.position.y = H - 0.1;
  g.add(cornice);

  // 돔 + 천창
  const dome = new THREE.Mesh(new THREE.SphereGeometry(rad, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: TEX.plaster(pal.dome), color: '#ffffff', roughness: 0.95, side: THREE.BackSide }));
  dome.position.y = H; dome.scale.y = 0.6;
  g.add(dome);
  const oculus = new THREE.Mesh(new THREE.CircleGeometry(1.6, 28),
    new THREE.MeshBasicMaterial({ color: '#fffaf0', toneMapped: false }));
  oculus.rotation.x = Math.PI / 2; oculus.position.y = H + rad * 0.6 - 0.1;
  g.add(oculus);
  const oculusRing = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.1, 8, 36),
    new THREE.MeshStandardMaterial({ color: pal.trim, metalness: 0.3, roughness: 0.5 }));
  oculusRing.rotation.x = Math.PI / 2; oculusRing.position.y = H + rad * 0.6 - 0.13;
  g.add(oculusRing);

  // 도어 프레임 + 명판
  for (const s of slots) {
    const a = s.angleDeg * D2R;
    const door = new THREE.Group();
    door.position.set(Math.cos(a) * (rad - 0.16), 0, Math.sin(a) * (rad - 0.16));
    door.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
    const hw = R.openingWidth / 2;
    const frameMat = new THREE.MeshStandardMaterial({ color: pal.trim, roughness: 0.75 });
    door.add(box(0.3, R.openingHeight, 0.36, frameMat, -hw - 0.15, R.openingHeight / 2, 0));
    door.add(box(0.3, R.openingHeight, 0.36, frameMat, hw + 0.15, R.openingHeight / 2, 0));
    door.add(box(R.openingWidth + 0.64, 0.3, 0.36, frameMat, 0, R.openingHeight + 0.15, 0));
    const label = signPlane(s.name, s.model, 3.1, 0.66, R.openingHeight + 0.62);
    door.add(label);
    g.add(door);
  }

  // 안내 키오스크
  const k = R.kiosk;
  const kiosk = new THREE.Group();
  kiosk.position.set(k.pos[0], 0, k.pos[2]);
  kiosk.rotation.y = (k.rotYDeg || 0) * D2R;
  const deskMat = new THREE.MeshStandardMaterial({ color: '#e6dcc8', roughness: 0.55 });
  const arc = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.95, 1.02, 24, 1, false, -1.0, 2.0), deskMat);
  arc.position.y = 0.51;
  kiosk.add(arc);
  kiosk.add(blobShadow(2.15, 0.2));
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.98, 1.98, 0.08, 24, 1, false, -1.0, 2.0),
    new THREE.MeshStandardMaterial({ color: '#48525d', roughness: 0.4, metalness: 0.15 }));
  top.position.y = 1.06;
  kiosk.add(top);

  // 코스 안내는 카운터 상판에 눕힌 '지도 테이블'로 보여준다
  const tableCanvas = document.createElement('canvas');
  tableCanvas.width = 1024; tableCanvas.height = 420;
  const tx2 = tableCanvas.getContext('2d');
  tx2.fillStyle = '#232a31'; tx2.fillRect(0, 0, 1024, 420);
  tx2.strokeStyle = 'rgba(217,178,113,0.5)'; tx2.lineWidth = 3;
  tx2.strokeRect(12, 12, 1000, 396);
  tx2.fillStyle = '#d9b271'; tx2.textAlign = 'left';
  tx2.font = '600 34px "Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';
  tx2.fillText('관람 코스 안내', 40, 66);
  tx2.fillStyle = 'rgba(246,241,230,0.55)';
  tx2.font = '400 20px system-ui,sans-serif';
  tx2.fillText('이 테이블을 누르면 세 코스가 열립니다', 40, 100);
  (k.courses || []).forEach((c, i) => {
    const colW = 300, x0 = 40 + i * (colW + 20), y0 = 140;
    tx2.fillStyle = 'rgba(255,255,255,0.05)';
    tx2.fillRect(x0, y0, colW, 230);
    tx2.strokeStyle = 'rgba(217,178,113,0.35)'; tx2.lineWidth = 2;
    tx2.strokeRect(x0, y0, colW, 230);
    tx2.fillStyle = '#f6f1e6';
    tx2.font = '600 26px "Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';
    tx2.fillText(String(c.title).slice(0, 12), x0 + 20, y0 + 46);
    tx2.fillStyle = 'rgba(246,241,230,0.6)';
    tx2.font = '400 18px "Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';
    const words = String(c.subtitle).split(' ');
    let line = '', yy = y0 + 84;
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (tx2.measureText(t).width > colW - 40) { tx2.fillText(line, x0 + 20, yy); yy += 26; line = w; } else line = t;
    }
    if (line) tx2.fillText(line, x0 + 20, yy);
    tx2.fillStyle = '#d9b271';
    tx2.font = '600 20px system-ui,sans-serif';
    tx2.fillText(`약 ${c.minutes}분 · ${c.stops.length}곳`, x0 + 20, y0 + 200);
  });
  const tableTex = new THREE.CanvasTexture(tableCanvas);
  tableTex.colorSpace = THREE.SRGBColorSpace;
  const tableTop = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.94),
    new THREE.MeshBasicMaterial({ map: tableTex, toneMapped: false }));
  tableTop.rotation.x = -Math.PI / 2;
  tableTop.rotation.z = 0;
  tableTop.position.set(0, 1.115, 1.05);
  kiosk.add(tableTop);

  const kioskHit = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 1.6, 20, 1, false, -1.05, 2.1),
    new THREE.MeshBasicMaterial({ visible: false }));
  kioskHit.position.y = 0.8;
  kioskHit.userData = { kind: 'kiosk' };
  kiosk.add(kioskHit);
  deps.interactives.push({ mesh: kioskHit, kind: 'kiosk', label: '관람 코스 안내' });
  g.add(kiosk);

  // 중앙 로툰다는 비워 둔다 (벤치 없음) — 트인 홀에서 방으로 걸어 들어가는 동선만

  const lamp = new THREE.PointLight('#fff2dc', 1, 28, 1.5);
  lamp.position.set(0, H - 1.4, 0);
  addLight(g, deps, 'rotunda', lamp, 58);

  deps.areas.push({ kind: 'circle', key: 'rotunda', c: [0, 0], r: rad - 0.5, zoneId: 'rotunda' });
  deps.zones.rotunda = { id: 'rotunda', name: R.name, group: g, center: [0, 0], radius: rad, kind: 'rotunda' };
  return g;
}

/* ── 복도 ───────────────────────────────────────────────── */
// 야외 슬롯(정원)은 밀폐 복도 대신 야외 돌길로 로툰다와 잇는다
function buildOutdoorWalk(slot, deps, zStart, zEnd, L) {
  const pal = slot.room.palette || {};
  const g = new THREE.Group();
  const zc = (zStart + zEnd) / 2;
  const W = 5.0;

  const gravelMap = TEX.gravel(pal.gravel || '#cfc2a4', '#b3a385');
  gravelMap.repeat.set(2, Math.max(2, L / 3));
  const gravelMat = new THREE.MeshStandardMaterial({ map: gravelMap, roughness: 1 });
  const path = new THREE.Mesh(new THREE.PlaneGeometry(W, L + 0.6), gravelMat);
  path.rotation.x = -Math.PI / 2; path.position.set(0, 0.015, zc);
  g.add(path);

  const grassMap = TEX.grass(pal.grass || '#6f8f4e', pal.grass2 || '#5d7d42');
  grassMap.repeat.set(2, Math.max(2, L / 4));
  const grassMat = new THREE.MeshStandardMaterial({ map: grassMap, roughness: 1 });
  for (const s of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(3.4, L + 0.6), grassMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(s * (W / 2 + 1.7), -0.005, zc);
    g.add(strip);
  }

  const hedgeMap = TEX.hedge(pal.hedge || '#4e6b3a');
  hedgeMap.repeat.set(Math.max(4, Math.round(L / 2)), 1);
  const hedgeMat = new THREE.MeshStandardMaterial({ map: hedgeMap, roughness: 1 });
  const kerbMat = new THREE.MeshStandardMaterial({ color: pal.stone || '#bdb6a6', roughness: 0.9 });
  for (const s of [-1, 1]) {
    g.add(box(0.36, 0.62, L, hedgeMat, s * (W / 2 + 0.55), 0.31, zc));
    g.add(box(0.22, 0.12, L, kerbMat, s * (W / 2 + 0.11), 0.06, zc));
  }

  // 돌등 (광원을 더하지 않고 발광 재질만)
  const lampH = 2.0;
  const n = Math.max(2, Math.round(L / 6));
  for (let i = 1; i <= n; i++) {
    const z = zStart + (L / (n + 1)) * i;
    for (const s of [-1, 1]) {
      g.add(box(0.22, lampH, 0.22, kerbMat, s * (W / 2 - 0.32), lampH / 2, z));
      g.add(box(0.34, 0.12, 0.34, kerbMat, s * (W / 2 - 0.32), lampH + 0.06, z));
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6),
        new THREE.MeshBasicMaterial({ color: '#ffe9c2', toneMapped: false }));
      glow.position.set(s * (W / 2 - 0.32), lampH - 0.06, z);
      g.add(glow);
    }
  }

  deps.areas.push({
    kind: 'rect', key: `${slot.id}-corridor`, zoneId: slot.id, c: [0, zc],
    halfW: W / 2 - 0.3, halfD: L / 2 + 0.5, rotY: 0, local: true
  });
  return g;
}

function buildCorridor(slot, mats, deps) {
  const r = slot.room;
  const zStart = r.depth / 2;                  // 방 앞벽
  const zEnd = slot.distance - 8.1;            // 로툰다 벽 안쪽
  const L = zEnd - zStart;
  if (L <= 0.2) return null;
  if (slot.outdoor) return buildOutdoorWalk(slot, deps, zStart, zEnd, L);
  const g = new THREE.Group();
  const zc = (zStart + zEnd) / 2;
  const pal = r.palette || {};
  const wallMat = new THREE.MeshStandardMaterial({ color: pal.trim || '#cdc5b4', roughness: 0.9 });
  const floorMat = new THREE.MeshStandardMaterial({ color: pal.floor || '#cfc6b2', roughness: 0.7 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.95 });

  // z-fighting 방지: 복도 바닥은 로툰다 바닥(y=0)에서 4mm 띄우고,
  // 복도 벽은 안쪽으로 4cm 들여(x=±2.26) 방 입구벽 끝면·문틀 기둥 안쪽 면(x=±2.30)과 같은 평면을 피한다.
  // 복도 벽 앞 끝도 입구벽 앞면(z=zEnt)보다 2cm 뒤에서 시작하게 한다.
  const CORR_IN = CORRIDOR_W / 2 - 0.04;         // 복도 안쪽 벽면 (2.26)
  const wallL = L - 0.02, wallZc = zc + 0.01;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(CORRIDOR_W, L), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.004, zc);
  g.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(CORRIDOR_W, L), ceilMat);
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CORRIDOR_H, zc);
  g.add(ceil);
  g.add(box(0.24, CORRIDOR_H, wallL, wallMat, -CORR_IN - 0.12, CORRIDOR_H / 2, wallZc));
  g.add(box(0.24, CORRIDOR_H, wallL, wallMat, CORR_IN + 0.12, CORRIDOR_H / 2, wallZc));
  // 벽등 (은은한 빛)
  for (let i = 0; i < Math.max(1, Math.round(L / 5)); i++) {
    const z = zStart + 2 + i * 5;
    if (z > zEnd - 1) break;
    for (const s of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.18),
        new THREE.MeshBasicMaterial({ color: '#ffe9c2', toneMapped: false }));
      lamp.position.set(s * (CORR_IN - 0.02), 3.2, z);
      lamp.rotation.y = -s * Math.PI / 2;
      g.add(lamp);
    }
  }
  deps.areas.push({
    kind: 'rect', key: `${slot.id}-corridor`, zoneId: slot.id, c: [0, zc],
    halfW: CORRIDOR_W / 2 - 0.35, halfD: L / 2 + 0.4, rotY: 0, local: true
  });
  return g;
}

/* ── 방 골격 ─────────────────────────────────────────────── */
function buildShell(slot, mats, deps) {
  const r = slot.room;
  r.outdoor = !!slot.outdoor;           // 야외 여부는 슬롯이 정한다
  const W = r.width, D = r.depth, H = r.height || (r.outdoor ? 0 : 6);
  const pal = r.palette;
  const g = new THREE.Group(); g.name = slot.id;
  const t = 0.3;

  // 바닥 (야외는 정원이 잔디를 직접 깐다)
  let fmap;
  if (r.preset === 'uffizi') fmap = TEX.tiles(pal.floor, pal.floor2, 4);
  else if (r.preset === 'orsay' || r.preset === 'met') fmap = TEX.parquet(pal.floor, pal.floor2 || '#7a6448');
  else fmap = TEX.concrete(pal.floor, pal.floor2 || pal.floor);
  fmap.repeat.set(Math.max(2, W / 4), Math.max(2, D / 4));
  const floorMat = new THREE.MeshStandardMaterial({
    map: fmap, roughness: r.preset === 'orsay' ? 0.45 : 0.82,
    metalness: r.preset === 'moma' ? 0.06 : 0.02
  });
  if (!r.outdoor) {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
    floor.rotation.x = -Math.PI / 2;
    g.add(floor);
  }

  if (!r.glass && !r.outdoor) {
    const wallMap = r.preset === 'met' ? TEX.hanji(pal.wall) : TEX.plaster(pal.wall2 || pal.wall);
    wallMap.repeat.set(Math.max(2, W / 3), 2);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallMap, roughness: 0.94 });
    g.add(box(W + t * 2, H, t, wallMat, 0, H / 2, -D / 2 - t / 2));
    g.add(box(t, H, D, wallMat, -W / 2 - t / 2, H / 2, 0));
    g.add(box(t, H, D, wallMat, W / 2 + t / 2, H / 2, 0));
    const sideW = (W - DOOR_W) / 2;
    g.add(box(sideW, H, t, wallMat, -(DOOR_W / 2 + sideW / 2), H / 2, D / 2 + t / 2));
    g.add(box(sideW, H, t, wallMat, (DOOR_W / 2 + sideW / 2), H / 2, D / 2 + t / 2));
    g.add(box(DOOR_W, H - DOOR_H, t, wallMat, 0, DOOR_H + (H - DOOR_H) / 2, D / 2 + t / 2));
  } else {
    // 유리 파빌리온: 유리 벽 + 문 개구부
    const glass = mats.glass;
    g.add(box(W, H, 0.06, glass, 0, H / 2, -D / 2 + 0.03));
    g.add(box(0.06, H, D, glass, -W / 2 + 0.03, H / 2, 0));
    g.add(box(0.06, H, D, glass, W / 2 - 0.03, H / 2, 0));
    const sideW = (W - DOOR_W) / 2;
    g.add(box(sideW, H, 0.06, glass, -(DOOR_W / 2 + sideW / 2), H / 2, D / 2 - 0.03));
    g.add(box(sideW, H, 0.06, glass, (DOOR_W / 2 + sideW / 2), H / 2, D / 2 - 0.03));
    g.add(box(DOOR_W, H - DOOR_H, 0.06, glass, 0, DOOR_H + (H - DOOR_H) / 2, D / 2 - 0.03));
  }

  if (!r.outdoor && !r.glass) {
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D),
      new THREE.MeshStandardMaterial({ color: pal.ceiling || '#f0ece2', roughness: 0.96 }));
    ceiling.rotation.x = Math.PI / 2; ceiling.position.y = H;
    g.add(ceiling);
  }

  if (!r.outdoor) {
    const trimMat = new THREE.MeshStandardMaterial({ color: pal.trim, roughness: 0.7 });
    g.add(box(W, 0.14, 0.06, trimMat, 0, 0.07, -D / 2 + 0.03));
    g.add(box(0.06, 0.14, D, trimMat, -W / 2 + 0.03, 0.07, 0));
    g.add(box(0.06, 0.14, D, trimMat, W / 2 - 0.03, 0.07, 0));
    g.add(box(W, 0.12, 0.1, trimMat, 0, H - 0.2, -D / 2 + 0.05));
    g.add(box(0.1, 0.12, D, trimMat, -W / 2 + 0.05, H - 0.2, 0));
    g.add(box(0.1, 0.12, D, trimMat, W / 2 - 0.05, H - 0.2, 0));
    // 출입문 프레임 + 방 명판
    const frameMat = new THREE.MeshStandardMaterial({ color: pal.trim, roughness: 0.7 });
    g.add(box(0.2, DOOR_H, 0.44, frameMat, -DOOR_W / 2 - 0.1, DOOR_H / 2, D / 2 + 0.04));
    g.add(box(0.2, DOOR_H, 0.44, frameMat, DOOR_W / 2 + 0.1, DOOR_H / 2, D / 2 + 0.04));
    g.add(box(DOOR_W + 0.4, 0.24, 0.44, frameMat, 0, DOOR_H + 0.12, D / 2 + 0.04));
    const label = signPlane(slot.name, slot.model, 3.8, 0.72, 0);
    label.position.set(0, DOOR_H + 0.78, D / 2 - 0.18);
    label.rotation.y = Math.PI;
    g.add(label);
  }
  return { group: g, W, D, H };
}

/* ── 프리셋 ─────────────────────────────────────────────── */
function presetUffizi(ctx, slot, mats, deps) {
  const { group: g, W, D } = ctx;
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 4.2),
    new THREE.MeshStandardMaterial({ color: '#6b4a35', roughness: 1 }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = 0.012;
  g.add(rug);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.8),
    new THREE.MeshBasicMaterial({ map: TEX.landscape(), toneMapped: false }));
  win.position.set(-W / 2 + 0.1, 2.7, D / 2 - 1.8);
  win.rotation.y = Math.PI / 2;
  g.add(win);
  const warm = new THREE.PointLight('#ffd9a0', 1, 24, 1.5); warm.position.set(-2, 4.2, 2.6);
  addLight(g, deps, slot.id, warm, 55);
  const cool = new THREE.PointLight('#d3e3ff', 1, 24, 1.5); cool.position.set(4.5, 3.4, -2.5);
  addLight(g, deps, slot.id, cool, 32);
}

function presetOrsay(ctx, slot, mats, deps) {
  const { group: g, W, D, H } = ctx, r = slot.room;
  const w = r.window;
  const winGroup = new THREE.Group();
  winGroup.add(new THREE.Mesh(new THREE.PlaneGeometry(w.w, w.h),
    new THREE.MeshBasicMaterial({ map: TEX.landscape(), toneMapped: false })));
  const frameMat = new THREE.MeshStandardMaterial({ color: '#20242a', roughness: 0.6 });
  winGroup.add(box(w.w + 0.16, 0.12, 0.1, frameMat, 0, w.h / 2 + 0.06, 0.03));
  winGroup.add(box(w.w + 0.16, 0.12, 0.1, frameMat, 0, -w.h / 2 - 0.06, 0.03));
  winGroup.add(box(0.1, w.h, 0.1, frameMat, 0, 0, 0.03));
  winGroup.position.set(W / 2 - 0.16, 1.35 + w.h / 2, 1.0);
  winGroup.rotation.y = -Math.PI / 2;
  g.add(winGroup);

  for (const a of r.artworks) {
    const pl = wallPlacement(r, a.wall, a.u, a.v, a.height);
    const spot = new THREE.SpotLight('#fff0d2', 1, 14, 0.52, 0.72, 1.35);
    spot.position.set(pl.pos.x * 0.88, H - 0.6, pl.pos.z * 0.88);
    spot.target.position.copy(pl.pos);
    g.add(spot.target);
    addLight(g, deps, slot.id, spot, 130);
  }
  const fill = new THREE.PointLight('#b9c6d8', 1, 20, 1.5);
  fill.position.set(0, 3.2, 2.0);
  addLight(g, deps, slot.id, fill, 26);
}

function presetMet(ctx, slot, mats, deps) {
  const { group: g, W, D, H } = ctx, r = slot.room;
  const p = r.platform;
  g.add(box(W - 3.0, p.height, p.depth,
    new THREE.MeshStandardMaterial({ color: '#b8a37c', roughness: 0.9 }),
    0, p.height / 2, -D / 2 + p.depth / 2 + 0.02));

  for (const tb of r.tables) {
    const [tw, td] = tb.size;
    const tableMat = new THREE.MeshStandardMaterial({ color: '#5d452c', roughness: 0.5 });
    g.add(box(tw, 0.08, td, tableMat, tb.pos[0], tb.height, tb.pos[1]));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      g.add(box(0.1, tb.height, 0.1, tableMat,
        tb.pos[0] + sx * (tw / 2 - 0.18), tb.height / 2, tb.pos[1] + sz * (td / 2 - 0.18)));
    }
    const art = deps.artworks[tb.art];
    const hs = buildArtworkFrame({ ...art, id: tb.art }, 'thin', 1.05, mats);
    hs.rotation.x = -Math.PI / 2;
    hs.position.set(tb.pos[0], tb.height + 0.05, tb.pos[1]);
    hs.userData.zoneId = slot.id;
    g.add(hs);
    deps.interactiveArt.push({ artId: tb.art, mesh: hs.userData.plane, zoneId: slot.id, frame: hs });
    const coverMat = new THREE.MeshStandardMaterial({
      color: '#dfeef2', transparent: true, opacity: 0.12, roughness: 0.05, depthWrite: false
    });
    g.add(box(tw - 0.1, 0.34, td - 0.1, coverMat, tb.pos[0], tb.height + 0.2, tb.pos[1]));
  }
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(W - 4, 0.12),
    new THREE.MeshBasicMaterial({ color: '#f6ecd2', toneMapped: false }));
  strip.rotation.x = Math.PI / 2; strip.position.set(0, H - 0.07, -D / 2 + 2.2);
  g.add(strip);
  const wash = new THREE.PointLight('#ffeccd', 1, 22, 1.45);
  wash.position.set(0, H - 1.3, -D / 2 + 3.0);
  addLight(g, deps, slot.id, wash, 46);
}

function presetMoma(ctx, slot, mats, deps) {
  const { group: g, W, D, H } = ctx, r = slot.room;
  for (const pl of r.plinths) {
    const ph = pl.type === 'knot' ? 1.0 : 0.92;
    g.add(box(0.85, ph, 0.85,
      new THREE.MeshStandardMaterial({ color: '#f0efec', roughness: 0.8 }), pl.pos[0], ph / 2, pl.pos[1]));
    const sh = blobShadow(0.7, 0.2);
    sh.position.set(pl.pos[0], 0.02, pl.pos[1]);
    g.add(sh);
    const obj = new THREE.Group();
    if (pl.type === 'knot') {
      const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.3, 0.1, 80, 12), mats.bronze);
      knot.position.y = 0.44; knot.rotation.x = 0.5;
      obj.add(knot);
    } else {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.09, 14, 36),
        new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.5 }));
      ring.position.y = 0.46; ring.rotation.y = 0.6;
      obj.add(ring);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 12), mats.black);
      ball.position.set(0.16, 0.2, 0.1);
      obj.add(ball);
    }
    obj.position.set(pl.pos[0], ph, pl.pos[1]);
    g.add(obj);
  }
  const a1 = new THREE.PointLight('#ffffff', 1, 26, 1.4); a1.position.set(-3, H - 1.3, 2);
  addLight(g, deps, slot.id, a1, 58);
  const a2 = new THREE.PointLight('#f2f6ff', 1, 26, 1.4); a2.position.set(3.5, H - 1.3, -1.5);
  addLight(g, deps, slot.id, a2, 54);
}

function presetPavilion(ctx, slot, mats, deps) {
  const { group: g, W, D, H } = ctx, r = slot.room;
  const fm = new THREE.MeshStandardMaterial({ color: '#f7faf8', roughness: 0.5, metalness: 0.15 });
  for (let i = 0; i <= 6; i++) {
    const x = -W / 2 + (W / 6) * i;
    g.add(box(0.12, H, 0.12, fm, x, H / 2, -D / 2 + 0.08));
    if (Math.abs(x) > DOOR_W / 2 + 0.2) g.add(box(0.12, H, 0.12, fm, x, H / 2, D / 2 - 0.08));
  }
  for (let i = 0; i <= 5; i++) {
    const z = -D / 2 + (D / 5) * i;
    g.add(box(0.12, H, 0.12, fm, -W / 2 + 0.08, H / 2, z));
    g.add(box(0.12, H, 0.12, fm, W / 2 - 0.08, H / 2, z));
  }
  // 천창 지붕
  const rg = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({
    color: '#e8f6fb', transparent: true, opacity: 0.14, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false
  }));
  rg.rotation.x = Math.PI / 2; rg.position.y = H;
  g.add(rg);
  for (let i = 0; i <= 8; i++) g.add(box(0.07, 0.1, D, fm, -W / 2 + (W / 8) * i, H - 0.03, 0));
  for (let i = 0; i <= 7; i++) g.add(box(W, 0.1, 0.07, fm, 0, H - 0.03, -D / 2 + (D / 7) * i));

  for (const p of r.partitions || []) {
    const part = new THREE.Group();
    part.position.set(p.pos[0], 0, p.pos[1]);
    part.rotation.y = (p.rotYDeg || 0) * D2R;
    const ph = p.height || 3.7;   // 파티션은 낮게 — 위로 유리창 너머 정원이 보이도록
    part.add(box(p.len, ph, 0.18,
      new THREE.MeshStandardMaterial({ color: '#fbfbf9', roughness: 0.85 }), 0, ph / 2, 0));
    part.add(box(p.len + 0.1, 0.1, 0.24,
      new THREE.MeshStandardMaterial({ color: '#d9dbd6', roughness: 0.6 }), 0, ph, 0));
    part.add(box(p.len + 0.3, 0.08, 0.5,
      new THREE.MeshStandardMaterial({ color: '#cfd2cc', roughness: 0.7 }), 0, 0.04, 0));
    g.add(part);
  }
  for (const bd of r.flowerBeds || []) {
    const [bw, bd2] = bd.size;
    g.add(box(bw, 0.5, bd2, new THREE.MeshStandardMaterial({ color: '#b9a98b', roughness: 0.9 }), bd.pos[0], 0.25, bd.pos[1]));
    g.add(box(bw - 0.16, 0.06, bd2 - 0.16, new THREE.MeshStandardMaterial({ color: '#4c3a26', roughness: 1 }), bd.pos[0], 0.5, bd.pos[1]));
    g.add(clusterFlowers(bd.pos[0], bd.pos[1], bw - 0.3, bd2 - 0.3, 26, 0.53));
  }
  const sign = signPlane(r.exhibition.title, r.exhibition.note, 4.6, 0.9, 0);
  sign.position.set(0, 4.85, -4.32);
  g.add(sign);

  const sun = new THREE.DirectionalLight('#fff6e2', 1);
  sun.position.set(-7, 16, 7);
  sun.target.position.set(0, 0, 0);
  g.add(sun.target);
  addLight(g, deps, slot.id, sun, 1.15);      // 유리 벽 바깥 정원이 하얗게 날리지 않게 낮춘다
  // 파티션 양면과 안쪽 벽을 채우는 부드러운 실내광
  const fill1 = new THREE.PointLight('#f2f7f4', 1, 22, 1.5);
  fill1.position.set(-1.5, 4.2, 2.0);
  addLight(g, deps, slot.id, fill1, 24);
}

/* ── 꽃 군락 ────────────────────────────────────────────── */
const FLOWER_COLORS = ['#e05a6b', '#f2c14e', '#e88fb4', '#f7f2e3', '#f28c4a', '#b57fd0'];
function clusterFlowers(cx, cz, w, d, count, y = 0.5) {
  const g = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: '#4d6b32', roughness: 0.9 });
  const rng = (() => { let s = 99; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < count; i++) {
    const x = cx + (rng() - 0.5) * w, z = cz + (rng() - 0.5) * d;
    const h = 0.18 + rng() * 0.26;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, h, 5), stemMat);
    stem.position.set(x, y + h / 2, z);
    g.add(stem);
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.045 + rng() * 0.035, 7, 5),
      new THREE.MeshStandardMaterial({ color: FLOWER_COLORS[Math.floor(rng() * FLOWER_COLORS.length)], roughness: 0.8 }));
    bloom.position.set(x, y + h, z);
    bloom.scale.y = 0.75;
    g.add(bloom);
  }
  return g;
}

// 로댕 <생각하는 사람> 스타일화 조각
function buildThinker(mats, h = 2.1) {
  const g = new THREE.Group();
  const bronze = new THREE.MeshStandardMaterial({ color: '#5f5344', metalness: 0.8, roughness: 0.42 });
  const s = h / 2.1;
  g.add(box(0.9 * s, 0.16 * s, 0.7 * s, bronze, 0, 0.55 * s, 0));
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 * s, 0), bronze);
  rock.position.set(0, 0.32 * s, 0); rock.scale.y = 0.6;
  g.add(rock);
  const hip = new THREE.Mesh(new THREE.SphereGeometry(0.28 * s, 14, 10), bronze);
  hip.position.set(0, 0.72 * s, 0); hip.scale.set(1, 0.8, 0.9);
  g.add(hip);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24 * s, 0.42 * s, 6, 12), bronze);
  torso.position.set(0, 1.0 * s, 0.07 * s);
  torso.rotation.x = 0.55;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17 * s, 16, 12), bronze);
  head.position.set(0, 1.3 * s, 0.26 * s);
  g.add(head);
  for (const sgn of [-1, 1]) {
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.075 * s, 0.36 * s, 5, 8), bronze);
    upper.position.set(sgn * 0.24 * s, 1.04 * s, 0.16 * s);
    upper.rotation.set(0.9, 0, sgn * 0.18);
    g.add(upper);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.065 * s, 0.34 * s, 5, 8), bronze);
    fore.position.set(sgn * 0.14 * s, 1.2 * s, 0.3 * s);
    fore.rotation.set(2.0, 0, sgn * 0.35);
    g.add(fore);
  }
  for (const sgn of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11 * s, 0.42 * s, 5, 8), bronze);
    thigh.position.set(sgn * 0.19 * s, 0.66 * s, 0.2 * s);
    thigh.rotation.x = 1.5;
    g.add(thigh);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.09 * s, 0.44 * s, 5, 8), bronze);
    shin.position.set(sgn * 0.19 * s, 0.4 * s, 0.42 * s);
    shin.rotation.x = 0.3;
    g.add(shin);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.14 * s, 0.08 * s, 0.26 * s), bronze);
    foot.position.set(sgn * 0.19 * s, 0.06 * s, 0.52 * s);
    g.add(foot);
  }
  return g;
}

// 《바람의 고리》
function buildWindRing(mats, h = 2.6) {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: '#b9c4c9', metalness: 0.95, roughness: 0.18 });
  g.add(cyl(0.5, 0.62, 0.25, new THREE.MeshStandardMaterial({ color: '#9aa3a6', metalness: 0.6, roughness: 0.4 }), 0, 0.12, 0, 20));
  [0.75, 0.6, 0.45].forEach((r, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.055, 12, 44), steel);
    ring.position.set(Math.sin(i * 1.1) * 0.32, 0.9 + i * 0.5, Math.cos(i * 1.1) * 0.1);
    ring.rotation.set(1.1 + i * 0.12, i * 0.7, 0.2);
    g.add(ring);
  });
  return g;
}

/* ── 야외 정원 ──────────────────────────────────────────── */
function buildGarden(ctx, slot, mats, deps) {
  const { group: g, W, D } = ctx, r = slot.room, pal = r.palette;
  const grassMap = TEX.grass(pal.grass, pal.grass2);
  grassMap.repeat.set(W / 5, D / 5);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ map: grassMap, roughness: 1 }));
  grass.rotation.x = -Math.PI / 2;
  g.add(grass);

  const gravelMap = TEX.gravel(pal.gravel, '#b3a385');
  gravelMap.repeat.set(2, 8);
  const gravelMat = new THREE.MeshStandardMaterial({ map: gravelMap, roughness: 1 });
  const path = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 22), gravelMat);
  path.rotation.x = -Math.PI / 2; path.position.set(0, 0.02, 2.0);
  g.add(path);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(4.6, 40), gravelMat);
  plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, 0.025, -2.0);
  g.add(plaza);
  for (const [x, z, ang] of [[-5.4, -4.2, 0.9], [5.4, -4.4, -0.9]]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 8.0), gravelMat);
    side.rotation.x = -Math.PI / 2; side.rotation.z = ang; side.position.set(x, 0.03, z);
    g.add(side);
  }

  // 분수
  g.add(cyl(1.9, 2.0, 0.55, new THREE.MeshStandardMaterial({ color: pal.stone, roughness: 0.85 }), 0, 0.27, -2.0, 28));
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.75, 28),
    new THREE.MeshStandardMaterial({ map: TEX.water(), roughness: 0.15, metalness: 0.35 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.56, -2.0);
  g.add(water);
  g.add(cyl(0.12, 0.2, 0.9, new THREE.MeshStandardMaterial({ color: pal.stone, roughness: 0.8 }), 0, 0.95, -2.0, 12));
  const spray = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: '#dceff7', transparent: true, opacity: 0.26, roughness: 0.1, side: THREE.DoubleSide }));
  spray.position.set(0, 1.65, -2.0);
  g.add(spray);

  // 🕊 소원 분수대 — 누르면 보석 던지기·소원 빌기 창이 열린다
  const fountainHit = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 2.0, 16),
    new THREE.MeshBasicMaterial({ visible: false }));
  fountainHit.position.set(0, 1.0, -2.0);
  fountainHit.userData = { kind: 'fountain' };
  g.add(fountainHit);
  deps.interactives.push({ mesh: fountainHit, kind: 'fountain', label: '소원 분수대', pick: { kind: 'fountain' } });

  // 헤지 경계 (앞쪽은 출입구를 비운다)
  const hedgeMap = TEX.hedge(pal.hedge);
  hedgeMap.repeat.set(10, 1);
  const hedgeMat = new THREE.MeshStandardMaterial({ map: hedgeMap, roughness: 1 });
  const hh = 1.35;
  // 출입구 아치 기둥 바깥면(x=±3.35)에 앞쪽 헤지 끝을 맞춘다 — 헤지와 아치 기둥이 같은 부피에서 겹치지 않게
  const gateW = 6.7;
  g.add(box((W - gateW) / 2, hh, 0.7, hedgeMat, -(gateW / 2 + (W - gateW) / 4), hh / 2, D / 2 - 0.35));
  g.add(box((W - gateW) / 2, hh, 0.7, hedgeMat, (gateW / 2 + (W - gateW) / 4), hh / 2, D / 2 - 0.35));
  // 옆 헤지는 앞·뒤 헤지 안쪽 면(z=±(D/2-0.7)) 사이에만 세운다 — 모서리 0.7m 정육면체 이중 겹침(z-fighting) 제거
  g.add(box(0.7, hh, D - 1.4, hedgeMat, -W / 2 + 0.35, hh / 2, 0));
  g.add(box(0.7, hh, D - 1.4, hedgeMat, W / 2 - 0.35, hh / 2, 0));
  g.add(box(W, hh, 0.7, hedgeMat, 0, hh / 2, -D / 2 + 0.35));
  // 출입구 아치
  const archMat = new THREE.MeshStandardMaterial({ color: pal.stone, roughness: 0.9 });
  g.add(box(0.7, 3.4, 0.7, archMat, -3.0, 1.7, D / 2 - 0.35));
  g.add(box(0.7, 3.4, 0.7, archMat, 3.0, 1.7, D / 2 - 0.35));
  // 윗 들보는 양쪽 기둥 앞뒤면보다 4cm 돌출시켜 같은 평면을 피한다
  g.add(box(6.8, 0.5, 0.78, archMat, 0, 3.6, D / 2 - 0.35));

  // 나무
  const barkMat = new THREE.MeshStandardMaterial({ color: pal.bark, roughness: 0.95 });
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: pal.leaf, roughness: 0.95 }),
    new THREE.MeshStandardMaterial({ color: pal.leafLight, roughness: 0.95 }),
    new THREE.MeshStandardMaterial({ color: '#4b6b38', roughness: 0.95 })
  ];
  const rng = (() => { let s = 7; return () => (s = (s * 48271) % 2147483647) / 2147483647; })();
  for (const [tx, tz] of r.trees) {
    const th = 2.6 + rng() * 1.6;
    g.add(cyl(0.15, 0.26, th, barkMat, tx, th / 2, tz, 8));
    for (let i = 0; i < 3; i++) {
      const ros = 1.0 + rng() * 0.6;
      const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(ros, 1), leafMats[i % leafMats.length]);
      blob.position.set(tx + (rng() - 0.5) * 1.3, th + 0.25 + i * 0.5 + rng() * 0.3, tz + (rng() - 0.5) * 1.3);
      blob.scale.y = 0.85;
      g.add(blob);
    }
    const sh = blobShadow(1.5, 0.2);
    sh.position.set(tx, 0.04, tz);
    g.add(sh);
  }

  for (const [fx, fz, fw, fd] of [[-9.5, 8.6, 5.0, 2.2], [9.6, 8.4, 5.2, 2.2], [-12.4, 2.0, 2.6, 5.0], [12.6, 1.4, 2.6, 5.4]]) {
    g.add(clusterFlowers(fx, fz, fw, fd, 22, 0.05));
  }

  // 야외 조각
  for (const sc of r.sculptures || []) {
    const art = deps.artworks[sc.art];
    if (!art) continue;
    const sg = new THREE.Group();
    sg.position.set(sc.pos[0], 0, sc.pos[1]);
    sg.rotation.y = (sc.rotYDeg || 0) * D2R;
    const plinthH = 0.72;
    sg.add(box(1.5, plinthH, 1.5,
      new THREE.MeshStandardMaterial({ color: pal.stone, roughness: 0.9 }), 0, plinthH / 2, 0));
    const sh = blobShadow(1.25, 0.24);
    sh.position.y = 0.03;
    sg.add(sh);
    const obj = sc.art === 'thinker' ? buildThinker(mats, sc.height || 2.1) : buildWindRing(mats, sc.height || 2.6);
    obj.position.y = plinthH;
    sg.add(obj);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, plinthH + (sc.height || 2), 10),
      new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = (plinthH + (sc.height || 2)) / 2;
    hit.userData = { kind: 'artwork', artId: sc.art };
    sg.add(hit);
    deps.interactiveArt.push({ artId: sc.art, mesh: hit, zoneId: slot.id, sculpture: true });
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.5),
      new THREE.MeshBasicMaterial({
        map: signTexture(art.title, art.artist, { w: 360, h: 250, bg: '#e9e3d4', fg: '#2a2a26', border: 'rgba(0,0,0,0.2)' }),
        toneMapped: false
      }));
    plaque.position.set(0.95, 0.86, 0.62);
    plaque.rotation.y = -0.6;
    sg.add(plaque);
    g.add(sg);
  }

  // 🎨 은서 개인전 포털
  const portal = r.portal;
  const pg = new THREE.Group();
  pg.position.set(portal.pos[0], 0, portal.pos[1]);
  pg.rotation.y = (portal.rotYDeg || 0) * D2R;
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#cdc4b0', roughness: 0.9 });
  pg.add(box(0.5, 3.0, 0.5, stoneMat, -1.5, 1.5, 0));
  pg.add(box(0.5, 3.0, 0.5, stoneMat, 1.5, 1.5, 0));
  const archTop = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.24, 10, 26, Math.PI), stoneMat);
  archTop.position.y = 3.0;
  pg.add(archTop);
  const roseMat = new THREE.MeshStandardMaterial({ color: '#c8667f', roughness: 0.85 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#5d7f4a', roughness: 0.95 });
  for (let i = 0; i < 26; i++) {
    const a = Math.PI * i / 25;
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1 + (i % 3) * 0.04, 0), i % 3 ? leafMat : roseMat);
    b.position.set(Math.cos(a) * 1.5, 3.0 + Math.sin(a) * 1.5, 0);
    pg.add(b);
  }
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.0),
    new THREE.MeshBasicMaterial({ color: '#f3e7ee', transparent: true, opacity: 0.3, side: THREE.DoubleSide }));
  curtain.position.y = 1.5;
  pg.add(curtain);
  const signCanvas = document.createElement('canvas'); signCanvas.width = 640; signCanvas.height = 220;
  const sc2 = signCanvas.getContext('2d');
  sc2.fillStyle = '#f7eef2'; sc2.fillRect(0, 0, 640, 220);
  sc2.strokeStyle = '#c8667f'; sc2.lineWidth = 6; sc2.strokeRect(8, 8, 624, 204);
  sc2.fillStyle = '#7a3f52'; sc2.textAlign = 'center';
  sc2.font = '600 52px "Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';
  sc2.fillText(portal.title, 320, 92);
  sc2.font = 'italic 400 34px Georgia,serif';
  sc2.fillStyle = '#a2647a';
  sc2.fillText(portal.tagline, 320, 150);
  sc2.font = '600 22px "Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif'; sc2.fillStyle = '#7a3f52';
  sc2.fillText('OPEN · 지금 관람하기 →', 320, 188);
  const stex = new THREE.CanvasTexture(signCanvas); stex.colorSpace = THREE.SRGBColorSpace;
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.82),
    new THREE.MeshBasicMaterial({ map: stex, toneMapped: false }));
  signMesh.position.set(0, 2.35, 0.08);
  pg.add(signMesh);
  const portalHit = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 0.7), new THREE.MeshBasicMaterial({ visible: false }));
  portalHit.position.y = 1.8;
  portalHit.userData = { kind: 'portal' };
  pg.add(portalHit);
  deps.interactives.push({ mesh: portalHit, kind: 'portal', label: portal.title });
  g.add(pg);

  const sun = new THREE.DirectionalLight('#fffaf0', 1);
  sun.position.set(16, 28, 10);
  sun.target.position.set(0, 0, 0);
  g.add(sun.target);
  addLight(g, deps, slot.id, sun, 3.4);
  // 반대쪽 채광 — 성문 아치와 수목의 그늘면이 너무 어둡지 않게
  const fill = new THREE.DirectionalLight('#e8f1ff', 1);
  fill.position.set(-14, 12, -18);
  fill.target.position.set(0, 0, 0);
  g.add(fill.target);
  addLight(g, deps, slot.id, fill, 2.2);
  return g;
}

/* ── 5관 × 2실 스위트 (앞방 X-1 → 컨셉 비밀 문 → 뒷방 X-2) ───────────────
   뼈대(아치·천창·복도·문 틀)는 통일하되, 방마다 벽 색/질감·조명 색온도·바닥·비밀 문 디자인을 컨셉에 맞게 바꾼다.
   앞방(+z)과 뒷방(-z)은 z = pz 경계벽으로 나뉘고, 가운데 3.4m × 3.3m 개구부에 컨셉 비밀 문이 선다.
*/
function wallPlacementSub(W, subD, H, zc, wall, u, v, height) {
  const inset = 0.1;
  const y = Math.min(H - 0.55, Math.max(1.4, v * H));
  switch (wall) {
    case 'Wall-2': return { pos: V(W / 2 - inset, y, zc + (0.5 - u) * subD), rotY: -Math.PI / 2 };
    case 'Wall-3': return { pos: V(-W / 2 + inset, y, zc + (0.5 - u) * subD), rotY: Math.PI / 2 };
    case 'Wall-4': return { pos: V((u - 0.5) * W, y, zc + subD / 2 - inset), rotY: Math.PI };
    default: return { pos: V((u - 0.5) * W, y, zc - subD / 2 + inset), rotY: 0 };
  }
}

function suiteWallMat(pal, theme, Wlen) {
  const map = theme === 'met' ? TEX.hanji(pal.wall) : TEX.plaster(pal.wall2 || pal.wall);
  map.repeat.set(Math.max(2, Wlen / 3), 2);
  return new THREE.MeshStandardMaterial({ map, roughness: 0.94 });
}
function suiteFloorMat(theme, pal, W, D) {
  let fmap;
  if (['uffizi', 'kinder', 'flowerhall'].includes(theme)) fmap = TEX.tiles(pal.floor, pal.floor2 || pal.floor, 4);
  else if (['orsay', 'met', 'season', 'starry'].includes(theme)) fmap = TEX.parquet(pal.floor, pal.floor2 || '#7a6448');
  else fmap = TEX.concrete(pal.floor, pal.floor2 || pal.floor);
  fmap.repeat.set(Math.max(2, W / 4), Math.max(2, D / 4));
  return new THREE.MeshStandardMaterial({
    map: fmap, roughness: (theme === 'orsay' || theme === 'starry') ? 0.45 : 0.82,
    metalness: theme === 'moma' ? 0.06 : 0.02
  });
}


/* ── 유리 온실 파빌리온 공용 도우미 ─────────────────────────────
   유리 외벽·천창·기둥을 방(앞방·뒷방·향후 확장방)마다 같은 규칙으로 짓는다.
   그림이 걸린 자리(구간)는 기둥이 절대 가로지르지 않도록 빈 틈에만 기둥을 세운다. */
function pavPosts(min, max, blocks, maxBay = 4.2) {
  const margin = 0.24;
  const pts = [min, max];
  const bs = (blocks || [])
    .map(([a, b]) => [Math.max(min, a - margin), Math.min(max, b + margin)])
    .filter(([a, b]) => b > min && a < max)
    .sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const b of bs) {
    if (merged.length && b[0] <= merged[merged.length - 1][1] + 0.05) {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], b[1]);
    } else merged.push([b[0], b[1]]);
  }
  const gaps = [];
  let cur = min;
  for (const [a, b] of merged) { if (a > cur + 0.4) gaps.push([cur, a]); cur = Math.max(cur, b); }
  if (max > cur + 0.4) gaps.push([cur, max]);
  for (const [a, b] of gaps) {
    const len = b - a;
    if (len > maxBay + 0.3) {
      const n = Math.ceil(len / maxBay);
      for (let i = 1; i < n; i++) pts.push(a + (len * i) / n);
    } else if (len > 1.4 && a > min + 0.05 && b < max - 0.05) {
      pts.push((a + b) / 2);
    }
  }
  pts.sort((a, b) => a - b);
  const out = [];
  for (const p of pts) if (!out.length || Math.abs(p - out[out.length - 1]) > 0.25) out.push(+p.toFixed(2));
  if (out[0] !== min) out.unshift(min);
  if (out[out.length - 1] !== max) out.push(max);
  return out;
}

// 벽 하나에 걸린 그림들의 차지 구간(벽 좌표계) — 기둥 배치가 이 구간을 피한다.
function artIntervals(list, wallNames, deps, H, subD, W, zc) {
  const out = [];
  for (const a of list || []) {
    const wName = a.wall || 'Wall-1';
    if (!wallNames.includes(wName)) continue;
    const art = deps.artworks[a.art] || {};
    const h = Math.min(a.height || art.defaultHeight || 2.2, H - 1.2);
    const w = h * (art.ratio || 0.8);
    const u = a.u == null ? 0.5 : a.u;
    if (wName === 'Wall-1' || wName === 'Wall-4') {
      const x = (u - 0.5) * W;
      out.push([x - w / 2, x + w / 2]);
    } else {
      const z = zc + (0.5 - u) * subD;
      out.push([z - w / 2, z + w / 2]);
    }
  }
  return out;
}

function buildPavilionShell(g, opts) {
  const { W, H, subD, zc, steel, mats, zMin, zMax, leftBlocks, rightBlocks } = opts;
  // 옆 유리벽 + 기둥(그림 구간 회피) + 상·하단 레일
  for (const s of [-1, 1]) {
    g.add(box(0.06, H, subD, mats.glass, s * (W / 2 - 0.03), H / 2, zc));
    const blocks = s < 0 ? leftBlocks : rightBlocks;
    for (const z of pavPosts(zMin, zMax, blocks)) {
      // 앞방 셸이 세운 경계(z=pz) 모서리 기둥을 뒷방 셸이 같은 자리에 또 세우면 통째로 겹쳐 z-fighting → 한쪽만 세운다
      if (opts.skipPostMax && Math.abs(z - zMax) < 1e-6) continue;
      g.add(box(0.12, H, 0.12, steel, s * (W / 2 - 0.07), H / 2, z));
    }
    g.add(box(0.1, 0.1, subD, steel, s * (W / 2 - 0.07), H - 0.05, zc));
    g.add(box(0.1, 0.14, subD, steel, s * (W / 2 - 0.07), 0.07, zc));
  }
  // 바깥 끝 유리벽(뒷방의 맨 뒤 벽) + 기둥(그림 구간 회피)
  if (opts.endWallZ != null) {
    const dir = opts.endWallDir || 1;
    const ez = opts.endWallZ;
    g.add(box(W, H, 0.06, mats.glass, 0, H / 2, ez + dir * 0.03));
    for (const x of pavPosts(-W / 2, W / 2, opts.endBlocks || [])) {
      // 양 끝 모서리 기둥은 옆면 셸의 기둥이 이미 세운다 (0.07m 어긋난 이중 기둥 방지)
      if (Math.abs(x) > W / 2 - 0.05) continue;
      g.add(box(0.12, H, 0.12, steel, x, H / 2, ez + dir * 0.07));
    }
    // 양 끝은 옆면 상·하단 레일 안쪽 면(x=±(W/2-0.12))에 닿게 줄여 모서리 겹침을 없앤다
    g.add(box(W - 0.24, 0.1, 0.1, steel, 0, H - 0.05, ez + dir * 0.07));
    g.add(box(W - 0.24, 0.14, 0.1, steel, 0, 0.07, ez + dir * 0.07));
  }
  // 유리 천창 지붕 + 흰 철골 보
  // 보 높이를 서로 다르게(세로 보 H-0.06 / 가로 보 H-0.13) 두어 교차점의 밑면이 같은 평면에서 겹치지 않게 한다.
  const rg = new THREE.Mesh(new THREE.PlaneGeometry(W, subD), new THREE.MeshStandardMaterial({
    color: '#e8f6fb', transparent: true, opacity: 0.14, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false
  }));
  rg.rotation.x = Math.PI / 2; rg.position.set(0, H, zc);
  g.add(rg);
  const nx = Math.max(4, Math.round(W / 3.2)), nz = Math.max(3, Math.round(subD / 3.0));
  for (let i = 0; i <= nx; i++) g.add(box(0.08, 0.1, subD, steel, -W / 2 + (W / nx) * i, H - 0.06, zc));
  for (let i = 0; i <= nz; i++) {
    // 경계(z=pz)의 가로 보는 앞방 셸이 이미 놓았다
    if (opts.skipBeamMax && i === nz) continue;
    g.add(box(W, 0.1, 0.08, steel, 0, H - 0.13, zMin + (subD / nz) * i));
  }
}

function buildSuite(slot, layout, mats, deps) {
  const r = slot.room;
  const W = r.width, D = r.depth, H = r.height || 6;
  const fd = r.frontDepth, bd = r.backDepth;
  const pz = D / 2 - fd;                 // 경계벽 z (앞뒤 깊이가 같으면 0)
  const zF = pz + fd / 2, zB = pz - bd / 2;
  const frontId = slot.id, backId = slot.id + '-b';
  const fpal = r.palette, bpal = r.backPalette || r.palette;
  const ftheme = r.theme || r.preset, btheme = r.backTheme || 'kinder';
  const glassFront = !!r.glass;
  const frontInfo = slot.front || { name: slot.name, shortName: slot.shortName, line: '' };
  const backInfo = slot.back || { name: slot.name + ' 2', shortName: '' };
  const t = 0.3;
  const g = new THREE.Group(); g.name = slot.id;
  const zEnt = D / 2;

  // ── 바닥 & 천장 ─────────────────────────────────────
  const floorF = new THREE.Mesh(new THREE.PlaneGeometry(W, fd), suiteFloorMat(ftheme, fpal, W, fd));
  floorF.rotation.x = -Math.PI / 2; floorF.position.set(0, 0, zF); g.add(floorF);
  const floorB = new THREE.Mesh(new THREE.PlaneGeometry(W, bd), suiteFloorMat(btheme, bpal, W, bd));
  floorB.rotation.x = -Math.PI / 2; floorB.position.set(0, 0, zB); g.add(floorB);
  // 유리 온실(glass)은 앞방·뒷방 모두 천장 대신 유리 천창(suiteTheme 에서가 아니라 아래 파빌리온 셸에서)을 쓴다.
  if (!glassFront) {
    const ceilF = new THREE.Mesh(new THREE.PlaneGeometry(W, fd),
      new THREE.MeshStandardMaterial({ color: fpal.ceiling || '#f0ece2', roughness: 0.96 }));
    ceilF.rotation.x = Math.PI / 2; ceilF.position.set(0, H, zF); g.add(ceilF);
    const ceilB = new THREE.Mesh(new THREE.PlaneGeometry(W, bd),
      new THREE.MeshStandardMaterial({ color: bpal.ceiling || '#f0ece2', roughness: 0.96 }));
    ceilB.rotation.x = Math.PI / 2; ceilB.position.set(0, H, zB); g.add(ceilB);
  }

  // ── 옆벽 · 뒤벽 · 입구벽 ────────────────────────────
  const fWallMat = suiteWallMat(fpal, ftheme, W), bWallMat = suiteWallMat(bpal, btheme, W);
  const pavSteel = glassFront ? new THREE.MeshStandardMaterial({ color: '#f4f8f7', roughness: 0.45, metalness: 0.2 }) : null;
  if (glassFront) {
    // 5관 유리 온실: 앞방·뒷방(그리고 향후 확장방)을 모두 유리 파빌리온 셸로 짓는다.
    // 앞방: 유리 옆벽·유리 천창 / 그림(옆벽) 구간을 피해 세운 흰 철골 기둥.
    const fLeft = artIntervals(r.artworks, ['Wall-3'], deps, H, fd, W, zF);
    const fRight = artIntervals(r.artworks, ['Wall-2'], deps, H, fd, W, zF);
    buildPavilionShell(g, { W, H, subD: fd, zc: zF, zMin: pz, zMax: zEnt, leftBlocks: fLeft, rightBlocks: fRight, steel: pavSteel, mats });
    // 뒷방: 유리 옆벽·바깥 유리벽·유리 천창 / 5-2 그림 구간도 기둥이 가로지르지 않는다.
    const bLeft = artIntervals(r.backArtworks, ['Wall-3'], deps, H, bd, W, zB);
    const bRight = artIntervals(r.backArtworks, ['Wall-2'], deps, H, bd, W, zB);
    const bEnd = artIntervals(r.backArtworks, ['Wall-1'], deps, H, bd, W, zB);
    buildPavilionShell(g, {
      W, H, subD: bd, zc: zB, zMin: -D / 2, zMax: pz, leftBlocks: bLeft, rightBlocks: bRight,
      steel: pavSteel, mats, endWallZ: -D / 2, endWallDir: 1, endBlocks: bEnd,
      skipPostMax: true, skipBeamMax: true
    });
  } else {
    g.add(box(t, H, fd, fWallMat, -W / 2 - t / 2, H / 2, zF));
    g.add(box(t, H, fd, fWallMat, W / 2 + t / 2, H / 2, zF));
    // 앞방 걸레받이·천장 몰딩 (통일 뼈대)
    const trimF = new THREE.MeshStandardMaterial({ color: fpal.trim, roughness: 0.7 });
    // 옆벽 걸레받이·몰딩은 경계벽(z=pz) 끝면·경계벽 걸레받이와 겹치지 않게 경계벽 앞면(pz+0.15)부터 시작한다
    for (const s of [-1, 1]) g.add(box(0.06, 0.14, fd - 0.15, trimF, s * (W / 2 - 0.03), 0.07, zF + 0.075));
    for (const s of [-1, 1]) g.add(box(0.1, 0.12, fd - 0.15, trimF, s * (W / 2 - 0.05), H - 0.2, zF + 0.075));
    // 뒷방 옆벽 · 뒤벽
    g.add(box(t, H, bd, bWallMat, -W / 2 - t / 2, H / 2, zB));
    g.add(box(t, H, bd, bWallMat, W / 2 + t / 2, H / 2, zB));
    g.add(box(W + t * 2, H, t, bWallMat, 0, H / 2, -D / 2 - t / 2));
    const trimB = new THREE.MeshStandardMaterial({ color: bpal.trim, roughness: 0.7 });
    // 뒷벽 걸레받이(깊이 0.06)·몰딩(깊이 0.10) 끝에 맞춰 옆벽 트림 시작점을 각각 -D/2+0.06 / -D/2+0.10 으로,
    // 경계벽 쪽은 pz-0.15 에서 끝낸다 → 모서리 이중 겹침 없음
    for (const s of [-1, 1]) g.add(box(0.06, 0.14, bd - 0.21, trimB, s * (W / 2 - 0.03), 0.07, zB - 0.045));
    g.add(box(W, 0.14, 0.06, trimB, 0, 0.07, -D / 2 + 0.03));
    for (const s of [-1, 1]) g.add(box(0.1, 0.12, bd - 0.25, trimB, s * (W / 2 - 0.05), H - 0.2, zB - 0.025));
    g.add(box(W, 0.12, 0.1, trimB, 0, H - 0.2, -D / 2 + 0.05));
  }

  // 입구벽 (+z, 복도와 만나는 벽) — 복도 문 개구부 4.6m
  const sideW = (W - DOOR_W) / 2;
  // 문 위 벽(유리·일반 공통)은 상인방 프레임 윗면이 아니라 2cm 위에서 시작한다 —
  // 상인방 밑면(y=DOOR_H)과 문 위 벽 밑면(y=DOOR_H)이 같은 평면에서 z-fighting 하던 문제 제거.
  const doorTopH = H - DOOR_H - 0.02;
  if (glassFront) {
    // 입구 유리 옆패널은 옆 유리벽 안쪽 면(x=±(W/2-0.06))에 닿지 않게 6cm 물린다
    const sideGl = sideW - 0.06;
    g.add(box(sideGl, H, 0.06, mats.glass, -(DOOR_W / 2 + sideGl / 2), H / 2, zEnt - 0.03));
    g.add(box(sideGl, H, 0.06, mats.glass, (DOOR_W / 2 + sideGl / 2), H / 2, zEnt - 0.03));
    g.add(box(DOOR_W, doorTopH, 0.06, mats.glass, 0, DOOR_H + 0.02 + doorTopH / 2, zEnt - 0.03));
    // 입구 유리벽 철골 기둥(문 개구부 좌우 틈에만 — 양 끝 모서리 기둥은 옆면 셸이 이미 세운다)
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? -W / 2 : DOOR_W / 2, x1 = sx < 0 ? -DOOR_W / 2 : W / 2;
      for (const x of pavPosts(x0, x1, [], 3.8)) {
        if (Math.abs(x) > W / 2 - 0.05) continue;
        g.add(box(0.12, H, 0.12, pavSteel, x, H / 2, zEnt - 0.07));
      }
      // 상·하단 레일은 옆벽 상·하단 레일(안쪽 면 W/2-0.12)에 닿게 여기서 줄여 모서리 겹침을 없앤다
      const railW = W / 2 - 0.12 - DOOR_W / 2, railX = sx * (DOOR_W / 2 + railW / 2);
      g.add(box(railW, 0.1, 0.1, pavSteel, railX, H - 0.05, zEnt - 0.07));
      g.add(box(railW, 0.14, 0.1, pavSteel, railX, 0.07, zEnt - 0.07));
    }
    g.add(box(DOOR_W, 0.1, 0.1, pavSteel, 0, H - 0.05, zEnt - 0.07));
  } else {
    g.add(box(sideW, H, t, fWallMat, -(DOOR_W / 2 + sideW / 2), H / 2, zEnt + t / 2));
    g.add(box(sideW, H, t, fWallMat, (DOOR_W / 2 + sideW / 2), H / 2, zEnt + t / 2));
    g.add(box(DOOR_W, doorTopH, t, fWallMat, 0, DOOR_H + 0.02 + doorTopH / 2, zEnt + t / 2));
  }
  if (!slot.outdoor) {
    const frameMat = new THREE.MeshStandardMaterial({ color: fpal.trim || '#b9a887', roughness: 0.7 });
    // 문틀 기둥 안쪽 면을 개구부로 1.5cm 들여(x=±(W/2-0.015)) 입구벽 끝면·복도벽 안쪽 면과 같은 평면을 피한다
    const jambX = DOOR_W / 2 + 0.1 - 0.015;
    g.add(box(0.2, DOOR_H, 0.44, frameMat, -jambX, DOOR_H / 2, zEnt + 0.04));
    g.add(box(0.2, DOOR_H, 0.44, frameMat, jambX, DOOR_H / 2, zEnt + 0.04));
    g.add(box(DOOR_W + 0.44, 0.24, 0.44, frameMat, 0, DOOR_H + 0.12, zEnt + 0.04));  // 끝면이 복도벽 바깥면(x=±2.50)과 겹치지 않게 2cm 넓힘
    const label = signPlane(slot.name, slot.model, 3.8, 0.72, 0);
    label.position.set(0, DOOR_H + 0.78, zEnt - 0.18);
    label.rotation.y = Math.PI;
    g.add(label);
  }

  // ── 경계벽 + 비밀 문 ────────────────────────────────
  // 1~4관: 정면 벽 중앙은 대표 작품, 비밀 문은 한쪽 옆(오른쪽 코너 쪽)에 아담한 크기로.
  // 5관(유리 온실): 가운데 독립 가벽 + 양옆 틈의 유리문 2개.
  const isGlassPart = r.doorType === 'glass-door';
  const doorTitle = slot.doorTitle || (slot.gemName ? `${slot.gemName}의 비밀 문` : '비밀의 문');
  let door;
  if (isGlassPart) {
    const pw = (r.partition && r.partition.width) || Math.min(W - 7.4, 11.6);
    const ph = (r.partition && r.partition.height) || Math.min(H - 1.6, 5.2);
    const partMat = new THREE.MeshStandardMaterial({ color: '#f7f5f0', roughness: 0.88 });
    const capMat = new THREE.MeshStandardMaterial({ color: '#d9ddd8', roughness: 0.6 });
    // 중앙 독립 가벽(양옆에 통로 틈을 남긴다)
    g.add(box(pw, ph - 0.08, 0.24, partMat, 0, 0.08 + (ph - 0.08) / 2, pz));  // 하단 캡(0..0.1) 안에서 시작해 밑면 겹침 제거
    g.add(box(pw + 0.14, 0.1, 0.34, capMat, 0, ph + 0.05, pz));
    g.add(box(pw + 0.2, 0.1, 0.4, capMat, 0, 0.05, pz));
    for (const s of [-1, 1]) g.add(box(0.07, ph - 0.2, 0.3, capMat, s * (pw / 2 - 0.05), ph / 2, pz));
    // 양옆 틈(가벽과 유리 옆벽 사이)의 유리문 2개
    const gapW = W / 2 - pw / 2 - 0.06;
    const gapX = pw / 2 + gapW / 2;
    const dw = Math.min(r.glassDoorW || 2.6, gapW - 0.7);
    const dh = r.glassDoorH || 3.0;
    const gaps = [
      { x: -gapX, w: gapW, doorW: dw, doorH: dh },
      { x: gapX, w: gapW, doorW: dw, doorH: dh }
    ];
    door = buildDoubleGlassDoors(slot, { pz, roomHeight: H, gaps, title: doorTitle });
    slot._doorGaps = door.gaps;
    slot._doorX = null;
  } else {
    const dw = r.doorW || 2.2, dh = r.doorH || 2.5;
    const dx = r.doorX != null ? r.doorX : (W / 2 - 2.0);
    const x0 = -W / 2, x1 = dx - dw / 2, x2 = dx + dw / 2, x3 = W / 2;
    const segs = [[x0, x1], [x2, x3]].filter(([a, b]) => b - a > 0.02);
    const trimF2 = new THREE.MeshStandardMaterial({ color: fpal.trim, roughness: 0.7 });
    for (const [a, b] of segs) {
      const sw = b - a, cx = (a + b) / 2;
      g.add(box(sw, H, 0.14, fWallMat, cx, H / 2, pz + 0.08));
      g.add(box(sw, H, 0.14, bWallMat, cx, H / 2, pz - 0.08));
      // 경계벽 걸레받이: 옆벽 걸레받이(벽 끝에서 0.06~0.10m)·비밀 문 문틀 기둥(개구부 안쪽 1.5cm)과 겹치지 않게 양 끝을 물린다
      const ta = a + (Math.abs(a - x0) < 1e-6 ? 0.08 : 0.03);
      const tb = b - (Math.abs(b - x3) < 1e-6 ? 0.08 : 0.03);
      if (tb - ta > 0.05) g.add(box(tb - ta, 0.14, 0.06, trimF2, (ta + tb) / 2, 0.07, pz + 0.17));
    }
    // 문 위 경계벽은 개구부 상단(y=dh)에서 시작한다. 비밀 문 상인방 밑면은 그보다 2cm 위(H+0.14-0.12)라 같은 평면이 아니다.
    const topH = H - dh;
    g.add(box(dw, topH, 0.14, fWallMat, dx, dh + topH / 2, pz + 0.08));
    g.add(box(dw, topH, 0.14, bWallMat, dx, dh + topH / 2, pz - 0.08));
    door = buildSecretDoor(slot, { pz, x: dx, width: dw, height: dh, title: doorTitle });
    slot._doorGaps = door.gaps;
    slot._doorX = dx;
  }
  g.add(door.group);
  if (door.hits) {
    door.hits.forEach((h, i) => deps.interactives.push({
      mesh: h, kind: 'door', label: '비밀의 문',
      pick: { kind: 'door', slotId: slot.id, doorX: door.gaps[i] ? door.gaps[i].x : 0 }
    }));
  } else {
    deps.interactives.push({
      mesh: door.hit, kind: 'door', label: '비밀의 문',
      pick: { kind: 'door', slotId: slot.id, doorX: door.x || 0 }
    });
  }
  deps.doors = deps.doors || {};
  deps.doors[slot.id] = door;

  // ── 입구 아치 몰딩 (통일 뼈대) — 복도 쪽에서 보이는 아치 —
  const archTrim = new THREE.MeshStandardMaterial({ color: fpal.trim || '#b9a887', roughness: 0.7 });
  for (const s of [-1, 1]) g.add(box(0.26, DOOR_H, 0.3, archTrim, s * (DOOR_W / 2 + 0.42), DOOR_H / 2, zEnt + 0.02));

  // ── 테마별 프리셋(조명·가구·장식) ─────────────────────
  const mkLight = (zoneId) => (light, base) => addLight(g, deps, zoneId, light, base);
  const addArtList = (list, zoneId, subD, zc, theme) => {
    for (const a of list || []) {
      const art = deps.artworks[a.art];
      if (!art) continue;
      const pl = wallPlacementSub(W, subD, H, zc, a.wall, a.u, a.v, a.height);
      // 앞방의 Wall-1 은 두께 있는 경계벽(비밀 문 벽)이라 벽 표면 앞으로 살짝 띄운다
      if (!/-b$/.test(zoneId) && (a.wall || 'Wall-1') === 'Wall-1') pl.pos.z += 0.14;
      const h = Math.min(a.height || art.defaultHeight || 2.2, H - 1.2);
      pl.pos.y = hangHeight(H, h, a.v);
      const frame = buildArtworkFrame({ ...art, id: a.art }, a.style || 'gold', h, mats);
      frame.position.copy(pl.pos);
      frame.rotation.y = pl.rotY;
      frame.userData.zoneId = zoneId;
      if (theme === 'pavilion' || theme === 'flowerhall') {
        const bw = h * (art.ratio || 0.8) + 0.5, bh = h + 0.5;
        const backing = box(bw, bh, 0.06,
          new THREE.MeshStandardMaterial({ color: theme === 'flowerhall' ? '#fdf8f4' : '#ffffff', roughness: 0.82 }), 0, 0, -0.035);
        frame.add(backing);
      }
      g.add(frame);
      deps.interactiveArt.push({ artId: a.art, mesh: frame.userData.plane, zoneId, frame });
    }
  };

  // 조명·장식 — 각 방 테마. 셰이더 부담을 줄이려 방(zone)마다 주 조명 1개만 실제로 켠다(나머지는 분위기용 생략).
  const mkLightOnce = (zoneId) => {
    let used = false;
    return (light, base) => {
      if (used) return;
      used = true;
      addLight(g, deps, zoneId, light, base * 1.3);
    };
  };
  suiteTheme(ftheme, { g, W, subD: fd, H, zc: zF, pal: fpal, zoneId: frontId, slot, mats, deps, artworks: r.artworks || [], r, mkLight: mkLightOnce(frontId) });
  suiteTheme(btheme, { g, W, subD: bd, H, zc: zB, pal: bpal, zoneId: backId, slot, mats, deps, artworks: r.backArtworks || [], r, mkLight: mkLightOnce(backId) });

  // 작품 — 앞방·뒷방 분리(뒷방은 진입 시 지연 로딩)
  addArtList(r.artworks, frontId, fd, zF, ftheme);
  addArtList(r.backArtworks, backId, bd, zB, btheme);

  // 벤치
  const addBenches = (list, zoneId) => {
    for (const b of list || []) {
      const bench = buildBench(b.len || 3.2, { back: false }, mats);
      bench.position.set(b.pos[0], 0, b.pos[1]);
      bench.rotation.y = (b.rotYDeg || 0) * D2R;
      g.add(bench);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(b.len || 3.2, 1.0, 0.9), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(b.pos[0], 0.5, b.pos[1]);
      hit.rotation.y = bench.rotation.y;
      g.add(hit);
      deps.seats.push({
        hit, seatPos: V(b.pos[0], 0.52, b.pos[1]),
        facing: bench.rotation.y + Math.PI, label: b.label || '벤치', zoneId, len: b.len || 3.2, view: b.view || ''
      });
    }
  };
  addBenches(r.benches, frontId);
  addBenches(r.backBenches, backId);

  // 존 등록 (앞방 · 뒷방)
  deps.zones[frontId] = {
    id: frontId, slotId: slot.id, name: frontInfo.name || slot.name, shortName: frontInfo.shortName || slot.shortName || slot.name,
    group: g, center: [0, 0], localCenter: [0, zF], kind: 'room', preset: r.preset, zone: 'front',
    radius: Math.max(W, fd) / 2, index: slot.index, model: slot.model, line: frontInfo.line || '', hallKey: slot.gem
  };
  deps.zones[backId] = {
    id: backId, slotId: slot.id, name: backInfo.name || `${slot.name} 2`, shortName: backInfo.shortName || backInfo.name,
    group: g, center: [0, 0], localCenter: [0, zB], kind: 'room', preset: r.preset, zone: 'back',
    radius: Math.max(W, bd) / 2, index: backInfo.index || '', model: backInfo.name || slot.model, line: backInfo.line || '', hallKey: slot.gem,
    backOf: slot.id
  };

  // 보행 영역 (문 앞뒤로 0.42m 겹치게 해 문을 자연스럽게 통과)
  deps.areas.push({ kind: 'rect', key: frontId, zoneId: frontId, c: [0, zF], halfW: W / 2 - 0.55, halfD: fd / 2 + 0.42, rotY: 0, local: true });
  deps.areas.push({ kind: 'rect', key: backId, zoneId: backId, c: [0, zB], halfW: W / 2 - 0.55, halfD: bd / 2 + 0.42, rotY: 0, local: true });
  slot._pz = pz;
  return g;
}

/* ── 방 테마: 벽 색·질감은 buildSuite 에서, 여기서는 조명·장식 ──────── */
function suiteTheme(theme, ctx) {
  const { g, W, subD, H, zc, pal, zoneId, slot, mats, deps, artworks, r, mkLight } = ctx;
  // 성능을 위해 그림별 스포트라이트 대신 방당 1~2개의 포인트 조명으로 분위기를 만든다 (조명은 거리 리깅으로 세기가 조절된다).
  const spotArt = () => { };
  if (theme === 'uffizi') {
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 3.6), new THREE.MeshStandardMaterial({ color: '#6b4a35', roughness: 1 }));
    rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.012, zc + 0.6); g.add(rug);
    // (창문 메시 제거 — 벽 그림과 겹쳐 보이던 플레이스홀더 창문)
    const warm = new THREE.PointLight('#ffd9a0', 1, 24, 1.5); warm.position.set(-2, 4.2, zc + 1.6); mkLight(warm, 55);
    const cool = new THREE.PointLight('#d3e3ff', 1, 24, 1.5); cool.position.set(4.5, 3.4, zc - 2.2); mkLight(cool, 34);
  } else if (theme === 'kinder') {
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.4), new THREE.MeshStandardMaterial({ color: '#d9a3a8', roughness: 1 }));
    rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.012, zc + 0.4); g.add(rug);
    // 천장에 매단 색종이 모빌
    const cols = ['#f2a04e', '#e86a8a', '#6aa8e8', '#7cc27a', '#d69a4e'];
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.7 }));
      b.position.set(Math.cos(a) * 1.5, H - 1.1 - (i % 3) * 0.3, zc + Math.sin(a) * 1.0);
      g.add(b);
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.0 + (i % 3) * 0.3, 4), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4 }));
      str.position.set(b.position.x, b.position.y + 0.55 + (i % 3) * 0.15, b.position.z); g.add(str);
    }
    const w1 = new THREE.PointLight('#ffe1b8', 1, 24, 1.5); w1.position.set(-2.5, 4.0, zc + 1.2); mkLight(w1, 50);
    const w2 = new THREE.PointLight('#ffd0e0', 1, 24, 1.5); w2.position.set(3.0, 3.8, zc - 1.5); mkLight(w2, 42);
  } else if (theme === 'orsay') {
    // (창문 메시 제거 — '창문이 그림과 겹쳐 보인다' 피드백으로 벽 그림과 겹치던 창문·플레이스홀더 그림을 모두 뻈다)
    const warm = new THREE.PointLight('#ffd9a0', 1, 24, 1.5); warm.position.set(-3.5, 3.8, zc + 1.2); mkLight(warm, 50);
    const fill = new THREE.PointLight('#b9c6d8', 1, 20, 1.5); fill.position.set(0, 3.2, zc + 1.8); mkLight(fill, 28);
  } else if (theme === 'starry') {
    // 별이 내려앉은 밤하늘 천장
    let sd = 11;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const starGeo = new THREE.SphereGeometry(1, 6, 5);
    const starMatA = new THREE.MeshBasicMaterial({ color: '#fff6c8', toneMapped: false });
    const starMatB = new THREE.MeshBasicMaterial({ color: '#bcd2ff', toneMapped: false });
    for (let i = 0; i < 24; i++) {
      const r0 = 0.035 + rnd() * 0.05;
      const st = new THREE.Mesh(starGeo, i % 4 ? starMatA : starMatB);
      st.scale.setScalar(r0);
      st.position.set((rnd() - 0.5) * (W - 2), H - 0.5 - rnd() * 1.8, zc + (rnd() - 0.5) * (subD - 2));
      g.add(st);
    }
    const moon = new THREE.PointLight('#9fb6ff', 1, 24, 1.5); moon.position.set(-3, 3.8, zc); mkLight(moon, 40);
    const starLight = new THREE.PointLight('#fff2c2', 1, 22, 1.5); starLight.position.set(3.5, 3.4, zc - 1.5); mkLight(starLight, 36);
  } else if (theme === 'met') {
    // 낮은 목재 마루 + 한지 벽 + 부드러운 소프트 조명
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(W - 4, 0.12), new THREE.MeshBasicMaterial({ color: '#f6ecd2', toneMapped: false }));
    strip.rotation.x = Math.PI / 2; strip.position.set(0, H - 0.07, zc - subD / 2 + 2.0); g.add(strip);
    const wash = new THREE.PointLight('#ffeccd', 1, 22, 1.45); wash.position.set(0, H - 1.3, zc - subD / 4); mkLight(wash, 44);
    const low = new THREE.PointLight('#fff4e2', 1, 20, 1.5); low.position.set(0, 2.8, zc + 2.0); mkLight(low, 32);
    spotArt('#ffefcf', 80);
  } else if (theme === 'season') {
    // 계절 바람 — 밝은 연두빛 벽, 낮빛 조명 (창문 메시는 벽 그림과 겹쳐서 제거)
    const sun = new THREE.PointLight('#f4ffe6', 1, 26, 1.5); sun.position.set(3, 4.2, zc + 1.5); mkLight(sun, 44);
    const warm = new THREE.PointLight('#fff0cc', 1, 22, 1.5); warm.position.set(-3, 3.6, zc - 2.0); mkLight(warm, 34);
    // 작은 화분 2개
    for (const s of [-1, 1]) {
      g.add(box(1.5, 0.5, 0.6, new THREE.MeshStandardMaterial({ color: '#b9a98b', roughness: 0.9 }), s * (W / 2 - 1.4), 0.25, zc - subD / 2 + 0.45));
      g.add(clusterFlowers(s * (W / 2 - 1.4), zc - subD / 2 + 0.45, 1.3, 0.45, 12, 0.52));
    }
  } else if (theme === 'moma') {
    for (const pl of r.plinths || []) {
      const px = pl.pos[0], lz = pl.pos[1];   // plinths.pos 는 슬롯 로컬 좌표(앞방 0..fd)
      const ph = pl.type === 'knot' ? 0.95 : 0.9;
      const base = box(0.85, ph, 0.85, new THREE.MeshStandardMaterial({ color: '#f0efec', roughness: 0.8 }), px, ph / 2, lz);
      g.add(base);
      const sh = blobShadow(0.7, 0.2); sh.position.set(px, 0.02, lz); g.add(sh);
      const obj = new THREE.Group();
      if (pl.type === 'knot') {
        const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.28, 0.095, 70, 12), mats.bronze);
        knot.position.y = 0.42; knot.rotation.x = 0.5; obj.add(knot);
      } else {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.085, 14, 36), new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.5 }));
        ring.position.y = 0.44; ring.rotation.y = 0.6; obj.add(ring);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 12), mats.black);
        ball.position.set(0.15, 0.2, 0.1); obj.add(ball);
      }
      obj.position.set(px, ph, lz); g.add(obj);
    }
    const a1 = new THREE.PointLight('#ffffff', 1, 26, 1.4); a1.position.set(-3, H - 1.3, zc + 1.5); mkLight(a1, 58);
    const a2 = new THREE.PointLight('#f2f6ff', 1, 26, 1.4); a2.position.set(3.5, H - 1.3, zc - 1.5); mkLight(a2, 54);
  } else if (theme === 'dream') {
    // 꿈과 동물원 — 보랏빛 트와일라이트, 떠 있는 별·행성
    let sd = 23;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const cols = ['#ffd86b', '#c9a0ff', '#8fd0ff', '#ff9ecb'];
    const plGeo = new THREE.SphereGeometry(1, 10, 8);
    const plMats = cols.map((c2) => new THREE.MeshStandardMaterial({ color: c2, emissive: c2, emissiveIntensity: 0.5, roughness: 0.5 }));
    for (let i = 0; i < 8; i++) {
      const pl = new THREE.Mesh(plGeo, plMats[i % 4]);
      pl.scale.setScalar(0.12 + rnd() * 0.12);
      pl.position.set((rnd() - 0.5) * (W - 5), 2.8 + rnd() * 2.2, zc + (rnd() - 0.5) * (subD - 4));
      g.add(pl);
    }
    const p1 = new THREE.PointLight('#c9b0ff', 1, 24, 1.5); p1.position.set(-3, 4.0, zc + 1.5); mkLight(p1, 42);
    const p2 = new THREE.PointLight('#8fa8ff', 1, 24, 1.5); p2.position.set(3, 3.6, zc - 2.0); mkLight(p2, 38);
    const p3 = new THREE.PointLight('#f4ecff', 1, 22, 1.5); p3.position.set(0, 4.2, zc + 2.0); mkLight(p3, 30);
  } else if (theme === 'pavilion') {
    // 유리 온실 — 유리 외벽·천창·철골 기둥은 buildSuite 의 buildPavilionShell 이 담당한다.
    // 여기서는 화단·가벽 위 전시 명판·햇빛만 더한다.
    for (const bd of r.flowerBeds || []) {
      const bz = bd.pos[1];   // flowerBeds.pos 는 슬롯 로컬 좌표(앞방 0..fd)
      const [bw, bd2] = bd.size;
      g.add(box(bw, 0.5, bd2, new THREE.MeshStandardMaterial({ color: '#b9a98b', roughness: 0.9 }), bd.pos[0], 0.25, bz));
      g.add(box(bw - 0.16, 0.06, bd2 - 0.16, new THREE.MeshStandardMaterial({ color: '#4c3a26', roughness: 1 }), bd.pos[0], 0.5, bz));
      g.add(clusterFlowers(bd.pos[0], bz, bw - 0.3, bd2 - 0.3, 26, 0.53));
    }
    if (r.exhibition) {
      const partH = (r.partition && r.partition.height) || Math.min(H - 1.6, 5.2);
      const sign = signPlane(r.exhibition.title, r.exhibition.note, 3.9, 0.72, 0);
      sign.position.set(0, Math.min(H - 0.7, partH + 0.46), zc - subD / 2);
      g.add(sign);
    }
    const sun = new THREE.DirectionalLight('#fff6e2', 1);
    sun.position.set(-7, 16, zc + 6); sun.target.position.set(0, 0, zc);
    g.add(sun.target); mkLight(sun, 1.15);

  } else if (theme === 'flowerhall') {
    // 세계 꽃 거장전 — 5-2(와 이후 5-3·5-4 확장방)도 5-1 과 이어지는 유리 온실 파빌리온이다.
    // 유리 외벽·천창·철골 기둥은 buildPavilionShell 이 짓고, 여기서는 매단 꽃 공·꽃 화분·화단·햇빛을 더한다.
    for (let i = 0; i < 4; i++) {
      const hang = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8),
        new THREE.MeshStandardMaterial({ color: ['#ffd0e0', '#ffe6a8', '#e0b8ff', '#ffc4c4'][i], emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.5 }));
      hang.position.set(-4.5 + i * 3.0, H - 1.3 - (i % 2) * 0.4, zc + (i % 2 ? -1.5 : 1.0));
      g.add(hang);
    }
    for (const s of [-1, 1]) {
      g.add(box(1.7, 0.5, 0.65, new THREE.MeshStandardMaterial({ color: '#e6cfd4', roughness: 0.9 }), s * (W / 2 - 1.5), 0.25, zc - subD / 2 + 0.5));
      g.add(clusterFlowers(s * (W / 2 - 1.5), zc - subD / 2 + 0.5, 1.5, 0.5, 14, 0.52));
    }
    for (const bd of r.backFlowerBeds || []) {
      const [bw, bd2] = bd.size;
      g.add(box(bw, 0.5, bd2, new THREE.MeshStandardMaterial({ color: '#e6cfd4', roughness: 0.9 }), bd.pos[0], 0.25, bd.pos[1]));
      g.add(box(bw - 0.16, 0.06, bd2 - 0.16, new THREE.MeshStandardMaterial({ color: '#4c3a26', roughness: 1 }), bd.pos[0], 0.5, bd.pos[1]));
      g.add(clusterFlowers(bd.pos[0], bd.pos[1], bw - 0.3, bd2 - 0.3, 24, 0.53));
    }
    const sun = new THREE.DirectionalLight('#fff6e2', 1);
    sun.position.set(-7, 16, zc + 6); sun.target.position.set(0, 0, zc);
    g.add(sun.target); mkLight(sun, 1.15);

  } else {
    const l = new THREE.PointLight('#fff4e0', 1, 22, 1.5); l.position.set(0, H - 1.2, zc); mkLight(l, 45);
  }
}

/* ── 슬롯(방 하나) 짓기 ─────────────────────────────────── */
export function buildSlot(slot, layout, mats, deps) {
  const r = slot.room;
  if (!slot.outdoor && r.frontDepth) return buildSuite(slot, layout, mats, deps);
  return buildSlotLegacy(slot, layout, mats, deps);
}

function buildSlotLegacy(slot, layout, mats, deps) {
  const ctx = buildShell(slot, mats, deps);  const { group: g, W, D, H } = ctx;
  const r = slot.room;

  if (r.preset === 'uffizi') presetUffizi(ctx, slot, mats, deps);
  if (r.preset === 'orsay') presetOrsay(ctx, slot, mats, deps);
  if (r.preset === 'met') presetMet(ctx, slot, mats, deps);
  if (r.preset === 'moma') presetMoma(ctx, slot, mats, deps);
  if (r.preset === 'pavilion') presetPavilion(ctx, slot, mats, deps);
  if (r.preset === 'garden') buildGarden(ctx, slot, mats, deps);

  for (const a of r.artworks || []) {
    const art = deps.artworks[a.art];
    if (!art) continue;
    const pl = wallPlacement(r, a.wall, a.u, a.v, a.height);
    const h = Math.min(a.height || art.defaultHeight || 2.2, H - 1.2);
    pl.pos.y = hangHeight(H, h, a.v);
    const frame = buildArtworkFrame({ ...art, id: a.art }, a.style || 'gold', h, mats);
    frame.position.copy(pl.pos);
    frame.rotation.y = pl.rotY;
    frame.userData.zoneId = slot.id;
    g.add(frame);
    deps.interactiveArt.push({ artId: a.art, mesh: frame.userData.plane, zoneId: slot.id, frame });
  }

  for (const b of r.benches || []) {
    const bench = buildBench(b.len || 3.2, { back: !!r.outdoor }, mats);
    bench.position.set(b.pos[0], 0, b.pos[1]);
    bench.rotation.y = (b.rotYDeg || 0) * D2R;
    g.add(bench);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(b.len || 3.2, 1.0, 0.9), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(b.pos[0], 0.5, b.pos[1]);
    hit.rotation.y = bench.rotation.y;
    g.add(hit);
    deps.seats.push({
      hit, seatPos: V(b.pos[0], 0.52, b.pos[1]),
      facing: bench.rotation.y + Math.PI, label: b.label, zoneId: slot.id, len: b.len || 3.2
    });
  }

  if (!deps.lights.some((l) => l.zoneId === slot.id)) {
    const l = new THREE.PointLight('#fff4e0', 1, 22, 1.5);
    l.position.set(0, H - 1.2, 0);
    addLight(g, deps, slot.id, l, 45);
  }

  deps.areas.push({
    kind: 'rect', key: slot.id, zoneId: slot.id,
    c: [0, 0], halfW: W / 2 - 0.55, halfD: D / 2 - 0.55, rotY: 0, local: true
  });
  deps.zones[slot.id] = {
    id: slot.id, name: slot.name, shortName: slot.shortName || slot.name,
    group: g, center: [0, 0], kind: 'room', preset: r.preset,
    radius: Math.max(W, D) / 2, outdoor: !!slot.outdoor, index: slot.index, model: slot.model
  };
  return g;
}

/* ── 미술관을 둘러싼 녹지 (온실 사방이 정원으로 보이게) ────────
   잔디 대지 + 방사형으로 흔어진 나무. 어떤 나무도 방·복도·로툰다 안으로 들어가지 않는다.
   (방 폴리곤에서 4m, 복도 축에서 2.6m, 로툰다에서 2.6m 안쪽은 후보에서 제외)
*/
function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) inside = !inside;
  }
  return inside;
}

function segDist(x, z, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  let t = len2 ? ((x - x1) * dx + (z - z1) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t));
}

function insideOrNear(x, z, poly, margin) {
  if (pointInPoly(x, z, poly)) return true;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if (segDist(x, z, a[0], a[1], b[0], b[1]) < margin) return true;
  }
  return false;
}

function nearCorridor(x, z, slot, margin) {
  const [lx, lz] = worldToLocal(slotTransform(slot), x, z);
  if (Math.abs(lx) > 2.3 + margin) return false;
  const z0 = slot.room.depth / 2 - margin;
  const z1 = slot.distance - 8.1 + margin;
  return lz > z0 && lz < z1;
}

export function buildSurroundings(layout, deps) {
  const g = new THREE.Group();
  g.name = 'surroundings';
  const gardenSlot = layout.slots.find((s) => s.room.preset === 'garden');
  const pal = (gardenSlot && gardenSlot.room.palette) || {};

  // 잔디 대지 (방 바닥 아래에 깔려 실내로 새지 않는다)
  //  큰 단일 폴리곤은 바닥과 depth 정밀도가 부딪히므로 잘게 나눠 깐다
  const grassMap = TEX.grass(pal.grass || '#6f8f4e', pal.grass2 || '#5d7d42');
  grassMap.repeat.set(50, 50);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300, 96, 96),
    new THREE.MeshStandardMaterial({
      map: grassMap, roughness: 1,
      polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4
    }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.08;
  g.add(ground);

  const polys = layout.slots.map((s) => slotCorners(s));
  const R = layout.rotunda.radius;
  let seed = 20261215;
  const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const spots = [];
  for (let r = R + 3.4; r <= 76; r += 3.6) {
    const n = Math.max(10, Math.round((Math.PI * 2 * r) / 6.4));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (rng() - 0.5) * 0.16;
      const rr = r + (rng() - 0.5) * 2.6;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (Math.hypot(x, z) < R + 2.6) continue;
      if (polys.some((p) => insideOrNear(x, z, p, 4.0))) continue;
      if (layout.slots.some((s) => nearCorridor(x, z, s, 2.6))) continue;
      if (rng() > 0.62) continue;
      spots.push({ x, z, h: 2.8 + rng() * 3.0, s: 0.95 + rng() * 0.95 });
    }
  }

  // 유리 파빌리온 둘레에는 바로 바깥에도 키 작은 나무·덤불을 둔다 (창밖이 확실히 정원으로 보이도록)
  const glassSlots = layout.slots.filter((s) => s.room.glass || s.room.preset === 'pavilion');
  for (const slot of glassSlots) {
    const tf = slotTransform(slot);
    const W = slot.room.width, D = slot.room.depth;
    for (let i = 0; i < 90; i++) {
      const lx = (rng() * 2 - 1) * (W / 2 + 9);
      const lz = (rng() * 2 - 1) * (D / 2 + 9);
      if (Math.abs(lx) < W / 2 + 2.6 && Math.abs(lz) < D / 2 + 2.6) continue;   // 방 바로 밖으로
      const [x, z] = localToWorld(tf, lx, lz);
      if (Math.hypot(x, z) < R + 2.6) continue;
      if (polys.some((p) => insideOrNear(x, z, p, 2.4))) continue;
      if (layout.slots.some((s) => nearCorridor(x, z, s, 2.4))) continue;
      spots.push({ x, z, h: 1.7 + rng() * 2.9, s: 0.85 + rng() * 0.95 });
    }
  }

  // 나무는 InstancedMesh 3개로 그린다 (draw call 증가 최소화)
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 1, 5);
  const trunkMat = new THREE.MeshStandardMaterial({ color: pal.bark || '#6b5237', roughness: 0.95 });
  const leafGeo = new THREE.IcosahedronGeometry(1, 0);
  const leafMaterials = [
    new THREE.MeshStandardMaterial({ color: pal.leaf || '#5f8446', roughness: 0.95 }),
    new THREE.MeshStandardMaterial({ color: pal.leafLight || '#7ba05b', roughness: 0.95 })
  ];
  if (spots.length) {
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const leavesA = new THREE.InstancedMesh(leafGeo, leafMaterials[0], spots.length);
    const leavesB = new THREE.InstancedMesh(leafGeo, leafMaterials[1], spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    spots.forEach((p, i) => {
      m.compose(new THREE.Vector3(p.x, p.h / 2, p.z), q, new THREE.Vector3(1, p.h, 1));
      trunks.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(p.x, p.h + p.s * 0.2, p.z), q, new THREE.Vector3(p.s * 1.15, p.s * 0.95, p.s * 1.15));
      leavesA.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(p.x + p.s * 0.55, p.h + p.s * 0.45, p.z - p.s * 0.35), q, new THREE.Vector3(p.s * 0.8, p.s * 0.72, p.s * 0.8));
      leavesB.setMatrixAt(i, m);
    });
    [trunks, leavesA, leavesB].forEach((mesh) => { mesh.frustumCulled = false; g.add(mesh); });
  }

  deps.surroundings = { trees: spots.map((p) => [+p.x.toFixed(1), +p.z.toFixed(1)]), radius: 150 };
  return g;
}

export { buildCorridor, buildBench };