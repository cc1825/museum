// main.js — 이야기가 움직이는 미술관 · 1차 10실(5관 × 2실) + 방탈출·보석·소원 분수대·녹음 스토리북·별빛 친구
import * as THREE from '../vendor/three.module.js';
import { TEX, ImageLoader } from './textures.js';
import { createMaterials, buildRotunda, buildSlot, buildCorridor, buildSky, buildSurroundings } from './builders.js';
import { slotTransform, localToWorld, worldToLocal, areaDistance, prepareLayout, overlappingPairs } from './geometry.js';
import { Player } from './controls.js';
import { createInput, FOV } from './input.js';
import { Minimap } from './minimap.js';
import { createUI } from './ui.js';
import { createProgress } from './progress.js';
import { createStarFriend } from './friend.js';
import { createCandyAvatar } from './avatar.js';
import { createFlight } from './flight.js';
import { createFountainFX } from './fountain.js';
import { LivingManager } from './living.js';
import { SECRET_DOOR_W } from './doors.js';

const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (IS_TOUCH) document.body.classList.add('touch');

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_TOUCH ? 1.6 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = TEX.sky();
scene.fog = new THREE.Fog(0xdfe6ea, 55, 150);

// near 를 0.12 로 올려 깊이 버퍼 정밀도를 높인다 (0.08 은 3인칭 카메라 최근접 거리에 비해 지나치게 작아 원거리 Z-fighting 을 악화시킨다)
const camera = new THREE.PerspectiveCamera(FOV.base, window.innerWidth / window.innerHeight, 0.12, 420);
scene.add(camera);   // 별빛 친구를 카메라 자식으로 달기 위해

let layout, artData, deps, player, minimap, ui, imgLoader, progress, friend, fountainFX, living, avatar, flight;
const zoneArt = {};          // zoneId -> [artId]
const frameByArt = {};       // artId -> [frame]
const zoneState = {};        // zoneId -> idle|loading|loaded
const slotById = {};
const slotHolders = {};
let lastZoneCheck = 0;
let lastFriendCheck = 0;
let lastFriendArt = null;
let lastFriendArtAt = 0;

boot().catch((err) => {
  console.error(err);
  const msg = document.querySelector('.load-msg');
  if (msg) msg.textContent = '불러오지 못했습니다: ' + err.message;
});

function setLoad(p, msg) {
  const el = document.getElementById('loading');
  if (!el) return;
  el.querySelector('.load-bar i').style.width = `${Math.round(p * 100)}%`;
  if (msg) el.querySelector('.load-msg').textContent = msg;
}

async function boot() {
  setLoad(0.08, '설계도와 작품 목록을 불러오는 중…');

  const [l, a] = await Promise.all([
    fetch('data/museum-layout.json').then((r) => r.json()),
    fetch('data/artworks.json').then((r) => r.json())
  ]);
  layout = prepareLayout(l, a.artworks);
  artData = a.artworks;
  progress = createProgress(artData);

  setLoad(0.2, '중앙 로툰다와 비밀 문을 짓는 중…');
  scene.add(new THREE.HemisphereLight(0xd8e6f0, 0x7a6f5c, 0.72));
  scene.add(buildSky());

  const mats = createMaterials();
  deps = {
    areas: [], zones: {}, lights: [], seats: [], interactives: [], interactiveArt: [],
    artworks: artData, doors: {}
  };

  const rotundaGroup = buildRotunda(layout, layout.slots, mats, deps);
  scene.add(rotundaGroup);

  layout.slots.forEach((slot, i) => {
    const tf = slotTransform(slot);
    const holder = new THREE.Group();
    holder.position.set(tf.x, 0, tf.z);
    holder.rotation.y = tf.rotY;
    holder.name = `slot-${slot.id}`;
    holder.add(buildSlot(slot, layout, mats, deps));
    const corr = buildCorridor(slot, mats, deps);
    if (corr) holder.add(corr);
    scene.add(holder);
    slotHolders[slot.id] = holder;
    setLoad(0.2 + 0.5 * (i + 1) / layout.slots.length, `${slot.name} 짓는 중…`);
  });

  scene.add(buildSurroundings(layout, deps));

  // 분수 FX (정원 슬롯 로컬 좌표)
  const gardenSlot = layout.slots.find((s) => s.id === 'garden');
  if (gardenSlot && slotHolders.garden) {
    fountainFX = createFountainFX(slotHolders.garden, gardenSlot.room.fountain);
    fountainFX.hydrate(progress.state.fountainGems);
  }

  // 별빛 친구
  friend = createStarFriend(camera);
  friend.setEnabled(progress.state.friendOn !== false);

  // 은서(Candy) 3D 캐릭터 — 3인칭으로 걷고, 벤치에 앉고, 별빛 친구 등에 올라탄다
  avatar = createCandyAvatar(scene);
  avatar.setVisible(true);

  // 로컬 좌표 영역 → 월드 좌표
  layout.slots.forEach((s) => { slotById[s.id] = slotTransform(s); });
  for (const area of deps.areas) {
    if (!area.local) continue;
    const zid = area.zoneId || area.key;
    const tf = slotById[area.zoneId] || slotById[area.key] || slotById[String(zid).replace(/-b$/, '')];
    if (!tf) continue;
    const [wx, wz] = localToWorld(tf, area.c[0], area.c[1]);
    area.c = [wx, wz];
    area.rotY = tf.rotY;
    delete area.local;
  }
  for (const z of Object.values(deps.zones)) {
    if (z.id === 'rotunda') { z.worldCenter = [0, 0]; continue; }
    const tf = slotById[z.slotId || z.id];
    if (!tf) continue;
    const lc = z.localCenter || [0, 0];
    const [wx, wz] = localToWorld(tf, lc[0], lc[1]);
    z.worldCenter = [wx, wz];
    z.rotY = tf.rotY;
  }

  // 벤치 좌표·방향을 월드로 변환
  for (const s of deps.seats) {
    if (s.zoneId === 'rotunda') continue;
    const z = deps.zones[s.zoneId];
    const tf = slotById[(z && z.slotId) || s.zoneId];
    if (!tf) continue;
    const [wx, wz] = localToWorld(tf, s.seatPos.x, s.seatPos.z);
    s.seatPos = new THREE.Vector3(wx, s.seatPos.y, wz);
    s.facing += tf.rotY;
  }

  // 작품 → 존 매핑
  for (const slot of layout.slots) {
    if (slot.room.frontDepth) {
      zoneArt[slot.id] = (slot.room.artworks || []).map((x) => x.art);
      zoneArt[slot.id + '-b'] = (slot.room.backArtworks || []).map((x) => x.art);
    } else {
      const ids = [];
      (slot.room.artworks || []).forEach((x) => ids.push(x.art));
      (slot.room.tables || []).forEach((x) => x.art && ids.push(x.art));
      (slot.room.sculptures || []).forEach((x) => x.art && ids.push(x.art));
      zoneArt[slot.id] = [...new Set(ids)];
    }
  }

  // 픽 대상 등록
  scene.updateMatrixWorld(true);
  const pickables = [];
  for (const e of deps.interactiveArt) {
    e.mesh.userData.pick = { kind: 'art', artId: e.artId, zoneId: e.zoneId, entry: e };
    pickables.push(e.mesh);
    const frame = e.frame;
    if (!frame) continue;
    if (!frameByArt[e.artId]) frameByArt[e.artId] = [];
    frameByArt[e.artId].push(frame);
  }
  for (const s of deps.seats) {
    s.hit.userData.pick = { kind: 'seat', seat: s };
    pickables.push(s.hit);
  }
  for (const it of deps.interactives) {
    it.mesh.userData.pick = Object.assign({ kind: it.kind, label: it.label }, it.pick || {});
    pickables.push(it.mesh);
  }

  // 비밀 문 초기 상태
  for (const [slotId, door] of Object.entries(deps.doors || {})) {
    const slot = layout.slots.find((s) => s.id === slotId);
    const frontIds = (slot.room.artworks || []).map((x) => x.art);
    const n = progress.roomSolvedCount(slot.gem, frontIds);
    door.setSolved(n);
    const open = progress.isDoorOpen(slotId);
    door.setOpen(open, true);
  }

  // 움직이는 그림( living/{id}.mp4 ) 관리
  living = new LivingManager({ frameByArt, renderer });
  living.enabled = progress.state.livingOn !== false;
  living.loadManifest().then(() => { if (ui) ui.updateHud(); }).catch(() => { });   // 이야기 목록(시트 이야기·전사문)을 미리 불러 둔다

  player = new Player(camera, layout, deps.areas);
  player.obstacles = collectObstacles(layout);
  player.onStandUp = () => ui.hideSitCard();
  player.isWalkable = (x, z) => walkableAt(x, z);
  player.cameraClear = (x, z) => insideMuseum(x, z);
  player.view = 'third';

  minimap = new Minimap(document.getElementById('minimap'), layout, layout.slots, (zoneId) => goToZone(zoneId, true), deps.surroundings);

  const maxTex = IS_TOUCH ? 448 : 576;
  imgLoader = new ImageLoader({ maxSize: maxTex, concurrency: IS_TOUCH ? 2 : 3 });

  ui = createUI({
    layout, artworks: artData, progress, living,
    goToArt, goToZone,
    actions: {
      onSolved, tryDoor, openDoor, onStorySaved, onFountainThrow, onWishMade, onFountainOpen,
      onModeChanged, onFriendToggle, onLivingToggle, onStorySelect,
      onTeleport: (zoneId) => goToZone(zoneId, true)
    }
  });
  ui.updateHud();

  // 별빛 친구 탑승 비행
  flight = createFlight({
    player, camera, friend, avatar, input, ui,
    flyableAt: (x, z) => insideMuseum(x, z)
  });
  flight.onStateChange = () => { updateTopButtons(); syncAvatarVisibility(); };
  updateTopButtons();

  wireInput(pickables);
  wireButtons();
  wireMinimapToggle();
  window.addEventListener('resize', onResize);

  setLoad(0.85, '문을 여는 중…');
  setTimeout(() => {
    setLoad(1, '준비 완료');
    ui.hideLoading();
    enterZone('rotunda', true);
    warmUpTextures();
    // 시야에 바로 보이는 입구 작품(각 앞방의 정면 히어로)만 먼저 불러온다 — 뒷방은 들어갈 때 로딩
    setTimeout(() => {
      layout.slots.forEach((slot) => {
        const first = (slot.room.artworks || []).find((a) => a.wall === 'Wall-1');
        if (first) loadArt(first.art, slot.id).catch(() => { });
      });
    }, 700);
  }, 260);

  window.__museum = {
    get zone() { return player.zoneId(); },
    get minimap() { return minimap; },
    get pos() { return { ...player.pos }; },
    camera,
    get eyeY() { return camera.position.y; },
    get mode() { return player.mode; },
    overlaps: () => overlappingPairs(layout),
    rooms: () => layout.slots.map((s) => ({ id: s.id, index: s.index, angleDeg: s.angleDeg, ...s.layout })),
    zones: () => Object.values(deps.zones).filter((z) => z.kind === 'room').map((z) => ({ id: z.id, name: z.name, index: z.index, zone: z.zone || 'front', slotId: z.slotId || z.id, center: z.worldCenter, localCenter: z.localCenter || [0, 0] })),
    stats: () => ({ ...imgLoader.stats(), zones: { ...zoneState }, living: living ? living.stats() : null }),
    info: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      textures: renderer.info.memory.textures,
      geometries: renderer.info.memory.geometries,
      lights: deps.lights.length
    }),
    teleport(zoneId, lx, lz, yawDeg = 0) {
      if (flight && flight.on) flight.reset(true);
      const z = deps.zones[zoneId];
      const base = (z && z.slotId) || zoneId;
      const tf = base === 'rotunda' ? { x: 0, z: 0, rotY: 0 } : slotById[base];
      const def = (z && z.localCenter) || [0, 0];
      const px = lx == null ? def[0] : lx;
      const pz = lz == null ? def[1] : lz;
      const [wx, wz] = localToWorld(tf, px, pz);
      player.pos.x = wx; player.pos.z = wz;
      player.yaw = yawDeg * Math.PI / 180 + (tf.rotY || 0);
      player.pitch = 0;
      player.mode = 'free';
      player.seatedBase = null;
      player.bob = 0;
      player.route = null;
      ui.hideSitCard();
      ensureZone(zoneId);
      enterZone(zoneId);
      currentZoneShown = zoneId;
    },
    teleportLocal(slotId, lx, lz, yawDeg = 0) {
      if (flight && flight.on) flight.reset(true);
      const zInfo = deps.zones[slotId];
      const base = (zInfo && zInfo.slotId) || slotId.replace(/-b$/, '');
      const tf = slotById[base];
      if (!tf) return;
      const def = (zInfo && zInfo.localCenter) || [0, 0];
      const px = lx == null ? def[0] : lx, pz2 = lz == null ? def[1] : lz;
      const [wx, wz] = localToWorld(tf, px, pz2);
      player.pos.x = wx; player.pos.z = wz;
      player.yaw = yawDeg * Math.PI / 180 + (tf.rotY || 0);
      player.pitch = 0; player.mode = 'free'; player.route = null; player.seatedBase = null; player.bob = 0;
      ui.hideSitCard();
      const zid = player.zoneId();
      if (zid) { ensureZone(zid); enterZone(zid); currentZoneShown = zid; }
    },
    layout, artData, deps, player, ui, progress,
    get friend() { return friend; },
    get avatar() { return avatar; },
    get flight() { return flight; },
    get view() { return player ? player.view : 'third'; },
    get alt() { return flight ? flight.alt : 0; },
    setView, fly: () => onFlyToggle(), land: () => flight && flight.land(),
    setAlt(v) { if (flight) { flight.pressUp(!!(v > 0 && v > flight.alt)); flight.pressDown(!!(v > 0 && v < flight.alt)); } },
    get fountain() { return fountainFX; },
    get doors() { return deps.doors; },
    get livingFx() { return living; },
    get loader() { return imgLoader; },
    get controls() { return controls; },
    get fov() { return camera.fov; },
    get locked() { return !!document.pointerLockElement; },
    zoom(v) { if (controls) controls.setFovTarget(v); },
    pick(px, py) {
      const ndc = new THREE.Vector2((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1);
      const rc = new THREE.Raycaster();
      rc.setFromCamera(ndc, camera);
      const hits = rc.intersectObjects(pickablesForTest, false);
      if (!hits.length) return null;
      const p = hits[0].object.userData.pick;
      return p ? { kind: p.kind, artId: p.artId || null, slotId: p.slotId || null, dist: +hits[0].distance.toFixed(2) } : null;
    },
    probe(nx = 0, ny = 0.5) {
      const rc = new THREE.Raycaster();
      rc.setFromCamera(new THREE.Vector2(nx, ny), camera);
      const hits = rc.intersectObjects(scene.children, true);
      return hits.slice(0, 4).map((h) => ({
        name: h.object.name, type: h.object.geometry?.type,
        color: h.object.material?.color?.getHexString(), map: !!h.object.material?.map,
        dist: Math.round(h.distance), point: h.point.toArray().map((v) => +v.toFixed(1)),
        parent: h.object.parent?.name || ''
      }));
    },
    goToZone, goToArt, openArt: (id) => openArtById(id),
    // 검증용: 특정 작품 정면에 서서 바라보기
    lookAtArt(artId, dist = 4.0) {
      const e = deps.interactiveArt.find((x) => x.artId === artId && !x.sculpture);
      if (!e) return null;
      e.mesh.updateMatrixWorld(true);
      const wp = new THREE.Vector3(); e.mesh.getWorldPosition(wp);
      const n = new THREE.Vector3(); e.mesh.getWorldDirection(n);
      if (Math.abs(n.x) + Math.abs(n.z) < 0.01) n.set(0, 0, 1);
      const px = wp.x + n.x * dist, pz = wp.z + n.z * dist;
      player.pos.x = px; player.pos.z = pz;
      player.faceTo(wp.x, wp.z);
      player.pitch = Math.atan2(wp.y - player.eye, dist) * 0.92;
      player.mode = 'free'; player.seatedBase = null; player.route = null; player.bob = 0;
      player.applyCamera();
      return { x: px, z: pz };
    },
    solvePuzzle(artId) { return onSolved(artId); },
    tryDoor, openDoor,
    setMode(m) { ui.setMode(m); },
    sitZone(zoneId) {
      const s = deps.seats.find((x) => x.zoneId === zoneId);
      if (s) doSit(s);
      return !!s;
    }
  };

  animate();
}

function pointIn(a, x, z) {
  if (a.kind === 'circle') {
    const dx = x - a.c[0], dz = z - a.c[1];
    return dx * dx + dz * dz <= a.r * a.r;
  }
  const dx = x - a.c[0], dz = z - a.c[1];
  const c = Math.cos(a.rotY || 0), s = Math.sin(a.rotY || 0);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) <= a.halfW && Math.abs(lz) <= a.halfD;
}

// 가구/조형물 충돌 + 비밀 문벽 통과 판정
function collectObstacles(layout) {
  const obs = [];
  const k = layout.rotunda.kiosk;
  obs.push({ x: k.pos[0], z: k.pos[2], r: 2.0 });
  for (const slot of layout.slots) {
    const tf = slotTransform(slot);
    const add = (lx, lz, r) => {
      const [x, z] = localToWorld(tf, lx, lz);
      obs.push({ x, z, r });
    };
    for (const p of slot.room.plinths || []) add(p.pos[0], p.pos[1], 0.75);
    for (const t of slot.room.tables || []) add(t.pos[0], t.pos[1], 1.75);
    for (const s of slot.room.sculptures || []) add(s.pos[0], s.pos[1], 1.45);
    for (const f of slot.room.flowerBeds || []) add(f.pos[0], f.pos[1], Math.min(f.size[0], f.size[1]) * 0.55);
    if (slot.room.portal) add(slot.room.portal.pos[0], slot.room.portal.pos[1], 1.5);
    if (slot.room.preset === 'garden') add(0, -2.0, 2.3);
  }
  return obs;
}

// 보행 가능 판정: 영역 + 장애물 + 경계벽(비밀 문 닫힘/벽면) 차단
function walkableAt(x, z) {
  for (const o of player.obstacles) {
    if ((x - o.x) ** 2 + (z - o.z) ** 2 < o.r * o.r) {
      const inside = (player.pos.x - o.x) ** 2 + (player.pos.z - o.z) ** 2 < o.r * o.r;
      if (!inside) return false;
    }
  }
  return insideMuseum(x, z);
}

// 영역(방·복도·정원) 안이고, 닫힌 비밀 문벽을 통과하지 않는가 — 가구(장애물)는 무시한다.
// 3인칭 카메라와 비행(공중)이 함께 쓰는 기본 경계 판정이다.
function insideMuseum(x, z) {
  let inArea = false;
  for (const a of deps.areas) { if (pointIn(a, x, z)) { inArea = true; break; } }
  if (!inArea) return false;
  // suite 슬롯 경계벽 (비밀 문 개구부 — 문 위치·폭은 doors 의 gaps 를 그대로 따른다)
  for (const slot of layout.slots) {
    if (!slot.room.frontDepth) continue;
    const tf = slotById[slot.id] || slotTransform(slot);
    const [lx, lz] = worldToLocal(tf, x, z);
    if (Math.abs(lx) > slot.room.width / 2 + 0.4) continue;
    const pz = slot._pz != null ? slot._pz : (slot.room.depth / 2 - slot.room.frontDepth);
    if (Math.abs(lz - pz) < 0.42) {
      const door = deps.doors && deps.doors[slot.id];
      const passable = door && door.open && door.progress > 0.5;
      if (!passable) return false;
      const gaps = doorGapsOf(slot);
      const okGap = gaps.some((g) => Math.abs(lx - g.x) <= Math.max(0.35, g.w / 2 - 0.30));
      if (!okGap) return false;   // 문 개구부(또는 유리문 2곳) 밖 벽면·가벽
    }
  }
  return true;
}

/* ── 비밀 문 개구부 도우미 (1~4관: 한쪽 옆 문 1개 · 5관: 양옆 유리문 2개) ── */
function doorGapsOf(slot) {
  const door = deps && deps.doors && deps.doors[slot.id];
  if (door && door.gaps && door.gaps.length) return door.gaps;
  const x = (door && door.x) || 0;
  const w = (door && door.width) || SECRET_DOOR_W;
  return [{ x, w }];
}
function passXFor(slot, wx, wz) {
  const gaps = doorGapsOf(slot);
  if (gaps.length === 1) return gaps[0].x;
  const tf = slotById[slot.id] || slotTransform(slot);
  const lx = (wx == null || wz == null) ? 0 : worldToLocal(tf, wx, wz)[0];
  let best = gaps[0].x, bd = Infinity;
  for (const g of gaps) {
    const d = Math.abs(g.x - lx);
    if (d < bd) { bd = d; best = g.x; }
  }
  return best;
}

/* ── 퍼즐·문 · 진행 ─────────────────────────────────────── */
function frontArtIds(slot) { return (slot.room.artworks || []).map((a) => a.art); }

function onSolved(artId) {
  const art = artData[artId];
  if (!art) return false;
  const isNew = progress.solve(artId);
  if (isNew) {
    const GEM_NAMES = { sapphire: '사파이어', ruby: '루비', emerald: '에메랄드', amethyst: '자수정', topaz: '토파즈' };
    const gemName = GEM_NAMES[art.hallKey] || '보석';
    ui.updateHud();
    friend.celebrate(`와! 정답이야! ${gemName} 보석 +1 💎`);
    ui.toast(`💎 ${gemName} 보석 +1 (${progress.totalGems()}/50)`);
  }
  // 해당 관 문 소켓·개방
  for (const s of layout.slots) {
    if (!s.room.frontDepth) continue;
    const ids = frontArtIds(s);
    const n = ids.filter((id) => progress.isSolved(id)).length;
    const door = deps.doors[s.id];
    if (door) door.setSolved(n);
    const isThisHall = ids.includes(artId);
    if (isThisHall && n >= 5 && door && !door.open) {
      setTimeout(() => openDoor(s.id, true), 350);
    }
  }
  if (ui.refreshPuzzle) ui.refreshPuzzle(artId, isNew);
  return isNew;
}

function tryDoor(slotId) {
  const door = deps.doors[slotId];
  const slot = layout.slots.find((s) => s.id === slotId);
  if (!door || !slot) return;
  if (door.open) return;
  if (progress.state.mode === 'free') {
    openDoor(slotId, false);
    return;
  }
  const ids = frontArtIds(slot);
  const n = ids.filter((id) => progress.isSolved(id)).length;
  if (n >= 5) { openDoor(slotId, false); return; }
  ui.toast(`🔒 ${slot.name} · 관찰 퍼즐 ${n}/5 — 모두 풀면 문이 열려요`);
  friend.say(`아직 문이 잠겨 있어! 이 방의 그림 5개 퍼즐을 다 풀어 보자! (${n}/5)`, 3600);
}

function openDoor(slotId, auto) {
  const door = deps.doors[slotId];
  const slot = layout.slots.find((s) => s.id === slotId);
  if (!door || !slot) return;
  if (door.open) return;
  door.setOpen(true, false);
  progress.setDoorOpen(slotId, true);
  ui.toast(auto ? `🗝️ ${slot.front?.name || slot.name}의 비밀 문이 열렸어요!` : `🗝️ ${slot.name}의 비밀 문이 열렸어요!`);
  ui.showBanner(`🗝️ ${slot.name} · 문이 열렸어요!`, '이제 안쪽 방으로 걸어 들어갈 수 있어요');
  friend.celebrate('문이 활짝 열렸어! 안쪽 방으로 걸어 들어가 보자! ✨');
}

function isBackZone(zoneId) { return /-b$/.test(zoneId || ''); }
function baseSlotId(zoneId) { return (zoneId || '').replace(/-b$/, ''); }

function zoneUnlocked(zoneId) {
  if (!isBackZone(zoneId)) return true;
  const slotId = baseSlotId(zoneId);
  const door = deps.doors[slotId];
  if (door && door.open) return true;
  if (progress.state.mode === 'free') { openDoor(slotId, false); return true; }
  const slot = layout.slots.find((s) => s.id === slotId);
  ui.toast(`🔒 ${slot ? slot.name : ''}의 비밀 문이 아직 잠겨 있어요 — 앞방 관찰 퍼즐 5개를 모두 풀어요`);
  return false;
}

/* ── 지연 텍스처 로딩 ─────────────────────────────────── */
function warmUpTextures() {
  const seen = new Set();
  const list = [];
  scene.traverse((o) => {
    const m = o.material;
    if (!m) return;
    const mats = Array.isArray(m) ? m : [m];
    for (const mat of mats) {
      for (const key of ['map', 'emissiveMap']) {
        const t = mat[key];
        if (t && t.image && !seen.has(t.uuid)) { seen.add(t.uuid); list.push(t); }
      }
    }
  });
  let i = 0;
  const step = () => {
    if (i < list.length) {
      try { renderer.initTexture(list[i]); } catch (e) { /* noop */ }
      i++;
      requestAnimationFrame(step);
    }
  };
  requestAnimationFrame(step);
}

function loadArt(artId, zoneId) {
  const art = artData[artId];
  if (!art || !art.image) return Promise.resolve(null);
  const frames = frameByArt[artId] || [];
  if (frames.length && frames[0].userData.__loaded) return Promise.resolve(null);
  const primary = art.image;
  const secondary = art.proxy || null;
  return imgLoader.load(primary, secondary).then((res) => {
    if (!res) {
      // 모바일에서 한 번 실패한 그림이 영원히 빈 액자로 남지 않도록 스스로 다시 시도한다
      artRetry[artId] = (artRetry[artId] || 0) + 1;
      if (artRetry[artId] <= 3) {
        const wait = 900 * artRetry[artId];
        setTimeout(() => { if (!(frameByArt[artId] || []).some((f) => f.userData.__loaded)) loadArt(artId, zoneId).catch(() => { }); }, wait);
      }
      return null;
    }
    artRetry[artId] = 0;
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        frames.forEach((f) => {
          f.userData.setTexture(res.texture);
          if (res.aspect && Math.abs(res.aspect - (art.ratio || 1)) > 0.06) {
            art.ratio = res.aspect;
            f.userData.setSize(f.userData.height);
          }
          f.userData.__loaded = true;
        });
        requestAnimationFrame(() => { res.texture.needsUpdate = true; });
        resolve(res);
      });
    });
  });
}

// 앞방(X-1)에 들어가면 그 뒤 숨은 방(X-2)의 그림을 백그라운드에서 미리 불러 둔다.
// (초기 로툰다 진입 때는 부르지 않고, 문을 열고 뒷방에 들어갔을 때 바로 보이게)
function prefetchZone(zoneId) {
  if (!zoneId || zoneState[zoneId] === 'loading' || zoneState[zoneId] === 'loaded') return;
  const ids = (zoneArt[zoneId] || []).filter((id) => artData[id] && artData[id].image
    && !(frameByArt[id] || []).some((f) => f.userData && f.userData.__loaded));
  if (!ids.length) { zoneState[zoneId] = 'loaded'; zoneLoadedAt[zoneId] = performance.now(); return; }
  zoneState[zoneId] = 'loading';
  zoneStartedAt[zoneId] = performance.now();
  const seq = ids.reduce(
    (p, id) => p.then(() => loadArt(id, zoneId).catch(() => null)).then(() => new Promise((r) => setTimeout(r, 90))),
    Promise.resolve()
  );
  seq.then(() => {
    zoneState[zoneId] = 'loaded';
    zoneLoadedAt[zoneId] = performance.now();
    if (living) {
      for (const id of ids) {
        living.exists(id).then((ok) => { if (ok) living.ensure(id).then(() => ui.updateHud()); }).catch(() => {});
      }
    }
  });
}

function ensureZone(zoneId) {
  if (!zoneId) return;
  const started = zoneStartedAt[zoneId] || 0;
  // 'loading' 이 오래 굳어 있으면(중간에 요청이 끊긴 경우) 다시 시작한다
  if (zoneState[zoneId] === 'loading' && performance.now() - started < 20000) return;
  if (zoneState[zoneId] === 'loaded') return;
  const ids = (zoneArt[zoneId] || []).filter((id) => artData[id] && artData[id].image);
  const zone = deps.zones[zoneId];
  if (!ids.length) { zoneState[zoneId] = 'loaded'; return; }
  zoneState[zoneId] = 'loading';
  zoneStartedAt[zoneId] = performance.now();
  const quiet = performance.now() < 4000;
  if (!quiet) ui.toast(`${zone ? zone.name : ''} · 그림 ${ids.length}점 불러오는 중`);
  const seq = ids.reduce(
    (p, id) => p.then(() => loadArt(id, zoneId).catch(() => null)).then(() => new Promise((r) => setTimeout(r, 240))),
    Promise.resolve()
  );
  seq.then(() => {
    zoneState[zoneId] = 'loaded';
    zoneLoadedAt[zoneId] = performance.now();
    evictFarZones(zoneId);
    if (!quiet) ui.toast(`${zone ? zone.name : ''} · 준비 완료`);
    // living/{artId}.mp4 가 있으면 벽면 액자에서 움직이는 그림으로 (도슨트는 원본 유지)
    if (living) {
      for (const id of ids) {
        living.exists(id).then((ok) => { if (ok) living.ensure(id).then(() => ui.updateHud()); }).catch(() => { });
      }
    }
  });
}

const zoneLoadedAt = {};
const zoneStartedAt = {};
const artRetry = {};
// 빈 액자 감시: 현재 방의 그림 중 아직 안 걸린 것이 있으면 몇 초마다 조용히 다시 불러온다
let lastHealCheck = 0;
function healZone(zoneId) {
  const ids = (zoneArt[zoneId] || []).filter((id) => artData[id] && artData[id].image);
  const missing = ids.filter((id) => !(frameByArt[id] || []).some((f) => f.userData.__loaded));
  if (!missing.length) return;
  if (zoneState[zoneId] === 'loading' && performance.now() - (zoneStartedAt[zoneId] || 0) < 12000) return;
  for (const id of missing) {
    if ((artRetry[id] || 0) > 4) continue;
    loadArt(id, zoneId).catch(() => { });
  }
}
// 메모리를 아끼려 최근에 본 방 3개(현재 포함)만 텍스처를 유지하고 오래된 방은 원본 텍스처를 놓아준다.
function evictFarZones(keepId) {
  const loaded = Object.keys(zoneState).filter((z) => zoneState[z] === 'loaded' && z !== keepId && z !== 'rotunda');
  const MAX = 2;
  if (loaded.length <= MAX) return;
  const old = loaded.sort((a, b) => (zoneLoadedAt[a] || 0) - (zoneLoadedAt[b] || 0));
  for (const z of old.slice(0, loaded.length - MAX)) {
    for (const id of zoneArt[z] || []) {
      const frames = frameByArt[id] || [];
      for (const f of frames) {
        const ud = f.userData;
        if (!ud.__loaded) continue;
        if (ud.planeMat.map && ud.planeMat.map !== ud.placeholder && !ud.livingActive) {
          if (ud.planeMat.map !== ud.__stillMap) ud.planeMat.map.dispose();
        }
        if (ud.showPlaceholder) ud.showPlaceholder();
        else { ud.planeMat.map = ud.placeholder; ud.planeMat.needsUpdate = true; }
        ud.__loaded = false;
      }
      const art = artData[id];
      if (art) imgLoader.cache.delete(art.image);
    }
    zoneState[z] = 'idle';
  }
}

function enterZone(zoneId, first) {
  const z = deps.zones[zoneId];
  if (!z) return;
  // 앞방(X-1) 입장 순간, 뒤쪽 숨은 방(X-2) 그림을 백그라운드에서 미리 프리로드
  if (zoneId && !/-b$/.test(zoneId) && deps.zones[zoneId + '-b']) {
    setTimeout(() => prefetchZone(zoneId + '-b'), 180);
  }
  document.querySelector('#zone-badge b').textContent = '전체 맵 ON';
  document.querySelector('#zone-badge span').textContent = z.name;
  if (!first) {
    ui.showBanner(z.name, z.id === 'rotunda' ? '평면도에서 방을 눌러 바로 이동할 수 있어요' : (z.line || ''));
    if (z.line && friend && z.id !== 'rotunda' && z.id !== 'garden') friend.say(z.line, 5600);
    else if (z.id === 'garden' && friend) friend.say('정원 분수대에 왔어! 모은 보석을 던지고 소원을 빌어 봐! ✨', 5000);
  }
}

/* ── 이동 경로 ─────────────────────────────────────────── */
function zoneLocal(zoneId, lz) {
  const z = deps.zones[zoneId];
  const slot = layout.slots.find((s) => s.id === (z && z.slotId) || s.id === zoneId);
  if (!z || !slot) return null;
  const tf = slotById[slot.id];
  return localToWorld(tf, 0, lz);
}

function doorPoint(zoneId) {
  const slot = layout.slots.find((s) => s.id === baseSlotId(zoneId));
  if (!slot) return null;
  return zoneLocal(slot.id, slot.room.depth / 2 - 1.4);
}

function corridorMid(zoneId) {
  const slot = layout.slots.find((s) => s.id === baseSlotId(zoneId));
  if (!slot) return null;
  const zStart = slot.room.depth / 2;
  const zEnd = slot.distance - 8.1;
  if (zEnd - zStart < 1.2) return null;
  return zoneLocal(slot.id, (zStart + zEnd) / 2);
}

function slotPoint(slotId, lx, lz) {
  return localToWorld(slotById[slotId], lx, lz);
}

function routeFromTo(sx, sz, tx, tz, targetZoneId) {
  const pts = [];
  const cur = player.currentArea();
  const curZone = cur ? cur.zoneId : null;
  const inCorridor = cur && cur.key && String(cur.key).endsWith('-corridor');
  const curSlot = curZone ? baseSlotId(curZone) : null;
  const tgtSlot = targetZoneId ? baseSlotId(targetZoneId) : null;

  if (curZone && targetZoneId && curZone === targetZoneId && !inCorridor) {
    return [[tx, tz]];
  }
  // 같은 슬롯 안에서 앞방↔뒷방 이동
  if (curSlot && tgtSlot && curSlot === tgtSlot && curZone !== 'rotunda' && !inCorridor) {
    const slot = layout.slots.find((s) => s.id === curSlot);
    const pz = slot._pz != null ? slot._pz : 0;
    if (curZone !== targetZoneId) {
      const px = passXFor(slot, player.pos.x, player.pos.z);
      pts.push(slotPoint(curSlot, px, pz + 2.2));
      pts.push(slotPoint(curSlot, px, pz - 2.2));
    }
    pts.push([tx, tz]);
    return pts;
  }
  // 방에서 나가기: 출입문 → 복도 순서 (뒷방이면 비밀 문도 지난다)
  if (curZone && curZone !== 'rotunda') {
    if (isBackZone(curZone)) {
      const slot = layout.slots.find((s) => s.id === curSlot);
      const pz = slot && slot._pz != null ? slot._pz : 0;
      const px = slot ? passXFor(slot, player.pos.x, player.pos.z) : 0;
      pts.push(slotPoint(curSlot, px, pz + 2.2));
    }
    if (!inCorridor) { const d = doorPoint(curZone); if (d) pts.push(d); }
    const m = corridorMid(curZone); if (m) pts.push(m);
  }
  if (targetZoneId === 'rotunda' || !targetZoneId) {
    pts.push([tx, tz]);
  } else if (tgtSlot) {
    if (curZone !== 'rotunda' || inCorridor) pts.push([0, 0]);
    const m = corridorMid(targetZoneId); if (m) pts.push(m);
    const d = doorPoint(targetZoneId); if (d) pts.push(d);
    if (isBackZone(targetZoneId)) {
      const slot = layout.slots.find((s) => s.id === tgtSlot);
      const pz = slot && slot._pz != null ? slot._pz : 0;
      const px = slot ? passXFor(slot, tx, tz) : 0;
      pts.push(slotPoint(tgtSlot, px, pz + 2.2));
      pts.push(slotPoint(tgtSlot, px, pz - 2.2));
    }
    pts.push([tx, tz]);
  } else {
    pts.push([tx, tz]);
  }
  return pts.filter((p, i, arr) => i === 0 || Math.hypot(p[0] - arr[i - 1][0], p[1] - arr[i - 1][1]) > 0.6);
}

function zoneAt(x, z) {
  for (const a of deps.areas) {
    if (pointIn(a, x, z)) return a.zoneId;
  }
  let best = 'rotunda', bd = Infinity;
  for (const z2 of Object.values(deps.zones)) {
    const d = Math.hypot(z2.worldCenter[0] - x, z2.worldCenter[1] - z);
    if (d < bd) { bd = d; best = z2.id; }
  }
  return best;
}

/* ── 방 입장 자세 ──────────────────────────────────────────
   미니맵으로 방에 들어갈 때는 클릭한 지점이 아니라 '그 방 입구 안쪽'에 서서
   방 안쪽(로컬 -z, 대표작이 걸린 정면 벽)을 정면으로 바라본다.
   · 로컬 +z 가 로툰다 쪽 입구, -z 가 방 안쪽이다.
   · 플레이어의 앞 방향은 (-sin yaw, -cos yaw) 이므로 로컬 -z 를 보는 yaw 는 slot.rotY 그대로다.
   · 입구벽(정면방·정원) 또는 경계벽(뒷방) 안쪽으로 ENTRY_INSET 만큼 들어온 중심 축에서 pitch 0. */
const ENTRY_INSET = 3.0;
function zoneEntryPose(zoneId) {
  const z = deps.zones[zoneId];
  if (!z) return null;
  if (zoneId === 'rotunda') {
    // 로툰다: 정원 쪽 출입구 안쪽(시작 지점)에서 홀 안쪽(-z)을 바라보는 시점
    return {
      x: layout.player.start[0], z: layout.player.start[2],
      yaw: (layout.player.yawDeg || 0) * Math.PI / 180, pitch: 0
    };
  }
  const slotId = z.slotId || zoneId;
  const tf = slotById[slotId];
  const slot = layout.slots.find((s) => s.id === slotId);
  if (!tf || !slot) return null;
  const r = slot.room;
  let lz;
  if (z.zone === 'back') {
    const pz = r.depth / 2 - (r.frontDepth || 0);   // 앞방/뒷방 경계벽 z
    lz = pz - ENTRY_INSET;                        // 비밀 문 안쪽, 뒷방 중심 축
  } else {
    lz = r.depth / 2 - ENTRY_INSET;               // 복도에서 들어온 입구벽 안쪽 (정원 출입 아치 포함)
  }
  const [x, wz] = localToWorld(tf, 0, lz);
  return { x, z: wz, yaw: tf.rotY, pitch: 0 };
}

function goToZone(zoneId, warp) {
  const z = deps.zones[zoneId];
  if (!z) return;
  ui.close();
  if (!zoneUnlocked(zoneId)) return;
  if (warp && flight && flight.on) flight.reset(true);
  if (warp) {
    const pose = zoneEntryPose(zoneId);
    if (!pose) return;
    if (player.mode === 'seated') { player.standUp(); ui.hideSitCard(); }
    player.route = null; player.routeOnArrive = null;
    player.mode = 'free'; player.vel.x = player.vel.z = 0;
    player.pos.x = pose.x; player.pos.z = pose.z;
    player.yaw = pose.yaw; player.pitch = pose.pitch; player.bob = 0;
    player.applyCamera();
    ensureZone(zoneId);
    enterZone(zoneId);
    currentZoneShown = zoneId;
    ui.toast(`${z.name} · 바로 이동`);
    return;
  }
  let target;
  if (zoneId === 'rotunda') {
    target = [0, 1.5];
  } else if (z.outdoor) {
    target = localToWorld(slotById[z.id], 0, 6.5);
  } else {
    const slot = layout.slots.find((s) => s.id === (z.slotId || zoneId));
    const lc = z.localCenter || [0, slot.room.depth / 2 - 2.4];
    target = localToWorld(slotById[slot.id], lc[0], lc[1]);
  }
  const route = routeFromTo(player.pos.x, player.pos.z, target[0], target[1], zoneId);
  player.walkTo(route, {
    speed: 4.6,
    onArrive: () => { ensureZone(player.zoneId()); }
  });
  ui.toast(`${z.name} · 걸어갑니다`);
}

function openArtById(artId) {
  const art = artData[artId];
  if (!art) return;
  const zoneId = Object.keys(zoneArt).find((z) => zoneArt[z].includes(artId));
  ui.showDocent(art, zoneId && deps.zones[zoneId] ? deps.zones[zoneId].name : '', zoneId || '');
}

function approachArt(entry) {
  const art = artData[entry.artId];
  if (!art) return;
  const zoneId = entry.zoneId;
  if (isBackZone(zoneId) && !zoneUnlocked(zoneId)) return;
  ensureZone(zoneId);
  const mesh = entry.mesh;
  scene.updateMatrixWorld(true);
  const wp = new THREE.Vector3();
  mesh.getWorldPosition(wp);
  const normal = new THREE.Vector3(0, 0, 1);
  if (!entry.sculpture) {
    const q = new THREE.Quaternion();
    mesh.getWorldQuaternion(q);
    normal.applyQuaternion(q);
  } else {
    normal.set(player.pos.x - wp.x, 0, player.pos.z - wp.z).normalize();
  }
  let vx = 0, vz = 0, ok = false;
  for (const dist of [2.8, 3.6, 4.6, 2.0, 5.6]) {
    const cx = wp.x + normal.x * dist, cz = wp.z + normal.z * dist;
    if (player.isWalkable(cx, cz) && !player.obstacles.some((o) => (cx - o.x) ** 2 + (cz - o.z) ** 2 < o.r * o.r)) {
      vx = cx; vz = cz; ok = true; break;
    }
  }
  if (!ok) { vx = player.pos.x; vz = player.pos.z; }

  const distNow = Math.hypot(player.pos.x - wp.x, player.pos.z - wp.z);
  const openIt = () => {
    // 도착한 뒤에도 시선을 억지로 꺾지 않고 제자리에서 도슨트만 연다
    ui.showDocent(art, deps.zones[entry.zoneId] ? deps.zones[entry.zoneId].name : '', entry.zoneId);
  };
  if (distNow < 3.4 && player.zoneId() === entry.zoneId) {
    openIt();
    return;
  }
  const route = routeFromTo(player.pos.x, player.pos.z, vx, vz, zoneAt(vx, vz));
  route.push([vx, vz]);
  player.walkTo(route, { speed: 6.2, onArrive: openIt });
  ui.toast(`${art.title} · 그 앞으로 이동`);
}

function goToArt(zoneId, artId) {
  const art = artData[artId];
  const entry = deps.interactiveArt.find((e) => e.artId === artId);
  if (!entry) { if (art) ui.showDocent(art, zoneId, zoneId); return; }
  ui.close();
  if (isBackZone(entry.zoneId) && !zoneUnlocked(entry.zoneId)) return;
  ensureZone(entry.zoneId);
  approachArt(entry);
}

/* ── 입력 ─────────────────────────────────────────────── */
const input = { forward: false, back: false, left: false, right: false, run: false, walkScale: 1 };
let controls = null;
let pickablesForTest = [];

function wireInput(pickables) {
  pickablesForTest = pickables;
  const ray = new THREE.Raycaster();

  function pickAt(px, py) {
    const ndc = new THREE.Vector2((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickables, false);
    return hits.length ? hits[0].object.userData.pick || null : null;
  }

  function tap(px, py) {
    const pick = pickAt(px, py);
    if (!pick) return false;
    // 그림 클릭 → 카메라를 움직이지 않고 지금 서 있는 제자리에서 바로 도슨트를 연다
    if (pick.kind === 'art') openArtInPlace(pick.entry);
    else if (pick.kind === 'seat') sitDown(pick.seat);
    else if (pick.kind === 'kiosk') ui.showCourses();
    else if (pick.kind === 'portal') {
      const gardenSlot = layout.slots.find((s) => s.id === 'garden');
      ui.showPortal(gardenSlot.room.portal, deps.zones.garden ? deps.zones.garden.name : '정원');
    } else if (pick.kind === 'door') {
      const slotId = pick.slotId;
      // 문 앞까지 다가가서 연다
      const door = deps.doors[slotId];
      if (door) {
        const slot = layout.slots.find((s) => s.id === slotId);
        const pz = slot._pz != null ? slot._pz : 0;
        const dx = pick.doorX != null ? pick.doorX : (door.x || 0);
        const stand = slotPoint(slotId, dx, pz + 2.4);
        const dNow = Math.hypot(player.pos.x - stand[0], player.pos.z - stand[1]);
        if (dNow < 4.0) tryDoor(slotId);
        else {
          // 문까지는 현재 자리에서 곧바로 걸어간다 (중앙·복도 우회 없음)
          player.walkTo([[stand[0], stand[1]]], { speed: 5.2, onArrive: () => tryDoor(slotId) });
          ui.toast('비밀 문 앞으로 이동');
        }
      }
    } else if (pick.kind === 'fountain') {
      // 소원 분수대 팝업은 정원에 있을 때 분수대를 눌렀을 때만 뜬다
      if (player.zoneId() === 'garden') onFountainOpen();
      else ui.toast('🌳 정원으로 걸어가 분수대를 눌러 보세요');
    }
    return true;
  }

  function probe(px, py) { return !!pickAt(px, py); }

  controls = createInput({
    canvas, camera, player, input, isTouch: IS_TOUCH,
    onTap: tap,
    onProbe: probe,
    onLockChange: (locked) => {
      const btn = document.getElementById('btn-look');
      if (btn) {
        btn.textContent = locked ? '⎋ 시선 해제' : '🖱 시선 고정';
        btn.setAttribute('aria-pressed', String(locked));
      }
      if (locked) ui.toast('시선 고정 · 마우스만 움직여 둘러보기 (ESC 해제)');
    }
  });
}

function openArtInPlace(entry) {
  const art = artData[entry.artId];
  if (!art) return;
  ensureZone(entry.zoneId);
  ui.showDocent(art, deps.zones[entry.zoneId] ? deps.zones[entry.zoneId].name : '', entry.zoneId);
}

// 벤치 클릭 → 중앙·복도 우회 없이 현재 자리에서 벤치까지 곧바로 걸어가 앉는다
function sitDown(seat) {
  // 비행 중이었다면 먼저 착지한 뒤 걸어가 앉는다
  if (flight && flight.on) { flight.land(() => sitDown(seat)); return; }
  ensureZone(seat.zoneId);
  if (ui.close) ui.close();
  if (player.mode === 'seated') {
    // 다른 벤치를 눌렀다면 먼저 일어나서 그쪽으로 간다
    player.standUp();
    ui.hideSitCard();
  }
  const dist = Math.hypot(player.pos.x - seat.seatPos.x, player.pos.z - seat.seatPos.z);
  if (dist < 1.15) { doSit(seat); return; }
  player.walkTo([[seat.seatPos.x, seat.seatPos.z]], {
    speed: 4.4,
    onArrive: () => doSit(seat)
  });
  ui.toast(`${seat.label || '벤치'} 쪽으로 이동`);
}

function doSit(seat) {
  // 비행 중이었다면 먼저 착지한다 (미니맵·내부 호출 포함 모든 경로)
  if (flight && flight.on) { flight.land(() => doSit(seat)); return; }
  player.sit(seat);
  const z = deps.zones[seat.zoneId];
  ui.showSitCard(`${seat.label} · ${z ? z.name : ''}`, seat.view || '');
  if (ui.close && !document.querySelector('#modal')?.classList.contains('hidden')) ui.close();
}

function wireButtons() {
  const lookBtn = document.getElementById('btn-look');
  if (lookBtn) lookBtn.addEventListener('click', () => { if (controls) controls.requestLock(); });
  document.getElementById('btn-course').addEventListener('click', () => ui.showCourses());
  document.getElementById('btn-help').addEventListener('click', () => ui.showHelp());
  document.getElementById('btn-garden').addEventListener('click', () => goToZone('garden', true));
  document.getElementById('btn-stand').addEventListener('click', () => {
    player.standUp();
    ui.hideSitCard();
  });
  const storyBtn = document.getElementById('btn-story');
  if (storyBtn) storyBtn.addEventListener('click', () => ui.showStorybook());
  const modeBtn = document.getElementById('btn-mode');
  if (modeBtn) modeBtn.addEventListener('click', () => ui.setMode(progress.state.mode === 'escape' ? 'free' : 'escape'));
  const friendBtn = document.getElementById('btn-friend');
  if (friendBtn) friendBtn.addEventListener('click', () => onFriendToggle());
  const livingBtn = document.getElementById('btn-living');
  if (livingBtn) livingBtn.addEventListener('click', () => onLivingToggle());
  const wishBtn = document.getElementById('btn-wish');
  if (wishBtn) wishBtn.addEventListener('click', () => ui.showGemBook());
  // 시점 토글(은서 3인칭 ↔ 1인칭)
  const viewBtn = document.getElementById('btn-view');
  if (viewBtn) viewBtn.addEventListener('click', () => setView(player.view === 'third' ? 'first' : 'third'));
  // 별빛 타기 ↔ 내리기
  const flyBtn = document.getElementById('btn-fly');
  if (flyBtn) flyBtn.addEventListener('click', () => onFlyToggle());
  // 비행 높이 ▲▼ (누르고 있는 동안 상승·하강)
  const hold = (id, fn) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
      fn(true);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => el.addEventListener(t, () => fn(false)));
  };
  hold('fly-up', (v) => flight && flight.pressUp(v));
  hold('fly-down', (v) => flight && flight.pressDown(v));
}

/* ── 시점(은서 3인칭 ↔ 1인칭) · 별빛 타기 HUD ── */
function syncAvatarVisibility() {
  if (!avatar) return;
  const show = player.view === 'third' || (flight && flight.on);
  avatar.setVisible(show);
}

function setView(v) {
  if (flight && flight.on && v === 'first') {
    ui.toast('비행 중에는 은서 시점으로 보여요 · 🚶 내린 뒤 1인칭으로 바꿀 수 있어요');
    return;
  }
  player.view = v === 'first' ? 'first' : 'third';
  syncAvatarVisibility();
  player.applyCamera();
  updateTopButtons();
  ui.toast(player.view === 'third' ? '👧 은서 시점 · 은서가 앞서 걸어요' : '👁️ 1인칭 · 은서 눈으로 구경해요');
}

function updateTopButtons() {
  const vb = document.getElementById('btn-view');
  if (vb) {
    const third = player && player.view === 'third';
    vb.textContent = third ? '👧 은서 시점' : '👁️ 1인칭';
    vb.classList.toggle('on', third);
    vb.setAttribute('aria-pressed', String(third));
  }
  const fb = document.getElementById('btn-fly');
  if (fb) {
    const on = !!(flight && flight.on);
    fb.textContent = on ? '🚶 내리기' : '🪽 별빛 타기';
    fb.classList.toggle('on', on);
    fb.setAttribute('aria-pressed', String(on));
  }
  const pad = document.getElementById('fly-pad');
  if (pad) {
    pad.classList.toggle('hidden', !(flight && flight.on));
    pad.setAttribute('aria-hidden', String(!(flight && flight.on)));
  }
  document.body.classList.toggle('flying', !!(flight && flight.on));
}

function onFlyToggle() {
  if (!flight) return;
  if (flight.on) { flight.land(); return; }
  if (progress.state.friendOn === false) {
    progress.setFriendOn(true);
    friend.setEnabled(true);
    ui.updateHud();
  }
  if (ui.close) ui.close();
  if (!flight.enter()) ui.toast('지금은 탈 수 없어요');
  syncAvatarVisibility();
  updateTopButtons();
}

// 현위치 칩(#zone-badge)을 누르면 미니맵 접기/펼치기 토글 (모바일에서 별빛 친구가 우상단을 시원하게 쓸 수 있게)
function wireMinimapToggle() {
  const badge = document.getElementById('zone-badge');
  const wrap = document.getElementById('minimap-wrap');
  if (!badge || !wrap) return;
  const chev = badge.querySelector('.zone-chev');
  const apply = (on) => {
    wrap.classList.toggle('hidden', !on);
    document.body.classList.toggle('map-hidden', !on);
    badge.setAttribute('aria-expanded', String(on));
    badge.title = on ? '현위치 칩을 누르면 미니맵을 접어요' : '현위치 칩을 누르면 미니맵을 펼쳐요';
    if (chev) chev.textContent = on ? '▾' : '▸';
  };
  apply(true);
  badge.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    apply(wrap.classList.contains('hidden'));
  });
}

function onFriendToggle() {
  // 비행 중에 친구를 끄면 탈것이 사라지므로, 먼저 내린 뒤 토글한다
  if (flight && flight.on) { flight.land(() => onFriendToggle()); return; }
  const on = !(progress.state.friendOn !== false);
  progress.setFriendOn(on);
  friend.setEnabled(on);
  ui.updateHud();
  ui.toast(on ? '✨ 별빛 친구 ON' : '✨ 별빛 친구 OFF');
}
function onModeChanged(mode) {
  ui.updateHud();
  if (mode === 'free') {
    ui.toast('🖼 자유 관람 모드 · 비밀 문을 누르면 바로 열려요');
    friend.say('자유 관람 모드야! 문을 누르면 바로 열수 있어 ✨', 3800);
  } else {
    ui.toast('🗝️ 방탈출 모드 · 그림 퍼즐 5개를 풀어야 문이 열려요');
    friend.say('방탈출 모드! 그림마다 숨은 퍼즐을 찾아 문을 열자!', 4000);
  }
}
function onLivingToggle() {
  const on = !(progress.state.livingOn !== false);
  progress.setLivingOn(on);
  living.setEnabled(on);
  // 아직 확인 안 한 living 파일이 있으면 확인
  if (on) for (const z of Object.keys(zoneState)) if (zoneState[z] === 'loaded') for (const id of zoneArt[z] || []) living.ensure(id).catch(() => { });
  ui.updateHud();
  ui.toast(on ? '🎞 움직이는 그림 ON' : '🎞 움직이는 그림 OFF (원본 정지)');
}

/* ── 소원 분수대 · 스토리 ─────────────────────────────── */
function onFountainOpen() {
  ui.showFountain();
}
function onFountainThrow(added) {
  if (!fountainFX) return;
  added.forEach((g) => fountainFX.addGem(g.hall, true));
  ui.updateHud();
}
function onWishMade(text, gems) {
  const w = progress.addWish(text, gems);
  if (fountainFX) fountainFX.fly();
  ui.updateHud();
  ui.toast('🕊 비둘기가 소원을 물고 날아올랐어요!');
  friend.say('비둘기가 네 소원을 하늘로 가져갔어! 🕊✨', 4500);
  return w;
}
function onStorySaved() {
  ui.updateHud();
  friend.celebrate('이야기를 들려줘서 고마워! 📖 이야기 스탬프 도장을 받았어!');
}

// 도슨트의 '이 작품에 저장한 이야기' 라디오 선택 → 그 이야기의 움직이는 그림을 벽 액자에서 재생
function onStorySelect(artId, storyId) {
  if (!living) return;
  const story = storyId ? living.storiesFor(artId).find((s) => s.id === storyId) : null;
  living.selectStory(artId, storyId || null).then(() => {
    if (!storyId) { ui.toast('🖼 원래 그림으로 돌아왔어요'); return; }
    if (story && story.video) ui.toast(`🎬 벽면 액자에서 《${story.title}》이(가) 움직여요`);
    else ui.toast('🎙️ 이 이야기는 녹음만 있어요 · 벽면은 원래 그림이에요');
  }).catch(() => { });
}

function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

/* ── 은서 캐릭터 갱신 (걷기·앉기·비행 자세) ────────────── */
let avatarPrev = null;
let avatarSpeed = 0;

function updateAvatar(dt) {
  if (!avatar) return;
  if (!avatarPrev) avatarPrev = { x: player.pos.x, z: player.pos.z };
  const dx = player.pos.x - avatarPrev.x, dz = player.pos.z - avatarPrev.z;
  const inst = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
  avatarSpeed += (inst - avatarSpeed) * Math.min(1, dt * 8);
  avatarPrev.x = player.pos.x; avatarPrev.z = player.pos.z;
  let moveYaw = null;
  if (inst > 0.3) moveYaw = Math.atan2(-dx, -dz);

  let y = 0;
  let pose = 'walk';
  if (flight && flight.on) { y = flight.avatarY; pose = 'ride'; }
  else if (player.mode === 'seated' && player.seatInfo) { y = avatar.seatY(player.seatInfo.seatPos.y); pose = 'sit'; }

  avatar.update(dt, {
    x: player.pos.x, z: player.pos.z, y,
    yaw: player.yaw,
    speed: Math.min(8, avatarSpeed),
    moveYaw, pose, groundY: 0
  });
}

/* ── 루프 ─────────────────────────────────────────────── */
let last = performance.now();
let hudTimer = 0;
let currentZoneShown = 'rotunda';
let clockT = 0;

function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clockT += dt;

  if (controls) controls.update(dt);
  if (flight && flight.on) flight.update(dt);
  player.update(dt, input);
  updateAvatar(dt);

  // 조명 리깅
  for (const l of deps.lights) {
    const z = deps.zones[l.zoneId];
    if (!z) continue;
    const d = Math.hypot(z.worldCenter[0] - player.pos.x, z.worldCenter[1] - player.pos.z);
    const f = Math.max(0, Math.min(1, 1.5 - d / (z.radius * 2.1)));
    l.light.intensity = l.base * f;
  }

  // 비밀 문 애니메이션
  for (const door of Object.values(deps.doors || {})) door.update(dt);

  // 분수대 보석·비둘기
  if (fountainFX) fountainFX.update(dt, clockT);

  // 움직이는 그림 텍스처 갱신
  if (living) living.tick();

  // 별빛 친구
  if (friend) {
    const moving = (input.forward || input.back || input.left || input.right) || player.mode === 'auto'
      || (flight && flight.on && (flight.state.mode === 'rise' || Math.hypot(flight.state.vx, flight.state.vz) > 0.6));
    friend.update(dt, camera, moving);
  }

  // 존 진입 감지 + 지연 로딩 (뒷방은 들어갈 때만 로딩)
  if (now - lastZoneCheck > 300) {
    lastZoneCheck = now;
    const zid = player.zoneId();
    if (zid && zid !== currentZoneShown) {
      currentZoneShown = zid;
      enterZone(zid);
    }
    if (zid) ensureZone(zid);
    if (zid && zid !== 'rotunda' && zid !== 'garden' && now - lastHealCheck > 3500) {
      lastHealCheck = now;
      healZone(zid);
    }
  }

  // 그림 근처를 지나가면 별빛 친구가 호기심 질문을 던진다
  if (now - lastFriendCheck > 500) {
    lastFriendCheck = now;
    if (friend && friend.enabled && !friend.saying && player.mode !== 'seated' && !(flight && flight.on)) {
      const zid = player.zoneId();
      if (zid && zid !== 'rotunda' && zid !== 'garden') {
        let nearest = null, nd = 99;
        for (const e of deps.interactiveArt) {
          if (e.zoneId !== zid || e.sculpture) continue;
          const wp = new THREE.Vector3(); e.mesh.getWorldPosition(wp);
          const d = Math.hypot(wp.x - player.pos.x, wp.z - player.pos.z);
          if (d < nd) { nd = d; nearest = e; }
        }
        if (nearest && nd < 4.2 && (lastFriendArt !== nearest.artId || now - lastFriendArtAt > 24000)) {
          const art = artData[nearest.artId];
          if (art) {
            lastFriendArt = nearest.artId; lastFriendArtAt = now;
            friend.say(`《${art.title}》 — ${art.kid.q}`, 5200);
          }
        }
      }
    }
  }

  minimap.draw(player);
  renderer.render(scene, camera);
  if (now - hudTimer > 90) { hudTimer = now; }
}
