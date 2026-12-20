// avatar.js — 은서(Candy) 3D 캐릭터
//   단정한 검정 중단발(일자 앞머리 + 안으로 감기는 단발 셸) · 은서 얼굴 사진 텍스처 · 하늘색 단정한 원피스(흰 칼라) · 흰 양말 · 남색 단화.
//   얼굴은 img/candy_face.png (2026-12-20 (6): 고화질 정면 사진 attachments/2026-12-20/IMG_0295...jpg 1536×2048 에서
//   **순수 얼굴 전체**(이마·눈썹·눈·코·입·양 볼·턱선) 716×876 크롭 → 1024×1253 RGBA, 기울기 2.6° 보정·타원 알파 페더,
//   _tools/build_face.py)을 머리 구체 정면에 **정사영(orthographic) 역투영**으로 구워 넣는다:
//   구면 equirect 캔버스의 각 픽셀(lon,lat) → 구면 위 정면 좌표 X=-sin(lon)cos(lat), Y=sin(lat) →
//   사진 좌표로 역산해 샘플링하므로, 정면에서 볼 때 사진의 비율이 1:1 그대로 유지된다(잡아늘어짐 없음).
//   사진은 머리 앞면 개구부(앞머리 아래 ~ 턱끝, 양 볼)를 크게 채우고, 사진 바깥(볼 바깥·턱 아래·귀·뒤통수)은
//   전부 3D 피부색(#f7c6b4 — 새 사진의 화사한 복숭아빛 살구색)이 드러난다 — 턱 아래·옆머리의 검은 띠 없이 화사한 살색.
//   걷기(팔·다리 스윙) / 서 있을 때 숨쉬기·고개 돌리기 / 벤치에 앉기 / 별빛 친구 등에 올라타기 자세.
import * as THREE from '../vendor/three.module.js';

const std = (o) => new THREE.MeshStandardMaterial(o);
const D2R = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// 모델은 발끝 y=0, 정수리는 y≈1.12 (여기에 S 를 곱해 실제 키가 된다)
const S = 1.1;
const HIP = 0.50;                 // 모델 좌표의 골반 높이

export function createCandyAvatar(scene) {
  const root = new THREE.Group();
  root.name = 'candy-avatar';
  root.scale.setScalar(S);
  scene.add(root);

  const bob = new THREE.Group();          // 숨쉬기·걷기 흔들림·몸 기울기
  root.add(bob);

  // ── 재질 ────────────────────────────────────────────
  // 피부톤은 얼굴 사진(candy_face.png, IMG_0295 — 장면 조명 아래에서 환한 복숭아빛 살구색으로 렌더되는 톤)과 통일한다 (2026-12-20 (6): 얼굴·목·팔·다리 한 톤)
  const skin = std({ color: '#f7c6b4', roughness: 0.62, metalness: 0.0 });
  const skinSoft = std({ color: '#eeb7a3', roughness: 0.7 });
  const topMat = std({ color: '#7fc9ec', roughness: 0.62 });      // 하늘색 상의
  const skirtMat = std({ color: '#5fb3dd', roughness: 0.6, side: THREE.DoubleSide });
  const white = std({ color: '#fdfcf8', roughness: 0.6 });
  const navy = std({ color: '#2b3350', roughness: 0.5 });

  // ── 다리 ────────────────────────────────────────────
  const makeLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.068, HIP, 0);
    bob.add(hip);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.053, 0.175, 5, 10), skin);
    thigh.position.y = -0.10;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.20;
    hip.add(knee);
    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.15, 5, 10), skin);
    calf.position.y = -0.085;
    knee.add(calf);
    // 흰 양말
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.048, 0.11, 12), white);
    sock.position.y = -0.155;
    knee.add(sock);
    // 남색 단화 (앞코는 -z)
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.155), navy);
    shoe.position.set(0, -0.225, -0.026);
    knee.add(shoe);
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.043, 10, 8), navy);
    toe.scale.set(1, 0.62, 0.9);
    toe.position.set(0, -0.235, -0.1);
    knee.add(toe);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.016, 0.03), navy);
    strap.position.set(0, -0.196, -0.03);
    knee.add(strap);
    return { hip, knee };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // ── 몸통 · 하늘색 원피스 ────────────────────────────
  const torso = new THREE.Group();
  torso.position.y = HIP;
  bob.add(torso);
  const blouse = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.122, 0.30, 16), topMat);
  blouse.position.y = 0.16;
  torso.add(blouse);
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.108, 0.045, 16), skirtMat);
  waist.position.y = 0.032;
  torso.add(waist);
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.185, 0.20, 20, 1, true), skirtMat);
  skirt.position.y = -0.08;
  torso.add(skirt);
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.183, 0.007, 6, 22), white);
  hem.rotation.x = Math.PI / 2;
  hem.position.y = -0.178;
  torso.add(hem);
  // 흰 칼라 + 단추
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.074, 0.026, 14), white);
  collar.position.y = 0.316;
  torso.add(collar);
  const front = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.17, 0.012), white);
  front.position.set(0, 0.235, -0.104);
  torso.add(front);
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), white);
    btn.position.set(0, 0.27 - i * 0.05, -0.113);
    torso.add(btn);
  }

  // ── 팔 ──────────────────────────────────────────────
  const makeArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.112, 0.30, 0);
    torso.add(shoulder);
    // 짧은 하늘색 소매 (어깨에서 팔 위쪽을 감싼다)
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.053, 0.062, 5, 12), topMat);
    sleeve.position.y = -0.05;
    shoulder.add(sleeve);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.095, 5, 10), skin);
    upper.position.y = -0.105;
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.185;
    shoulder.add(elbow);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.10, 5, 10), skin);
    fore.position.y = -0.065;
    elbow.add(fore);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), skinSoft);
    hand.scale.set(0.9, 1.0, 0.75);
    hand.position.y = -0.14;
    elbow.add(hand);
    return { shoulder, elbow };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // ── 목 · 머리 ───────────────────────────────────────
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.07, 12), skin);
  neck.position.y = 0.345;
  torso.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.375;             // 몸통 기준 목 위
  // 얼굴 가로 비율(2026-12-20): 사진(IMG_9416) 속 은서의 갸름한 얼굴 비율에 맞춰
  //  머리 전체(두개골·얼굴 텍스처·머리카락·귀)의 X 폭을 18% 줄여 타원형으로 만든다.
  //  head 그룹 하나만 줄여서 머리카락·얼굴·목 연결부가 어긋나 틈이 생기지 않는다.
  const HEAD_X = 0.82;
  head.scale.x = HEAD_X;
  torso.add(head);

  // ── 머리 전체 피부 텍스처 (2026-12-20 (6): 고화질 정면 사진 IMG_0295 순수 얼굴 전체를 정사영 역투영) ─────────
  //  머리 구체 전체용 equirect 캔버스(2048×1024)에 피부 바탕(#f7c6b4)을 깔고, 정면 반구
  //  (u 0.5~1.0)의 각 픽셀을 구면 위 정면 좌표로 바꿔 img/candy_face.png(순수 얼굴 사진, 알파 페더)에서 샘플링한다.
  //   · SphereGeometry 정면(-z)은 u=0.75. lon=(u-0.75)·2π, lat=(0.5-v)·π,
  //     구면 위 정면 좌표 X=-sin(lon)·cos(lat) (월드 +x = 보는 사람 왼쪽), Y=sin(lat).
  //   · 사진: 가로 s∈[0,1] → X ∈ ±FACE_HALF_X (1:1 비율), 세로 t∈[0,1] → Y = FACE_YTOP - t·FACE_SPAN.
  //     → 정면에서 볼 때 사진이 잡아늘려지지 않고 그대로 보이며, 사진 맨 위(이마 헤어라인 위)는 3D 앞머리 밴드
  //       밑선(Y≈0.307) 뒤·윗머리 캡 뒤에 숨고, 맨 아래(턱끝)는 목이 시작되는 Y≈-0.85 에 닿아 개구부 세로를 꽉 채운다.
  //   · 사진 바깥(알파 0)은 캔버스 피부 바탕(#f7c6b4) 그대로 → 볼 바깥·턱 아래·귀·뒤통수는 밝은 살색.
  const SKIN_HEX = '#f7c6b4';           // 몸 피부·목·팔 재질과 같은 톤 (#f7c6b4 = 247,198,180 환한 복숭아빛 살구색)
  const HEAD_TEX_W = 2048, HEAD_TEX_H = 1024;
  // 2026-12-20 (6) 새 사진(IMG_0295, 크롭 716×876 비율 0.817) 기준 정사영 역투영 상수:
  //  화면 비율 = (2·HALF_X·0.82) / (SPAN·1.04) = 0.817 → 사진 비율과 1:1 (잡아늘림 없음).
  const FACE_HALF_X = 0.720;           // 사진 가로 절반이 덮는 구면 X (좌우 ±358px = 얼굴 양 볼 끝)
  const FACE_YTOP = 0.470;             // 사진 맨 위(이마 헤어라인 위)의 Y=sin(lat) — 3D 앞머리 밴드·윗머리 뒤에 숨는다
  const FACE_SPAN = 1.360;             // 사진 세로 전체가 덮는 Y 길이 (아래 끝 -0.890 = 턱끝이 목 시작 높이에 닿는다)
  const headCanvas = document.createElement('canvas');
  headCanvas.width = HEAD_TEX_W; headCanvas.height = HEAD_TEX_H;
  const hctx = headCanvas.getContext('2d');
  hctx.fillStyle = SKIN_HEX; hctx.fillRect(0, 0, HEAD_TEX_W, HEAD_TEX_H);
  const headTex = new THREE.CanvasTexture(headCanvas);
  headTex.colorSpace = THREE.SRGBColorSpace;
  headTex.anisotropy = 4;
  const headMat = std({ map: headTex, roughness: 0.62, metalness: 0.0 });

  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // 얼굴 사진을 불러오면(투명 배경 알파 페더) 정면 반구에 정사영 역투영해 캔버스에 굽는다
  new THREE.TextureLoader().load('img/candy_face.png', (faceTexLoaded) => {
    const faceImg = faceTexLoaded.image;
    const FW = faceImg.width || faceImg.naturalWidth, FH = faceImg.height || faceImg.naturalHeight;
    const fc = document.createElement('canvas'); fc.width = FW; fc.height = FH;
    const fx = fc.getContext('2d', { willReadFrequently: true });
    fx.drawImage(faceImg, 0, 0, FW, FH);
    const src = fx.getImageData(0, 0, FW, FH).data;
    const out = hctx.createImageData(HEAD_TEX_W, HEAD_TEX_H);
    const od = out.data;
    const SK = [247, 198, 180];          // #f7c6b4
    for (let i = 0, n = HEAD_TEX_W * HEAD_TEX_H; i < n; i++) { od[i * 4] = SK[0]; od[i * 4 + 1] = SK[1]; od[i * 4 + 2] = SK[2]; od[i * 4 + 3] = 255; }
    const W = HEAD_TEX_W, H = HEAD_TEX_H;
    const PI = Math.PI;
    const sv = new Float32Array(W);
    for (let px = 0; px < W; px++) {
      const lon = ((px + 0.5) / W - 0.75) * 2 * PI;   // 정면(-z) u=0.75 기준 경도
      sv[px] = Math.sin(lon);
    }
    for (let py = 0; py < H; py++) {
      const lat = (0.5 - (py + 0.5) / H) * PI;
      const cl = Math.cos(lat), sl = Math.sin(lat);
      const t = (FACE_YTOP - sl) / FACE_SPAN;
      if (t <= 0 || t >= 1) continue;
      const ft = sstep(0, 0.02, t) * (1 - sstep(0.97, 1, t));   // 위·아래 끝자락 안전 페이드(알파 페더 위에 얇게)
      if (ft <= 0) continue;
      const v = t * (FH - 1);
      for (let px = (W >> 1); px < W; px++) {                      // 정면 반구(u 0.5~1.0)만 사진이 덮는다
        const X = -sv[px] * cl;                                     // 구면 위 정면 X 좌표
        const s = 0.5 - 0.5 * X / FACE_HALF_X;
        if (s <= 0 || s >= 1) continue;
        const u = s * (FW - 1);
        // 이중선형 보간 (RGB + 알파)
        const u0 = Math.floor(u), v0 = Math.floor(v), du = u - u0, dv = v - v0;
        const u1 = Math.min(u0 + 1, FW - 1), v1 = Math.min(v0 + 1, FH - 1);
        const i00 = (v0 * FW + u0) * 4, i10 = (v0 * FW + u1) * 4, i01 = (v1 * FW + u0) * 4, i11 = (v1 * FW + u1) * 4;
        const w00 = (1 - du) * (1 - dv), w10 = du * (1 - dv), w01 = (1 - du) * dv, w11 = du * dv;
        const sa = (src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11) / 255;
        const a = ft * sa;
        if (a <= 0.002) continue;
        const o = (py * W + px) * 4;
        for (let c = 0; c < 3; c++) {
          const col = src[i00 + c] * w00 + src[i10 + c] * w10 + src[i01 + c] * w01 + src[i11 + c] * w11;
          od[o + c] = SK[c] + (col - SK[c]) * a + 0.5;
        }
      }
    }
    hctx.putImageData(out, 0, 0);
    headTex.needsUpdate = true;
  });

  // 두개골 — 머리 전체가 하나의 피부 텍스처(얼굴 합성 포함)
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.116, 40, 28), headMat);
  skull.scale.set(1.0, 1.04, 0.96);
  skull.position.set(0, 0.1, -0.004);
  head.add(skull);
  // 귀
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), skin);
    ear.scale.set(0.45, 0.82, 0.65);
    ear.position.set(s * 0.102, 0.088, -0.004);
    head.add(ear);
  }

  // ── 검정 중단발 — 매끈하고 단정한 일체형 (2026-12-20 재조형) ──────────────
  //  조각조각 난 가닥(캡슐 16개 앞머리·구슬 9개 밑단) 대신 매끈한 한 덩어리 실루엣으로:
  //  ① 둥근 윗머리·뒤통수 캡  ② 이마를 따라 부드러운 아치로 내려오는 일자 앞머리 밴드
  //  ③ 밑단이 살짝 안쪽으로 감기는 중단발 셸(Lathe)  ④ 관자놀이 연결. 모두 같은 재질이라 이음새가 없다.
  const hairD = std({ color: '#1a1412', roughness: 0.56, metalness: 0.08, side: THREE.DoubleSide });
  // ① 윗머리·뒤통수 캡 — 정수리에서 이마 헤어라인(y≈0.135)까지 매끈하게
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.1278, 40, 24, 0, Math.PI * 2, 0, 1.18), hairD);
  crown.scale.set(1.03, 1.055, 1.045);
  crown.position.set(0, 0.1, -0.001);
  head.add(crown);
  // ② 앞머리 밴드 — 이마 위쪽에만 얹히는 프린지 (2026-12-20 (6): 밑선 y≈0.137 → 구면 Y≈0.307, 사진 이마 y≈625 —
  //    눈썹(사진 y≈705~770)을 가리지 않고 이마 위에만 자연스럽게 걸친다)
  const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.1292, 32, 10, -Math.PI / 2 - 1.15, 2.30, 0.90, 0.396), hairD);
  fringe.scale.set(1.03, 1.055, 1.045);
  fringe.position.set(0, 0.1, -0.001);
  head.add(fringe);
  // ③ 중단발 셸 — 뒤·옆 258°를 감싸 어깨선까지, 밑단은 살짝 안쪽으로 감긴 둥근 일자 컷
  const bobProfile = [
    new THREE.Vector2(0.109, -0.060),   // 밑단 안쪽 끝
    new THREE.Vector2(0.119, -0.052),
    new THREE.Vector2(0.128, -0.022),
    new THREE.Vector2(0.1305, 0.020),
    new THREE.Vector2(0.128, 0.070),
    new THREE.Vector2(0.123, 0.110),
    new THREE.Vector2(0.1205, 0.152)    // 윗부분은 캡 아래로 숨는다
  ];
  const bobShell = new THREE.Mesh(new THREE.LatheGeometry(bobProfile, 40, -2.26, 4.52), hairD);
  bobShell.position.set(0, 0, 0.004);
  head.add(bobShell);
  // ── 발밑 그림자 ─────────────────────────────────────
  const shadowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.72), new THREE.MeshBasicMaterial({
    map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 2;
  scene.add(shadow);

  // ── 자세 상태 ───────────────────────────────────────
  const st = {
    facing: 0, phase: 0, t: 0, gait: 0,
    hipL: 0, hipR: 0, kneeL: 0, kneeR: 0,
    armLX: 0, armRX: 0, armLZ: 0, armRZ: 0, elbL: -0.25, elbR: -0.25,
    lean: 0, headX: 0, headY: 0, bobY: 0, roll: 0
  };
  const angLerp = (cur, target, k) => {
    let d = ((target - cur + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    return cur + d * k;
  };

  let visible = true;

  /**
   * @param {number} dt
   * @param {{x:number,z:number,y:number,yaw:number,speed:number,moveYaw:number|null,
   *          pose:'walk'|'sit'|'ride', groundY:number}} s
   */
  function update(dt, s) {
    st.t += dt;
    const speed = Math.max(0, s.speed || 0);
    const gaitTo = clamp(speed / 2.6, 0, 1);
    st.gait += (gaitTo - st.gait) * Math.min(1, dt * 9);
    st.phase += speed * dt * 3.6;

    const pose = s.pose || 'walk';
    const sit = pose === 'sit' ? 1 : 0;
    const ride = pose === 'ride' ? 1 : 0;
    const k = Math.min(1, dt * 9);

    // 위치
    root.position.set(s.x, s.y || 0, s.z);
    // 방향: 걷는 중에는 나아가는 쪽, 서 있으면 보는 쪽
    let want = s.yaw;
    if (speed > 0.3 && s.moveYaw != null) want = s.moveYaw;
    st.facing = angLerp(st.facing, want, Math.min(1, dt * 8));
    root.rotation.y = st.facing;

    // ── 걷기 ──
    const swing = Math.sin(st.phase) * 0.5 * st.gait;
    const kneeBendL = -Math.max(0, -Math.sin(st.phase - 0.35)) * 0.85 * st.gait;
    const kneeBendR = -Math.max(0, Math.sin(st.phase - 0.35)) * 0.85 * st.gait;
    const breathe = Math.sin(st.t * 1.55);
    const idle = 1 - st.gait;

    // ── 자세별 목표 각도 ──
    let hipL = swing, hipR = -swing;
    let kneeL = kneeBendL - 0.03, kneeR = kneeBendR - 0.03;
    let armLX = -swing * 0.72 + Math.sin(st.t * 1.4) * 0.03 * idle;
    let armRX = swing * 0.72 + Math.sin(st.t * 1.4 + 1.2) * 0.03 * idle;
    let armLZ = -0.06, armRZ = 0.06;
    let elbL = -0.28 - st.gait * 0.12, elbR = -0.28 - st.gait * 0.12;
    let lean = st.gait * 0.06;
    let headX = -st.gait * 0.05, headY = 0;

    if (sit) {
      hipL = lerp(hipL, 1.38, 1); hipR = lerp(hipR, 1.38, 1);
      kneeL = -1.42; kneeR = -1.42;
      armLX = lerp(armLX, 0.62, 1); armRX = lerp(armRX, 0.62, 1);
      armLZ = -0.1; armRZ = 0.1;
      elbL = -0.55; elbR = -0.55;
      lean = 0.02;
      headX = 0.02;
      headY = Math.sin(st.t * 0.42) * 0.16;
    } else if (ride) {
      hipL = lerp(hipL, 1.0, 1); hipR = lerp(hipR, 1.0, 1);
      kneeL = -1.16; kneeR = -1.16;
      armLX = 0.85; armRX = 0.85;
      armLZ = -0.3; armRZ = 0.3;
      elbL = -0.45; elbR = -0.45;
      lean = 0.17;
      headX = -0.06;
      headY = Math.sin(st.t * 0.5) * 0.12;
    } else {
      // 서 있을 때: 고개를 천천히 돌리며 주변을 살핀다
      headY = (Math.sin(st.t * 0.42) * 0.3 + Math.sin(st.t * 0.17) * 0.14) * idle;
    }

    st.hipL = lerp(st.hipL, hipL, k); st.hipR = lerp(st.hipR, hipR, k);
    st.kneeL = lerp(st.kneeL, kneeL, k); st.kneeR = lerp(st.kneeR, kneeR, k);
    st.armLX = lerp(st.armLX, armLX, k); st.armRX = lerp(st.armRX, armRX, k);
    st.armLZ = lerp(st.armLZ, armLZ, k); st.armRZ = lerp(st.armRZ, armRZ, k);
    st.elbL = lerp(st.elbL, elbL, k); st.elbR = lerp(st.elbR, elbR, k);
    st.lean = lerp(st.lean, lean, k);
    st.headX = lerp(st.headX, headX, k); st.headY = angLerp(st.headY, headY, k);

    legL.hip.rotation.x = st.hipL;
    legR.hip.rotation.x = st.hipR;
    legL.hip.rotation.z = sit || ride ? -0.06 : 0;
    legR.hip.rotation.z = sit || ride ? 0.06 : 0;
    legL.knee.rotation.x = st.kneeL;
    legR.knee.rotation.x = st.kneeR;
    if (ride) {
      legL.hip.rotation.z = -0.5;
      legR.hip.rotation.z = 0.5;
      legL.hip.rotation.y = 0.12;
      legR.hip.rotation.y = -0.12;
    } else {
      legL.hip.rotation.y = 0;
      legR.hip.rotation.y = 0;
    }

    armL.shoulder.rotation.x = st.armLX;
    armR.shoulder.rotation.x = st.armRX;
    armL.shoulder.rotation.z = st.armLZ;
    armR.shoulder.rotation.z = st.armRZ;
    armL.elbow.rotation.x = st.elbL;
    armR.elbow.rotation.x = st.elbR;

    head.rotation.y = st.headY;
    head.rotation.x = st.headX;
    torso.rotation.x = st.lean;
    // 숨쉬기 + 걷기 상하 흔들림
    st.bobY = lerp(st.bobY, Math.abs(Math.sin(st.phase)) * 0.022 * st.gait + breathe * 0.004 * idle, k);
    bob.position.y = st.bobY;
    torso.scale.y = 1 + breathe * 0.012 * idle;
    torso.rotation.z = Math.sin(st.t * 1.1) * 0.012 * idle;

    // 그림자: 발밑, 날아오르면 작고 옅게
    const alt = Math.max(0, (s.y || 0));
    shadow.position.set(s.x, (s.groundY || 0) + 0.012, s.z);
    const sc = 1 + alt * 0.06;
    shadow.scale.set(sc, sc, sc);
    shadow.material.opacity = 0.5 / (1 + alt * 0.55);
  }

  function setVisible(v) {
    visible = !!v;
    root.visible = visible;
    shadow.visible = visible;
  }

  return {
    root, shadow, model: root,
    head, torso, bob,
    height: 1.12 * S,
    hipY: HIP * S,
    seatY: (seatTop) => (seatTop == null ? 0.52 : seatTop) - HIP * S,
    rideY: (mountTop) => (mountTop == null ? 0.50 : mountTop) - HIP * S,
    update, setVisible,
    get visible() { return visible; },
    get pose() { return { ...st }; }
  };
}
