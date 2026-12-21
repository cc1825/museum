// doors.js — 관(館)마다 컨셉이 다른 비밀 문 5종.
// 각 문은 경계벽(z = pz) 가운데 3.4m × 3.3m 개구부를 막고, 관찰 퍼즐 5개를 다 풀면(또는 자유 관람에서 누르면) 열린다.
import * as THREE from '../vendor/three.module.js';

export const SECRET_DOOR_W = 3.4;
export const SECRET_DOOR_H = 3.3;

const D2R = Math.PI / 180;

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  return m;
}
function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  return m;
}
const std = (o) => new THREE.MeshStandardMaterial(o);

function canvasTex(draw, w = 256, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stainedGlassTex(seed) {
  return canvasTex((x, w, h) => {
    x.fillStyle = '#1c1630'; x.fillRect(0, 0, w, h);
    const cols = ['#ff5a7a', '#ffd24a', '#5ad1ff', '#8a6bff', '#5ce08a', '#ff9a3c'];
    let s = seed * 7919;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 26; i++) {
      x.fillStyle = cols[Math.floor(r() * cols.length)];
      x.globalAlpha = 0.55 + r() * 0.4;
      const px = r() * w, py = r() * h, ww = 30 + r() * 70, hh = 20 + r() * 60;
      x.fillRect(px, py, ww, hh);
    }
    x.globalAlpha = 1;
    x.strokeStyle = 'rgba(20,16,30,0.9)'; x.lineWidth = 5;
    for (let i = 0; i < 12; i++) {
      x.beginPath();
      if (i % 2) { x.moveTo(0, i * h / 12); x.lineTo(w, i * h / 12); }
      else { x.moveTo(i * w / 12, 0); x.lineTo(i * w / 12, h); }
      x.stroke();
    }
  });
}

export function buildSecretDoor(slot, opts = {}) {
  const type = slot.room.doorType || 'stone-arch';
  const pz = opts.pz ?? 0;
  const W = opts.width || SECRET_DOOR_W, H = opts.height || SECRET_DOOR_H;
  const dx = opts.x || 0;
  const g = new THREE.Group();
  g.name = `secret-door-${slot.id}`;
  g.position.set(dx, 0, pz);

  const gemColor = slot.gemColor || '#3d6fe6';
  const gold = std({ color: '#c9a558', metalness: 0.75, roughness: 0.32 });
  const white = std({ color: '#f4f2ec', roughness: 0.55, metalness: 0.08 });
  const wood = std({ color: '#6a4a2e', roughness: 0.62 });
  const woodDark = std({ color: '#3f2c1c', roughness: 0.66 });
  const glass = new THREE.MeshStandardMaterial({ color: '#cfeaf2', transparent: true, opacity: 0.22, roughness: 0.06, metalness: 0.05, side: THREE.DoubleSide, depthWrite: false });

  const leaves = [];        // { obj, kind:'pivot'|'slide', dir, open }
  const sockets = [];

  // ── 프레임 (문 종류별) ─────────────────────────────
  function addFrame(mat, thick = 0.22, depth = 0.46, topArch = false) {
    // 문틀 기둥 안쪽 면을 개구부 쪽으로 1.5cm 들여(x=±(W/2-0.015)) 경계벽 끝면(x=±W/2)과의 z-fighting 제거
    const px = W / 2 + thick / 2 - 0.015;
    g.add(box(thick, H, depth, mat, -px, H / 2, 0));
    g.add(box(thick, H, depth, mat, px, H / 2, 0));
    g.add(box(W + thick * 2, 0.24, depth + 0.06, mat, 0, H + 0.14, 0));
    // 문턱 — 기둥 바깥면·앞뒤면과 같은 평면이 되지 않게 폭은 2cm씩, 깊이는 3cm 줄인다
    g.add(box(W + thick * 2 - 0.04, 0.06, depth - 0.03, mat, 0, 0.03, 0));
    if (topArch) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(W / 2 + 0.02, 0.13, 10, 32, Math.PI), mat);
      arch.position.set(0, H - 0.35, depth / 2 - 0.04);
      g.add(arch);
      const arch2 = arch.clone(); arch2.position.z = -depth / 2 + 0.04; g.add(arch2);
    }
  }

  const hallName = slot.gemName || '';
  const plaque = (() => {
    const tex = canvasTex((x, w, h) => {
      x.fillStyle = 'rgba(14,16,22,0.86)'; x.fillRect(0, 0, w, h);
      x.strokeStyle = 'rgba(217,178,113,0.7)'; x.lineWidth = 4; x.strokeRect(8, 8, w - 16, h - 16);
      x.fillStyle = '#f6ecd4'; x.textAlign = 'center';
      x.font = '700 42px "Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';
      x.fillText(opts.title || '방 이름', w / 2, 96);
      // 방 이름만 — 넘버링·'OO의 비밀 문' 문구 없이. 아래에는 관의 보석 점 다섯 개만
      for (let i = 0; i < 5; i++) {
        x.beginPath();
        x.arc(w / 2 + (i - 2) * 26, 138, 7, 0, Math.PI * 2);
        x.fillStyle = gemColor; x.fill();
      }
    }, 420, 180);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.8),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
    m.position.set(0, H + 0.74, 0.24);
    return m;
  })();
  g.add(plaque);
  const plaqueBack = plaque.clone();
  plaqueBack.position.set(0, H + 0.74, -0.24);
  plaqueBack.rotation.y = Math.PI;
  g.add(plaqueBack);

  // ── 문 종류별 ────────────────────────────────────────
  if (type === 'stone-arch') {
    const stone = std({ color: '#b9ad96', roughness: 0.9 });
    addFrame(stone, 0.26, 0.5, true);
    g.add(box(0.42, 0.52, 0.62, stone, 0, H + 0.14, 0));      // 키스톤 (상인방 앞뒤면보다 3cm 돌출 — 같은 평면 방지)
    const leafMat = std({ color: '#5a4530', roughness: 0.62 });
    const panelMat = std({ color: '#7a5c3c', roughness: 0.58 });
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * W / 2, 0, 0);
      const leaf = new THREE.Group();
      leaf.position.x = -side * (W / 4);
      leaf.add(box(W / 2 - 0.04, H - 0.1, 0.16, leafMat, 0, H / 2, 0));
      leaf.add(box(W / 2 - 0.34, H - 0.72, 0.06, panelMat, 0, H / 2, 0.09));
      leaf.add(box(W / 2 - 0.34, H - 0.72, 0.06, panelMat, 0, H / 2, -0.09));
      // 보석 상감
      const inlay = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), std({ color: gemColor, emissive: gemColor, emissiveIntensity: 0.8, metalness: 0.5, roughness: 0.2 }));
      inlay.position.set(0, H * 0.62, 0.13); leaf.add(inlay);
      for (const y of [1.05, 1.65]) leaf.add(box(W / 2 - 0.5, 0.07, 0.1, gold, 0, y, 0.1));
      pivot.add(leaf);
      g.add(pivot);
      leaves.push({ obj: pivot, side, kind: 'pivot' });
    }
  } else if (type === 'brass-velvet') {
    addFrame(gold, 0.24, 0.46);
    const velvet = std({ color: '#7a1626', roughness: 0.92 });
    const velvet2 = std({ color: '#9c1f33', roughness: 0.88 });
    for (const side of [-1, 1]) {
      // 바꿔지 경첩(문틀 양끝)을 축으로 안쪽(-z)으로 여는 두 짝
      const pivot = new THREE.Group();
      pivot.position.set(side * W / 2, 0, 0);
      const grp = new THREE.Group();
      // 두 짝이 문 가운데 x=0 에서 정확히 맞닿게(겹치지 않게) 폭을 6cm 줄이고 중심을 2cm 옮긴다 — 닫힌 문 앞뒤면 z-fighting 제거
      grp.position.set(-side * (W / 4 + 0.03), 0, 0.02);
      grp.add(box(W / 2 - 0.06, H - 0.12, 0.12, velvet, 0, H / 2, 0));
      // 수직 벨벳 골: 두 짝이 만나는 가운데(x=0)에서 서로 겹치지 않게 문짝 폭 안(lw = W/2-0.06)에 균등 배치
      for (let i = 0; i < 4; i++) grp.add(box(0.08, H - 0.25, 0.05, velvet2, (W / 2 - 0.06) * (-0.375 + i * 0.25), H / 2, 0.08));
      grp.add(box(W / 2 - 0.1, 0.1, 0.15, gold, 0, 0.25, 0.02));
      grp.add(box(W / 2 - 0.1, 0.1, 0.15, gold, 0, H - 0.18, 0.02));
      // 황금 손잡이
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 20), gold);
      handle.position.set(-side * (W / 2 - 0.36), 1.55, 0.12); grp.add(handle);
      // 벨벳 위 보석 브로치
      const brooch = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), std({ color: gemColor, emissive: gemColor, emissiveIntensity: 0.9, metalness: 0.6, roughness: 0.2 }));
      brooch.position.set(0, H * 0.62, 0.12); grp.add(brooch);
      pivot.add(grp);
      g.add(pivot);
      leaves.push({ obj: pivot, side, kind: 'pivot' });
    }
    // 커튼봉
    const rod = cyl(0.05, 0.05, W + 0.8, gold, 0, H + 0.02, 0.16, 12);
    rod.rotation.z = Math.PI / 2; g.add(rod);
  } else if (type === 'hanji-slide') {
    addFrame(woodDark, 0.22, 0.42);
    const paper = std({ color: '#f4ecd8', roughness: 0.9, emissive: '#fff4d8', emissiveIntensity: 0.12 });
    for (const side of [-1, 1]) {
      const grp = new THREE.Group();
      grp.position.set(side * (W / 4), 0, 0.02);
      grp.add(box(W / 2 - 0.04, H - 0.16, 0.07, wood, 0, H / 2, 0.03));
      grp.add(box(W / 2 - 0.2, H - 0.36, 0.03, paper, 0, H / 2, 0.06));
      // 격자 창살
      for (let i = 1; i < 4; i++) grp.add(box(0.05, H - 0.3, 0.05, wood, -W / 4 + i * (W / 4) / 4 * 1.0, H / 2, 0.075));
      // 가로그리는 세로살(z 0.05~0.10)보다 1cm 뒤(z 0.04~0.09)에 두어 교차점 앞뒤면이 같은 평면에서 겹치지 않게 한다
      for (let i = 1; i < 6; i++) grp.add(box(W / 2 - 0.16, 0.05, 0.05, wood, 0, 0.2 + i * (H - 0.4) / 6, 0.065));
      // 문손잡이 · 보석 노리개 (문이 열려 벽 속으로 밀려 들어가면 함께 숨긴다)
      const handle = box(0.09, 0.4, 0.1, gold, -side * 0.26, 1.5, 0.055);
      grp.add(handle);
      const brooch = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), std({ color: gemColor, emissive: gemColor, emissiveIntensity: 0.85, metalness: 0.4, roughness: 0.25 }));
      brooch.position.set(0, H * 0.66, 0.03); grp.add(brooch);
      grp.userData.orn = [handle, brooch];
      g.add(grp);
      leaves.push({ obj: grp, side, kind: 'slide' });
    }
  } else if (type === 'prism-color') {
    addFrame(white, 0.18, 0.36);
    const frameMat = std({ color: '#1c1c22', roughness: 0.5, metalness: 0.3 });
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * W / 2, 0, 0);
      const leaf = new THREE.Group();
      leaf.position.x = -side * (W / 4);
      leaf.add(box(W / 2 - 0.04, H - 0.1, 0.1, frameMat, 0, H / 2, 0));
      const glassMat = new THREE.MeshStandardMaterial({
        map: stainedGlassTex(side + 3), emissive: '#ffffff', emissiveIntensity: 0.22,
        transparent: true, opacity: 0.88, roughness: 0.25, metalness: 0.1
      });
      leaf.add(box(W / 2 - 0.22, H - 0.3, 0.04, glassMat, 0, H / 2, 0.075));
      leaf.add(box(W / 2 - 0.22, H - 0.3, 0.04, glassMat, 0, H / 2, -0.075));
      // 손잡이
      leaf.add(box(0.07, 0.5, 0.16, gold, -side * 0.28, 1.5, 0));
      const brooch = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), std({ color: gemColor, emissive: gemColor, emissiveIntensity: 1.0, metalness: 0.5, roughness: 0.2 }));
      brooch.position.set(0, H * 0.64, 0.1); leaf.add(brooch);
      pivot.add(leaf); g.add(pivot);
      leaves.push({ obj: pivot, side, kind: 'pivot' });
    }
  } else { // glass-door — 5관 가벽 유리문
    const steel = std({ color: '#eef2f2', roughness: 0.35, metalness: 0.35 });
    addFrame(steel, 0.2, 0.4);
    // 가벽 프레임 (유리문 좌우로 낮은 가벽)
    for (const side of [-1, 1]) {
      g.add(box(0.14, H + 0.5, 0.22, steel, side * (W / 2 + 0.2), (H + 0.5) / 2, 0));
    }
    g.add(box(W + 0.6, 0.14, 0.24, steel, 0, H + 0.5, 0));
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * W / 2, 0, 0);
      const leaf = new THREE.Group();
      leaf.position.x = -side * (W / 4);
      // 유리 패널
      leaf.add(box(W / 2 - 0.06, H - 0.1, 0.05, glass, 0, H / 2, 0));
      // 흰 철골 창살
      for (const y of [0.12, H * 0.52, H - 0.08]) leaf.add(box(W / 2 - 0.04, 0.1, 0.1, steel, 0, y, 0));
      for (const x of [-W / 4 + 0.06, 0, W / 4 - 0.06]) leaf.add(box(0.08, H - 0.1, 0.1, steel, x, H / 2, 0));
      // 초록 덩굴 장식(온실)
      const vine = std({ color: '#6a9a5a', roughness: 0.8 });
      for (let i = 0; i < 4; i++) {
        const leafDot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), vine);
        leafDot.position.set(-side * 0.32 + (i % 2) * 0.18, 2.3 + i * 0.16, 0.08);
        leaf.add(leafDot);
      }
      // 손잡이
      leaf.add(box(0.07, 0.6, 0.14, steel, -side * 0.22, 1.45, 0));
      const brooch = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), std({ color: gemColor, emissive: gemColor, emissiveIntensity: 0.9, metalness: 0.5, roughness: 0.2 }));
      brooch.position.set(0, H * 0.66, 0.08); leaf.add(brooch);
      pivot.add(leaf); g.add(pivot);
      leaves.push({ obj: pivot, side, kind: 'pivot' });
    }
  }

  // ── 보석 소켓 5개 (퍼즐을 풀 때마다 하나씩 빛난다) ──
  const socketMatOff = std({ color: '#2a2c33', emissive: '#000000', roughness: 0.4, metalness: 0.4 });
  const socketMatOn = std({ color: gemColor, emissive: gemColor, emissiveIntensity: 1.4, roughness: 0.2, metalness: 0.5 });
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#2a2c33', roughness: 0.4, metalness: 0.4 }));
    const x = (i - 2) * 0.42;
    s.position.set(x, H + 0.3, 0.26);
    g.add(s);
    const s2 = s.clone(); s2.material = s.material; s2.position.z = -0.26; g.add(s2);
    sockets.push(s, s2);
  }
  // 잠금 표시등
  const lockRing = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 8, 28),
    new THREE.MeshBasicMaterial({ color: '#ffb4b4', toneMapped: false, transparent: true, opacity: 0.85 }));
  lockRing.position.set(0, H * 0.5, 0.24);
  g.add(lockRing);

  // 열림 안내 빛
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(W, H),
    new THREE.MeshBasicMaterial({ color: '#ffe7b0', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  glow.position.set(0, H / 2, -0.2);
  g.add(glow);

  // 클릭 판정용 (문 개구부를 덮는 투명 박스)
  const hit = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.5),
    new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(0, H / 2, 0);
  hit.name = `door-hit-${slot.id}`;
  g.add(hit);

  // ── 애니메이션 상태 (프레임 속도와 무관하게 실제 시간 기준으로 열린다) ──
  let progress = 0, target = 0, animating = false;
  let fromP = 0, startedAt = 0, duration = 1.5;
  let solved = 5;

  function apply() {
    const t = progress;
    const e = 1 - Math.pow(1 - t, 3);
    for (const lf of leaves) {
      if (lf.kind === 'pivot') lf.obj.rotation.y = -lf.side * e * 1.48;   // 안쪽(-z)으로 활짝 열기 (벽을 넘지 않게 85°)
      else {
        lf.obj.position.x = lf.side * (W / 4 + e * (W * 0.40));   // 벽 속으로 밀어 넣는 미닫이(포켓)
        if (lf.obj.userData.orn) for (const o of lf.obj.userData.orn) o.visible = e < 0.45;
      }
      lf.obj.visible = true;
    }
    lockRing.material.opacity = 0.75 * (1 - e);
    glow.material.opacity = 0.42 * Math.sin(Math.PI * Math.min(1, t)) + (t >= 1 ? 0.05 : 0);
    plaque.material.opacity = 1;
  }

  function setSolved(n) {
    solved = n;
    for (let i = 0; i < sockets.length; i++) {
      const idx = i % 5;
      const on = idx < n;
      sockets[i].material.color.set(on ? gemColor : '#2a2c33');
      sockets[i].material.emissive.set(on ? gemColor : '#000000');
      sockets[i].material.emissiveIntensity = on ? 1.4 : 0;
    }
  }
  setSolved(solved);

  function setOpen(open, instant) {
    target = open ? 1 : 0;
    if (instant) { progress = target; apply(); animating = false; return; }
    if (Math.abs(progress - target) > 0.001) {
      fromP = progress; startedAt = performance.now(); duration = open ? 1.5 : 1.1;
      animating = true;
    }
  }

  function update() {
    if (!animating) return;
    const t = Math.max(0, Math.min(1, (performance.now() - startedAt) / (duration * 1000)));
    // easeInOut-ish: apply() 가 다시 ease-out 을 입히므로 여기서는 선형 시간으로 진행
    progress = fromP + (target - fromP) * t;
    apply();
    if (t >= 1) { progress = target; animating = false; apply(); }
  }

  return {
    group: g, hit, leaves, sockets, pz, type, x: dx, width: W, height: H,
    gaps: [{ x: dx, w: W }],
    update, setSolved, setOpen,
    get open() { return target >= 0.5; },
    get progress() { return progress; },
    set progress(p) { progress = p; apply(); }
  };
}

/* ── 5관 꽃 온실: 가운데 가벽 양옆의 유리문 2개 (한 쌍의 소켓·애니메이션을 공유) ──
   opts: { pz, roomHeight, gaps: [{ x, w, doorW, doorH }], title }
   gaps[i].w 는 벽과 가벽 사이 틈 전체 폭(유리 고정틀 포함), doorW 는 실제 여닫히는 문 폭. */
export function buildDoubleGlassDoors(slot, opts = {}) {
  const pz = opts.pz ?? 0;
  const roomH = opts.roomHeight || 7;
  const gemColor = slot.gemColor || '#d99a1f';
  const group = new THREE.Group();
  group.name = `secret-glass-doors-${slot.id}`;
  const steel = std({ color: '#eef2f2', roughness: 0.35, metalness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({
    color: '#cfeaf2', transparent: true, opacity: 0.22, roughness: 0.06, metalness: 0.05,
    side: THREE.DoubleSide, depthWrite: false
  });
  const vine = std({ color: '#6a9a5a', roughness: 0.8 });
  const socketOff = () => std({ color: '#2a2c33', roughness: 0.4, metalness: 0.4 });
  const socketOn = () => std({ color: gemColor, emissive: gemColor, emissiveIntensity: 1.4, roughness: 0.2, metalness: 0.5 });

  const units = [];
  for (const gap of opts.gaps || []) {
    const GW = gap.w;                     // 틈 전체 폭
    const DW = gap.doorW || Math.min(2.6, GW - 0.7);
    const DH = gap.doorH || 3.0;
    const G = new THREE.Group();
    G.position.set(gap.x, 0, pz);
    G.name = `glass-doors-${slot.id}-${gap.x}`;

    // 바깥 기둥(양 끝) · 문설주 · 상인방 · 유리 고정틀
    G.add(box(0.12, roomH, 0.18, steel, -GW / 2 + 0.06, roomH / 2, 0));
    G.add(box(0.12, roomH, 0.18, steel, GW / 2 - 0.06, roomH / 2, 0));
    for (const s of [-1, 1]) G.add(box(0.12, DH + 0.2, 0.18, steel, s * (DW / 2 + 0.06), (DH + 0.2) / 2, 0));
    // 상인방은 문설주 바깥면보다 2cm 돌출(DW+0.28), 천장·바닥 레일은 바깥 기둥 안쪽으로 2cm 물림(GW-0.04) → 끝면 겹침 제거
    G.add(box(DW + 0.28, 0.14, 0.2, steel, 0, DH + 0.1, 0));
    G.add(box(GW - 0.04, 0.1, 0.16, steel, 0, roomH - 0.05, 0));
    G.add(box(GW - 0.04, 0.08, 0.26, steel, 0, 0.04, 0));
    // 양옆 고정 유리(문설주와 바깥 기둥 사이)와 문 위 트랜섬 유리
    const sideW = Math.max(0.05, GW / 2 - DW / 2 - 0.12);
    const sideCx = DW / 2 + 0.12 + sideW / 2;
    for (const s of [-1, 1]) G.add(box(sideW, roomH - 0.12, 0.05, glass, s * sideCx, roomH / 2 + 0.02, 0));
    const transH = Math.max(0.1, roomH - (DH + 0.18) - 0.1);
    G.add(box(DW, transH, 0.05, glass, 0, DH + 0.18 + transH / 2, 0));
    // 트랜섬을 나누는 얇은 철골 창살
    G.add(box(DW, 0.06, 0.08, steel, 0, DH + 0.18 + transH * 0.52, 0));  // 세로 창살(z ±0.05)과 앞뒤면이 겹치지 않게 ±0.04
    G.add(box(0.06, transH, 0.1, steel, 0, DH + 0.18 + transH / 2, 0));

    // 여닫는 유리문 두 짝 (경첩 = 좌우 문설주)
    const leaves = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * DW / 2, 0, 0);
      const leaf = new THREE.Group();
      leaf.position.x = -side * (DW / 4);
      const lw = DW / 2 - 0.03;
      leaf.add(box(lw - 0.06, DH - 0.16, 0.05, glass, 0, DH / 2, 0));
      // 흰 철골 창살
      for (const y of [0.1, DH * 0.52, DH - 0.1]) leaf.add(box(lw, 0.08, 0.1, steel, 0, y, 0));
      for (const x of [-lw / 2 + 0.05, 0, lw / 2 - 0.05]) leaf.add(box(0.07, DH - 0.14, 0.08, steel, x, DH / 2, 0));  // 가로살(z ±0.05)과 교차면 겹침 방지, 위·아래 끝은 가로살 안에
      // 초록 덩굴 장식(온실)
      for (let i = 0; i < 4; i++) {
        const leafDot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), vine);
        leafDot.position.set(-side * 0.24 + (i % 2) * 0.18, 2.0 + i * 0.15, 0.07);
        leaf.add(leafDot);
      }
      // 손잡이 (문 가운데 만나는 쪽)
      leaf.add(box(0.06, 0.56, 0.14, steel, -side * (lw / 2 - 0.14), DH * 0.46, 0.06));
      // 가운데 보석 브로치
      const brooch = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0),
        std({ color: gemColor, emissive: gemColor, emissiveIntensity: 0.9, metalness: 0.5, roughness: 0.2 }));
      brooch.position.set(0, DH * 0.7, 0.09);
      leaf.add(brooch);
      pivot.add(leaf);
      G.add(pivot);
      leaves.push({ obj: pivot, side, kind: 'pivot' });
    }

    // 보석 소켓 5개 (문 상인방 위, 양면)
    const sockets = [];
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 0.36;
      for (const zz of [0.13, -0.13]) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), socketOff());
        s.position.set(x, DH + 0.36, zz);
        G.add(s); sockets.push({ mesh: s, idx: i });
      }
    }
    // 잠금 표시등 링 (양면)
    const rings = [];
    for (const zz of [0.12, -0.12]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 28),
        new THREE.MeshBasicMaterial({ color: '#ffb4b4', toneMapped: false, transparent: true, opacity: 0.85 }));
      ring.position.set(0, DH * 0.5, zz);
      G.add(ring); rings.push(ring);
    }
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(DW, DH),
      new THREE.MeshBasicMaterial({ color: '#ffe7b0', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    glow.position.set(0, DH / 2, -0.16);
    G.add(glow);

    const hit = new THREE.Mesh(new THREE.BoxGeometry(DW + 0.1, DH, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, DH / 2, 0);
    hit.name = `door-hit-${slot.id}-${gap.x}`;
    G.add(hit);

    let progress = 0, target = 0, animating = false, fromP = 0, startedAt = 0, duration = 1.5;
    function apply() {
      const t = progress;
      const e = 1 - Math.pow(1 - t, 3);
      for (const lf of leaves) lf.obj.rotation.y = -lf.side * e * 1.42;   // 안쪽으로 81°까지 (벽과 부대끼지 않게)
      for (const r of rings) r.material.opacity = 0.75 * (1 - e);
      glow.material.opacity = 0.42 * Math.sin(Math.PI * Math.min(1, t)) + (t >= 1 ? 0.05 : 0);
    }
    function setOpen(open, instant) {
      target = open ? 1 : 0;
      if (instant) { progress = target; apply(); animating = false; return; }
      if (Math.abs(progress - target) > 0.001) {
        fromP = progress; startedAt = performance.now(); duration = open ? 1.5 : 1.1;
        animating = true;
      }
    }
    function update() {
      if (!animating) return;
      const t = Math.max(0, Math.min(1, (performance.now() - startedAt) / (duration * 1000)));
      progress = fromP + (target - fromP) * t;
      apply();
      if (t >= 1) { progress = target; animating = false; apply(); }
    }
    G.userData.unit = {
      group: G, hit, sockets, leaves, pz, x: gap.x, doorW: DW, outerW: GW, height: DH,
      update, setOpen,
      setSolved(n) {
        for (const so of sockets) {
          const on = so.idx < n;
          so.mesh.material.dispose();
          so.mesh.material = on ? socketOn() : socketOff();
        }
      },
      get target() { return target; },
      get progress() { return progress; }
    };
    units.push(G.userData.unit);
    group.add(G);
  }

  let target = 0;   // 잠김에서 시작해 buildSuite 가 progress 로 setOpen 한다
  function setSolved(n) { for (const u of units) u.setSolved(n); }
  function setOpen(open, instant) { target = open ? 1 : 0; for (const u of units) u.setOpen(open, instant); }
  function update() { for (const u of units) u.update(); }
  // 처음에는 소켓이 모두 켜진 것처럼 그리지만, buildSuite 가 곧 setSolved(n) 로 덮어쓴다.
  for (const u of units) u.setSolved(5);

  return {
    group, hit: units[0].hit, hits: units.map((u) => u.hit),
    leaves: units.flatMap((u) => u.leaves || []),
    sockets: units.flatMap((u) => u.sockets.map((s) => s.mesh)),
    units, pz, type: 'glass-door', x: units[0] ? units[0].x : 0,
    gaps: units.map((u) => ({ x: u.x, w: u.doorW })),
    update, setSolved, setOpen,
    get open() { return target >= 0.5; },
    get progress() { return units.length ? Math.min(...units.map((u) => u.progress)) : 0; }
  };
}
