// input.js — GTA 스타일 1인칭 컨트롤
//   데스크톱: 화면 클릭 → Pointer Lock(마우스만 움직여 시선) + 드래그 병행 + 휠 FOV 줌 + WASD(걷기) + Shift(별빛 비행 가속)
//   터치    : 좌하단 고정 조이스틱(이동) + 화면 어디든 터치 드래그 시선 회전 + 두 손가락 핀치 줌
//   공통    : 탭/클릭은 포인터 좌표(고정 시에는 중앙 조준점) 레이캐스트 → onTap(px, py) 로 넘긴다
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

export const LOOK_SENS = {
  lock: 0.0022,    // rad / CSS px (Pointer Lock)
  drag: 0.0028,    // rad / CSS px (마우스 드래그)
  touch: 0.0048,   // rad / CSS px (오른쪽 절반 터치 드래그)
};
// 방향키(← → ↑ ↓) 시점 회전 속도 (rad / s) — 누르고 있는 동안 매 프레임 addLook 으로 쌓여 mouse 와 같은 player.look() 클램프를 거친다
const KEY_LOOK_SPEED = { yaw: 1.9, pitch: 1.25 };
export const FOV = { base: 60, zoom: 32, wheel: 0.03, rate: 14 };

const JOY_R = 54;        // 플로팅 조이스틱 노브 최대 이동 반경(px)
const JOY_DEAD = 0.16;   // 이보다 살짝 밀면 이동
const JOY_RUN = 0.88;    // 끝까지 밀면 가속 — 지상 보행 대신 별빛 비행(flight.js)에서만 속도가 올라간다
const TAP_SLOP = 12;     // 이보다 많이 움직이면 탭이 아니라 드래그
const TAP_MS = 1500;     // 손가락을 거의 움직이지 않고 뗐으면 탭 (움직임이 기준, 시간은 관대하게)

export function createInput({ canvas, camera, player, input, isTouch = false, onTap = null, onProbe = null, onLockChange = null }) {
  const $ = (s) => document.querySelector(s);
  const crosshair = $('#crosshair');
  const joyFixed = $('#joystick');
  const modalEl = $('#modal');
  const modalOpen = () => !!modalEl && !modalEl.classList.contains('hidden');

  const state = { fov: FOV.base, fovTarget: FOV.base, locked: false, hoverT: 0 };
  const pending = { x: 0, y: 0 };                       // 아직 적용하지 않은 시선 회전량(rad) — 관성 꼬리
  const keyMove = { forward: false, back: false, left: false, right: false, run: false, up: false, down: false };
  const keyLook = { left: false, right: false, up: false, down: false };
  const stick = { x: 0, y: 0, active: false };
  const isTypingTarget = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ''));

  camera.fov = FOV.base;
  camera.updateProjectionMatrix();

  /* ── 이동 입력 합치기 (키보드 + 조이스틱) ───────────────── */
  function applyMove() {
    const blocked = modalOpen();
    const sx = stick.active ? stick.x : 0;
    const sy = stick.active ? stick.y : 0;
    input.forward = !blocked && (keyMove.forward || sy < -JOY_DEAD);
    input.back = !blocked && (keyMove.back || sy > JOY_DEAD);
    input.left = !blocked && (keyMove.left || sx < -JOY_DEAD);
    input.right = !blocked && (keyMove.right || sx > JOY_DEAD);
    input.run = !blocked && (keyMove.run || Math.hypot(sx, sy) > JOY_RUN);
    input.up = !blocked && !!keyMove.up;
    input.down = !blocked && !!keyMove.down;
    // 보행 속도 배율: 개인전 갤러리처럼 조이스틱을 미는 만큼(0~1) 비례, 키보드 WASD 는 항상 1.
    // 달리기(input.run)는 지상 보행(controls.js)에서는 쓰지 않고 별빛 비행(flight.js)에서만 쓴다.
    const keyMoving = keyMove.forward || keyMove.back || keyMove.left || keyMove.right;
    input.walkScale = blocked ? 0 : (keyMoving ? 1 : (stick.active ? clamp(Math.hypot(sx, sy), 0, 1) : 1));
  }

  /* ── 키보드 ──────────────────────────────────────────── */
  const keys = Object.create(null);
  function syncKeys() {
    // WASD = 걷기 이동, 방향키 = 시점 회전 (2026-12-20 사용자 요청)
    keyMove.forward = !!keys.KeyW;
    keyMove.back = !!keys.KeyS;
    keyMove.left = !!keys.KeyA;
    keyMove.right = !!keys.KeyD;
    keyMove.run = !!(keys.ShiftLeft || keys.ShiftRight);
    keyMove.up = !!(keys.Space || keys.KeyE);
    keyMove.down = !!(keys.KeyQ || keys.KeyZ);
    keyLook.left = !!keys.ArrowLeft;
    keyLook.right = !!keys.ArrowRight;
    keyLook.up = !!keys.ArrowUp;
    keyLook.down = !!keys.ArrowDown;
    applyMove();
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') { exitLock(); return; }   // 브라우저 기본 동작이 없는 환경(웹뷰·헤드리스)까지 함께 처리
    if (e.code === 'KeyR') { resetZoom(); return; }
    if (isTypingTarget(e.target)) return;              // 입력창(도슨트 메모·소원·녹음 메모)에서는 방향키·문자키를 시점/이동으로 먹지 않는다
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    syncKeys();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; syncKeys(); });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; syncKeys(); });

  /* ── 시선 회전 대기열 (감도·감쇠) ──────────────────────── */
  function addLook(dYaw, dPitch) {
    pending.x += dYaw;
    pending.y += dPitch;
  }
  function flushLook(dt) {
    if (!pending.x && !pending.y) return;
    const k = 1 - Math.exp(-dt * 26);
    const ax = pending.x * k, ay = pending.y * k;
    player.look(ax, ay);
    pending.x -= ax; pending.y -= ay;
    if (Math.abs(pending.x) < 1e-5) pending.x = 0;
    if (Math.abs(pending.y) < 1e-5) pending.y = 0;
  }

  /* ── FOV 줌 ──────────────────────────────────────────── */
  function setFovTarget(v) { state.fovTarget = clamp(v, FOV.zoom, FOV.base); }
  function zoomBy(deg) { setFovTarget(state.fovTarget + deg); }
  function resetZoom() { state.fovTarget = FOV.base; }
  function fovNow() { return state.fov; }

  canvas.addEventListener('wheel', (e) => {
    if (modalOpen()) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
    const d = e.deltaY * unit;
    if (!d) return;
    zoomBy(d * FOV.wheel);   // 휠업 = 확대(FOV 축소)
  }, { passive: false });
  canvas.addEventListener('dblclick', () => resetZoom());   // 더블클릭 = 줌 초기화

  /* ── Pointer Lock ────────────────────────────────────── */
  function requestLock() {
    if (isTouch || state.locked || !canvas.requestPointerLock) return false;
    if (player.mode === 'auto') return false;   // 자동 이동 중엔 시선을 고정하지 않는다
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
      return true;
    } catch (_) { return false; }
  }
  function exitLock() {
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (_) { /* noop */ } }
  }
  function toggleLock() { if (state.locked) exitLock(); else requestLock(); }

  function setHot(on) { if (crosshair) crosshair.classList.toggle('hot', !!on); }

  function onLockChanged() {
    const lockedNow = document.pointerLockElement === canvas;
    if (lockedNow === state.locked) return;
    state.locked = lockedNow;
    document.body.classList.toggle('locked', lockedNow);
    if (!lockedNow) setHot(false);
    else state.hoverT = 1;   // 다음 프레임에 바로 조준 대상 확인
    if (onLockChange) onLockChange(lockedNow);
  }
  document.addEventListener('pointerlockchange', onLockChanged);
  document.addEventListener('pointerlockerror', () => {
    state.locked = false;
    document.body.classList.remove('locked');
    if (onLockChange) onLockChange(false);
  });

  document.addEventListener('mousemove', (e) => {
    if (!state.locked) return;
    const dx = e.movementX || 0, dy = e.movementY || 0;
    if (dx || dy) addLook(dx * LOOK_SENS.lock, dy * LOOK_SENS.lock);
  });

  /* ── 데스크톱 포인터 (드래그 회전 · 클릭 판정) ──────────── */
  let mouseDown = false, moved = 0, lastX = 0, lastY = 0, downT = 0;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return onTouchDown(e);
    if (e.button === 2) return;
    mouseDown = true; moved = 0; downT = performance.now();
    lastX = e.clientX; lastY = e.clientY;
    if (!state.locked) { try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* noop */ } }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return onTouchMove(e);
    if (!mouseDown || state.locked) return;   // 고정 중에는 mousemove(movementX) 로 회전
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 3) addLook(dx * LOOK_SENS.drag, dy * LOOK_SENS.drag);
  });

  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') return onTouchEnd(e);
    const wasDown = mouseDown;
    mouseDown = false;
    if (!wasDown) return;
    if (state.locked) {
      // 고정 상태: 화면 중앙 조준점 기준으로 집는다
      if (moved < TAP_SLOP) onTapAt(window.innerWidth / 2, window.innerHeight / 2);
      return;
    }
    const wasDrag = moved > 9 || performance.now() - downT > 800;
    if (wasDrag) return;
    // 빈 곳(작품·벤치·키오스크·포털이 아닌 곳)을 클릭하면 시선 고정
    const hit = onTapAt(e.clientX, e.clientY);
    if (!hit) requestLock();
  });
  canvas.addEventListener('pointercancel', () => { mouseDown = false; });

  function onTapAt(px, py) {
    if (modalOpen()) return true;
    if (typeof onTap !== 'function') return false;
    return !!onTap(px, py);
  }

  /* ── 터치 (좌하단 고정 조이스틱은 DOM 이벤트로 · 캔버스는 어디서나 시선 드래그 · 핀치 줌) ── */
  const pts = new Map();          // pointerId -> {x, y, x0, y0, moved, t0}
  let lastTouch = null;           // 마지막 터치 해제 기록 (검증·디버그용)
  let touchLook = null;           // { id, x, y }
  let pinch = null;               // { d0, fov0 }

  function onTouchDown(e) {
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0, t0: performance.now() });

    if (pts.size >= 2) {
      // 두 손가락: 시선 회전은 놓고 핀치 줌
      touchLook = null;
      const [a, b] = [...pts.values()];
      pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, fov0: state.fovTarget };
      return;
    }
    if (pinch) return;
    // 고정 조이스틱(#joystick) 위가 아닌 캔버스의 어느 곳이든 드래그하면 오른쪽과 똑같이 시선이 회전한다.
    touchLook = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }

  function onTouchMove(e) {
    const p = pts.get(e.pointerId);
    if (!p) return;
    p.moved += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y);
    p.x = e.clientX; p.y = e.clientY;

    if (pinch && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      setFovTarget(pinch.fov0 * (pinch.d0 / d));   // 벌리면 확대
      return;
    }
    if (touchLook && touchLook.id === e.pointerId) {
      const dx = e.clientX - touchLook.x, dy = e.clientY - touchLook.y;
      touchLook.x = e.clientX; touchLook.y = e.clientY;
      addLook(dx * LOOK_SENS.touch, dy * LOOK_SENS.touch);
    }
  }

  function onTouchEnd(e) {
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    if (pinch) {
      if (pts.size < 2) pinch = null;
      return;
    }
    if (touchLook && touchLook.id === e.pointerId) {
      const dt = p ? performance.now() - p.t0 : 9e9;
      const tap = !!p && p.moved < TAP_SLOP && dt < TAP_MS;
      lastTouch = { where: 'look', moved: p ? Math.round(p.moved) : -1, ms: Math.round(dt), tap };
      touchLook = null;
      if (tap) onTapAt(p.x0, p.y0);
    }
  }
  /* 고정 조이스틱(좌하단) — 기존 위치를 기억하는 사용자를 위해 유지 */
  let fixedId = null;
  if (joyFixed) {
    const knob = joyFixed.querySelector('.stick-knob');
    const moveFixed = (e) => {
      const r = joyFixed.getBoundingClientRect();
      const max = r.width / 2 - 12;
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      if (knob) knob.style.transform = `translate(${dx}px, ${dy}px)`;
      stick.active = true; stick.x = dx / max; stick.y = dy / max;
      applyMove();
    };
    const endFixed = (e) => {
      if (fixedId !== e.pointerId) return;
      fixedId = null;
      stick.active = false; stick.x = 0; stick.y = 0;
      if (knob) knob.style.transform = 'translate(0, 0)';
      applyMove();
    };
    joyFixed.addEventListener('pointerdown', (e) => {
      fixedId = e.pointerId;
      try { joyFixed.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
      moveFixed(e);
    });
    joyFixed.addEventListener('pointermove', (e) => { if (fixedId === e.pointerId) moveFixed(e); });
    joyFixed.addEventListener('pointerup', endFixed);
    joyFixed.addEventListener('pointercancel', endFixed);
  }

  /* ── 프레임 갱신 ─────────────────────────────────────── */
  function probeCrosshair() {
    // 고정 상태에서 조준점이 작품·벤치 등을 가리키면 조준점을 금색으로 (동작은 하지 않음)
    if (!crosshair || typeof onProbe !== 'function') return;
    setHot(onProbe(window.innerWidth / 2, window.innerHeight / 2));
  }

  function update(dt) {
    // 방향키 시점 회전 — ← → 좌우(yaw), ↑ ↓ 상하(pitch). 모달이나 입력창에 포커스가 있으면 회전하지 않는다.
    if (!modalOpen() && !isTypingTarget(document.activeElement)) {
      const ky = (keyLook.right ? 1 : 0) - (keyLook.left ? 1 : 0);
      const kp = (keyLook.down ? 1 : 0) - (keyLook.up ? 1 : 0);
      if (ky || kp) addLook(ky * KEY_LOOK_SPEED.yaw * dt, kp * KEY_LOOK_SPEED.pitch * dt);
    }
    flushLook(dt);

    if (Math.abs(state.fov - state.fovTarget) > 0.02) {
      state.fov = damp(state.fov, state.fovTarget, FOV.rate, dt);
      camera.fov = state.fov;
      camera.updateProjectionMatrix();
    } else if (camera.fov !== state.fovTarget) {
      state.fov = state.fovTarget;
      camera.fov = state.fov;
      camera.updateProjectionMatrix();
    }

    if (state.locked && player.mode === 'auto') exitLock();

    if (state.locked) {
      state.hoverT += dt;
      if (state.hoverT > 0.12) { state.hoverT = 0; probeCrosshair(); }
    }
  }

  return {
    input, update, applyMove, requestLock: toggleLock, exitLock, resetZoom, setFovTarget, zoomBy,
    get locked() { return state.locked; },
    get fov() { return state.fov; },
    get fovTarget() { return state.fovTarget; },
    fovNow,
    _debug: () => ({ pts: pts.size, pinch: !!pinch, look: !!touchLook,
      stick: { ...stick }, pending: { ...pending }, lastTouch, keyLook: { ...keyLook } }),
  };
}
