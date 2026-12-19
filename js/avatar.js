// avatar.js — 은서(Candy) 3D 캐릭터
//   검정 중단발(어깨선) · 은서 웃는 얼굴 사진 텍스처 · 하늘색 단정한 원피스(흰 칼라) · 흰 양말 · 남색 단화.
//   얼굴은 img/candy_face.png (2026-12-20: 영상 attachments/2026-12-20/IMG_0041 18번째 프레임 t=0.60s 의
//   환하게 웃는 얼굴을 0.703 비율로 타원 페더링·톤보정한 텍스처, _tools/build_face.py)를 머리 앞면 곡면에 매핑한다.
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
  // 피부톤은 얼굴 사진(candy_face.png)의 살색과 이어지도록 따뜻한 살구빛으로 맞춘다 (2026-12-20 웃는 얼굴 텍스처 기준)
  const skin = std({ color: '#efc4a1', roughness: 0.62, metalness: 0.0 });
  const skinSoft = std({ color: '#dfb08d', roughness: 0.7 });
  const hair = std({ color: '#1a1412', roughness: 0.56, metalness: 0.08 });
  const hairHi = std({ color: '#2c211c', roughness: 0.52, metalness: 0.1 });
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
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.07, 12), skinSoft);
  neck.position.y = 0.345;
  torso.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.375;             // 몸통 기준 목 위
  // 얼굴 가로 비율(2026-12-20): 사진(IMG_9416) 속 은서의 갸름한 얼굴 비율에 맞춰
  //  머리 전체(두개골·얼굴 사진 패치·머리카락·귀·앞머리)의 X 폭을 18% 줄여 타원형으로 만든다.
  //  head 그룹 하나만 줄여서 머리카락·얼굴 패치·목 연결부가 어긋나 틈이 생기지 않는다.
  const HEAD_X = 0.82;
  head.scale.x = HEAD_X;
  torso.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.116, 22, 18), skin);
  skull.scale.set(1.0, 1.04, 0.96);
  skull.position.set(0, 0.1, -0.004);
  head.add(skull);
  // 귀
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), skinSoft);
    ear.scale.set(0.55, 0.95, 0.75);
    ear.position.set(s * 0.112, 0.092, -0.004);
    head.add(ear);
  }

  // ── 얼굴 사진 텍스처 ────────────────────────────────
  //  사진에서 얼굴만 타원형으로 부드럽게 페더링해 만든 img/candy_face.png 를
  //  머리 앞면 곡면(구면 패치, 캐릭터 정면은 -z)에 매핑한다. 가장자리는 알파 페더링으로
  //  아래 피부(모델 살색)와 자연스럽게 이어진다.
  const faceTex = new THREE.TextureLoader().load('img/candy_face.png');
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 4;
  const FACE_PHI = 1.52, FACE_THETA0 = 0.820, FACE_THETA = 1.938;
  const faceGeo = new THREE.SphereGeometry(0.1172, 32, 24,
    -Math.PI / 2 - FACE_PHI / 2, FACE_PHI, FACE_THETA0, FACE_THETA);
  const faceMat = std({
    map: faceTex, transparent: true, depthWrite: false, roughness: 0.62, metalness: 0.0,
    emissive: new THREE.Color('#ffffff'), emissiveMap: faceTex, emissiveIntensity: 0.22,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.scale.set(1.0, 1.04, 0.96);
  faceMesh.position.set(0, 0.1, -0.004);
  faceMesh.renderOrder = 3;
  head.add(faceMesh);

  // ── 검정 중단발(어깨선) + 시스루 앞머리 + 레이어드 끝 ──────────────────
  // 1) 윗머리·이마 덮개: 정수리에서 이마 헤어라인(y≈0.155)까지 둥글게 덮는 머리 모자
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.1268, 28, 16, 0, Math.PI * 2, 0, 1.16), hair);
  crown.scale.set(1.03, 1.05, 1.04);
  crown.position.set(0, 0.1, -0.001);
  head.add(crown);
  // 2) 뒤통수 둥근 볼륨 (뒤 반구)
  const backVol = new THREE.Mesh(new THREE.SphereGeometry(0.127, 22, 14, 0, Math.PI, 0.05, Math.PI * 0.72), hair);
  backVol.position.set(0, 0.102, 0.004);
  head.add(backVol);
  // 3) 뒤·옆·관자놀이를 감싸 어깨선까지 내려오는 중단발 커튼 (뒤 240° — 얼굴 앞면만 열어 둔다)
  const bobCurtain = new THREE.Mesh(new THREE.CylinderGeometry(0.119, 0.132, 0.214, 34, 1, true, -2.094, 4.189), hair);
  bobCurtain.position.set(0, 0.055, 0.003);
  head.add(bobCurtain);
  // 헤어라인 모서리(관자놀이)를 둥글게 잇는 머리 조각
  for (const s of [-1, 1]) {
    const temple = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), hair);
    temple.scale.set(0.56, 0.9, 0.95);
    temple.position.set(s * 0.1, 0.128, -0.012);
    head.add(temple);
  }
  // 4) 뺨 옆을 따라 어깨선까지 내려오는 단발 옆머리 (얼굴은 가리지 않게 바깥쪽에)
  for (const s of [-1, 1]) {
    const sideLock = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), hair);
    sideLock.scale.set(0.5, 1.72, 0.95);
    sideLock.position.set(s * 0.116, 0.03, -0.006);
    head.add(sideLock);
    const sideLayer = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), hairHi);
    sideLayer.scale.set(0.55, 1.6, 1.0);
    sideLayer.position.set(s * 0.117, -0.002, 0.03);
    head.add(sideLayer);
  }
  // 5) 밑단 레이어드 (어깨선을 따라 컬이 살짝 바깥으로)
  for (let k = 0; k < 9; k++) {
    const ang = -1.62 + k * (3.24 / 8);             // 뒤(+z) 기준 ±93°
    const r = 0.121 + (k % 2) * 0.008;
    const lock = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 10), k % 2 ? hair : hairHi);
    lock.scale.set(1.0, 1.75, 0.85);
    lock.position.set(Math.sin(ang) * r, -0.048 - (k % 2) * 0.006, Math.cos(ang) * r + 0.003);
    lock.rotation.y = ang;
    lock.rotation.x = 0.22;                          // 끝이 살짝 바깥으로 말림
    head.add(lock);
  }
  // 6) 시스루 앞머리 — 이마 표면을 따라 가늘고 성기게 흘러내리는 잔머리 가닥들
  const foreZ = (x, y) => -0.004 - 0.96 * Math.sqrt(Math.max(0.0001, 0.1178 * 0.1178 - x * x - ((y - 0.1) / 1.04) ** 2)) - 0.0022;
  // [꼭대기 x, 끝 x, 끝 y, 굵기]
  const bangStrands = [
    [0.006, -0.006, 0.122, 0.9], [0.004, -0.026, 0.134, 0.8], [0.010, 0.012, 0.116, 1.0],
    [0.016, 0.034, 0.128, 0.85], [0.02, 0.052, 0.137, 0.9], [0.026, 0.068, 0.122, 0.8],
    [-0.008, -0.046, 0.128, 0.85], [-0.016, -0.064, 0.138, 0.8], [0.026, 0.088, 0.140, 1.2],
    [-0.01, -0.09, 0.140, 1.2], [-0.002, -0.07, 0.116, 0.8], [0.016, 0.074, 0.114, 0.8],
    [0.008, -0.034, 0.144, 0.7], [0.014, 0.044, 0.144, 0.7], [-0.004, -0.054, 0.147, 0.7], [0.02, 0.06, 0.146, 0.7]
  ];
  bangStrands.forEach(([xt, xb, yb, thick], i) => {
    const yt = 0.153;
    const mx = (xt + xb) / 2, my = (yt + yb) / 2;
    const dx = xb - xt, dy = yb - yt;
    const L = Math.hypot(dx, dy);
    const strand = new THREE.Mesh(new THREE.CapsuleGeometry(0.0034 * thick, Math.max(0.01, L - 0.008), 3, 5), i % 3 === 0 ? hair : hairHi);
    strand.scale.set(1.35, 1, 0.5);
    strand.position.set(mx, my, foreZ(mx, my) - 0.0006);
    strand.rotation.z = Math.atan2(-dx, dy);
    strand.rotation.x = -0.18;
    head.add(strand);
  });
  // 머리 윤기
  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), std({
    color: '#8e7a6c', roughness: 0.25, metalness: 0.3, transparent: true, opacity: 0.2
  }));
  shine.scale.set(1.5, 0.42, 0.6);
  shine.position.set(-0.03, 0.194, -0.094);
  shine.rotation.x = -0.55;
  head.add(shine);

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
