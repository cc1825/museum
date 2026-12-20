"""2026-12-20 미술관 검증 — 은서 3D 캐릭터 순수 얼굴 타이트 크롭·정사영 역투영(알파 페더) + 단정한 중단발
   실행: BASE=http://127.0.0.1:8781/index.html python3 _tests/_verify_avatar_natural.py
        BASE=https://cc1825.github.io/museum/index.html TAG=live python3 _tests/_verify_avatar_natural.py
"""
import asyncio, os, json, sys, functools, http.server, socket, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LP = ":".join([
    "/workspace/work/_pwlibs/libs/usr/lib/x86_64-linux-gnu",
    "/workspace/work/_pwlibs/libs/lib/x86_64-linux-gnu",
    "/workspace/.libs/deps/usr/lib/x86_64-linux-gnu",
    "/workspace/.libs/deps/lib/x86_64-linux-gnu",
    "/workspace/.libs/root/usr/lib/x86_64-linux-gnu",
    "/workspace/.libs/root/lib/x86_64-linux-gnu",
    "/workspace/.cache/chromedeps/usr/lib/x86_64-linux-gnu",
    "/workspace/.cache/chromedeps/lib",
    "/workspace/.libs/nss/usr/lib/x86_64-linux-gnu",
    "/workspace/.libs/nspr/lib/x86_64-linux-gnu",
])
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
BASE = os.environ.get("BASE", "http://127.0.0.1:8781/index.html")
SHOTS = os.environ.get("SHOTS", "/workspace/downloads")
TAG = os.environ.get("TAG", "local")
results = []


def start_server():
    port = 8781
    try:
        s = socket.create_connection(("127.0.0.1", port), timeout=0.4); s.close()
        return None
    except OSError:
        pass
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)

    class Quiet(http.server.ThreadingHTTPServer):
        def handle_error(self, *a):
            pass
    httpd = Quiet(("127.0.0.1", port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f" · {detail}" if detail else ""), flush=True)


async def shot(pg, path):
    for i in range(4):
        try:
            await pg.wait_for_timeout(500)
            await pg.screenshot(path=path, timeout=60000)
            return path
        except Exception as e:
            print("  retry shot", str(e)[:60], flush=True)
            await pg.wait_for_timeout(1200)
    return None


AV_JS = """() => {
  const A = __museum.avatar;
  const items = [];
  A.head.traverse(o => { if (o.isMesh) items.push(o); });
  let skull = null, hairMeshes = [], capsuleHair = 0, transparentFace = 0;
  const hairMats = new Set();
  for (const m of items) {
    const mat = m.material || {};
    const hex = mat.color ? mat.color.getHexString() : '';
    if (mat.map && mat.map.image && mat.map.image.width) skull = m;
    if (hex === '1a1412' || hex === '2c211c') { hairMeshes.push(m); hairMats.add(mat); if (m.geometry.type === 'CapsuleGeometry') capsuleHair++; }
    if (mat.transparent && mat.map) transparentFace++;
  }
  const img = skull && skull.material.map.image;
  let samples = null;
  if (img && img.getContext) {
    const ctx = img.getContext('2d'); const W = img.width, H = img.height;
    const px = (u, v) => Array.from(ctx.getImageData(Math.round(u * W), Math.round(v * H), 1, 1).data).slice(0, 3);
    const d = (a, b) => Math.round(Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0)));
    const base = px(0.05, 0.5);
    // 2026-12-20 (6): 고화질 정면 사진 IMG_0295 순수 얼굴 전체 크롭(1024×1253, 원본 716×876)을
    //   정사영 역투영(FACE_HALF_X 0.720·FACE_YTOP 0.470·FACE_SPAN 1.360, 알파 페더)으로 정면 반구에 구움.
    //   사진 좌표(회전본 px): s=(x-310)/716 → X=(0.5-s)·2·0.720, t=(y-520)/876 → Y=0.470-t·1.360 →
    //   lon=-asin(X/cos(lat)), lat=asin(Y), u=0.75+lon/360°, v=0.5-lat/180°.
    //   → 앞머리 밴드 밑(Y≈0.307, v≈0.40)~턱(Y≈-0.85, v≈0.81) 개구부를 얼굴 사진이 크게 채우고,
    //     사진 바깥·턱 아래·볼 옆·정수리·뒤통수는 전부 피부 바탕 #f7c6b4 (검은 턱 테두리·옆머리 띠 없음).
    const HALF_X = 0.72, YTOP = 0.47, SPAN = 1.36;
    const uvXY = (X, Y) => { const lat = Math.asin(Y); const lon = -Math.asin(X / Math.cos(lat)); return [0.75 + lon / (2 * Math.PI), 0.5 - lat / Math.PI]; };
    const pXY = (X, Y) => { const uv = uvXY(X, Y); return px(uv[0], uv[1]); };
    const pAt = (fx, fy) => { const s = (fx - 310) / 716, t = (fy - 520) / 876; return pXY((0.5 - s) * 2 * HALF_X, YTOP - t * SPAN); };
    let dark = 0, tot = 0, photo = 0;
    for (let u = 0.62; u <= 0.88; u += 0.005) for (let v = 0.40; v <= 0.86; v += 0.005) {
      const c = px(u, v); const lum = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; tot++;
      if (lum < 90) dark++;
      if (d(c, base) > 8) photo++;
    }
    const P = { eyeL: pAt(497, 841), eyeR: pAt(833, 843), mouth: pAt(670, 1205),
                cheekL: pAt(480, 965), cheekR: pAt(860, 980), chin: pAt(650, 1350),
                belowChin: pXY(0, -0.90), edgeL: pXY(0.78, -0.10), edgeR: pXY(-0.78, -0.10),
                top: pXY(0, 0.56), neckLow: pXY(0, -0.95), back: px(0.45, 0.5) };
    const dev = (c) => d(c, base);
    samples = { base, darkFrac: +(dark / tot).toFixed(4), photoFrac: +(photo / tot).toFixed(4),
                eyeMinDev: Math.min(dev(P.eyeL), dev(P.eyeR)), mouthDev: dev(P.mouth),
                cheekMaxCh: Math.max(...[P.cheekL, P.cheekR].flatMap(c => c.map((x, i) => Math.abs(x - base[i])))),
                chinDev: dev(P.chin), belowChinDev: dev(P.belowChin),
                edgeMaxDev: Math.max(dev(P.edgeL), dev(P.edgeR)), topDev: dev(P.top),
                neckLowDev: dev(P.neckLow), backDev: dev(P.back), P };
  }
  let skinBody = 0, skinSoftN = 0;
  A.root.traverse(o => { if (o.isMesh && o.material && o.material.color) { const h = o.material.color.getHexString(); if (h === 'f7c6b4') skinBody++; if (h === 'eeb7a3') skinSoftN++; } });
  return {
    headScaleX: +A.head.scale.x.toFixed(2), headMeshes: items.length,
    skullFound: !!skull, texW: img ? img.width : 0, texH: img ? img.height : 0, canvasTex: !!(img && img.getContext),
    skinBody, skinSoftN,
    hairCount: hairMeshes.length, hairMatCount: hairMats.size, capsuleHair, transparentFace,
    hairTypes: hairMeshes.map(m => m.geometry.type),
    samples,
  };
}"""


async def main():
    httpd = start_server() if BASE.startswith("http://127.0.0.1") else None
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS, env={**os.environ, "LD_LIBRARY_PATH": LP})
        ctx = await b.new_context(viewport={"width": 900, "height": 900}, device_scale_factor=1)
        pg = await ctx.new_page()
        errs = []
        pg.on("console", lambda m: errs.append(f"[{m.type}] {m.text[:200]}") if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append(f"[pageerror] {str(e)[:240]}"))
        await pg.goto(BASE, wait_until="domcontentloaded")
        await pg.wait_for_function("() => document.querySelector('#loading')?.classList.contains('done')", timeout=150000)
        await pg.wait_for_timeout(1800)

        av = await pg.evaluate(AV_JS)
        check("은서 머리 전체 캔버스 텍스처(2048×1024) — 얼굴 전체 사진 정사영 역투영, 별도 반투명 가면 패치 없음",
              av["skullFound"] and av["canvasTex"] and av["texW"] == 2048 and av["texH"] == 1024
              and av["transparentFace"] == 0,
              json.dumps({k: av[k] for k in ("skullFound", "texW", "texH", "canvasTex", "transparentFace")}))
        sm = av["samples"] or {}
        check("얼굴 사진(IMG_0295 고화질)이 머리 앞면 개구부(앞머리 밴드 밑~턱)를 크게 채움 — 눈 편차 ≥ 40 · 입 편차 ≥ 20 · 턱 편차 ≥ 8 · 얼굴 사진 콘텐츠(편차>8) ≥ 30%",
              bool(sm) and sm["eyeMinDev"] >= 40 and sm["mouthDev"] >= 20 and sm["chinDev"] >= 8 and sm["photoFrac"] >= 0.30,
              json.dumps({k: sm.get(k) for k in ("eyeMinDev", "mouthDev", "chinDev", "photoFrac")}))
        check("검은 턱 테두리·옆머리 띠 없음 — 개구부 창(±47°·v 0.40~0.86) 어두운 픽셀(luma<90) ≤ 5%, 턱 아래·볼 옆·정수리·목 아래·뒤통수는 피부 바탕 #f7c6b4(편차 0)",
              bool(sm) and sm["darkFrac"] <= 0.05 and sm["belowChinDev"] == 0 and sm["edgeMaxDev"] == 0
              and sm["topDev"] == 0 and sm["neckLowDev"] == 0 and sm["backDev"] == 0,
              json.dumps({k: sm.get(k) for k in ("darkFrac", "belowChinDev", "edgeMaxDev", "topDev", "neckLowDev", "backDev")}))
        check("얼굴 양 볼은 #f7c6b4 계열(채널차 ≤ 45)",
              bool(sm) and sm["cheekMaxCh"] <= 45,
              json.dumps({k: sm.get(k) for k in ("cheekMaxCh",)}))
        check("피부·머리 메시 정리 — 머리 메시 6개(피부 3 + 윗머리 캡·앞머리 밴드·단발 셸 3)·머리카락 3덩어리 한 재질·가닥 캡슐 0개",
              av["headMeshes"] == 6 and av["hairCount"] == 3 and av["hairMatCount"] == 1 and av["capsuleHair"] == 0
              and av["hairTypes"].count("LatheGeometry") == 1,
              json.dumps({k: av[k] for k in ("headMeshes", "hairCount", "hairMatCount", "capsuleHair", "hairTypes")}))
        check("몸 피부색 = 얼굴 바탕 피부색(#f7c6b4) · 머리 가로 비율 0.82 유지",
              sm.get("base") == [247, 198, 180] and av["skinBody"] > 0 and av["skinSoftN"] > 0 and av["headScaleX"] == 0.82,
              f"base={sm.get('base')} skinMeshes={av['skinBody']} soft={av['skinSoftN']} sx={av['headScaleX']}")

        # ── 클로즈업 촬영 (SwiftShader 컨텍스트 끊김을 피해 전신용·확대용을 짧은 새 페이지로 나눈다) ──
        await pg.evaluate("""() => {
          __museum.friend.setEnabled(false);
          for (const id of ['hud-top', 'minimap-wrap', 'hud-bottom', 'friend-bubble', 'crosshair']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; }
          __museum.setView('first');
          __museum.player.yaw = 0; __museum.player.pitch = -0.47; __museum.player.applyCamera();
          __museum.zoom(44);
          const A = __museum.avatar, P = __museum.player;
          A.__origUpdate = A.update.bind(A); const orig = A.__origUpdate;
          window.__pose = (yawOff, dist) => {
            const d = dist || 1.95;
            A.update = (dt, s) => { const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
              orig(dt, { ...s, x: P.pos.x + fx * d, z: P.pos.z + fz * d, y: 0, speed: 0, moveYaw: null, pose: 'walk', yaw: P.yaw + yawOff }); A.setVisible(true); };
          };
        }""")
        await pg.wait_for_timeout(1000)
        for label, off in [("front", 3.14159265), ("34", 2.35), ("side", 1.5707963), ("back", 0.0)]:
            await pg.evaluate("(o) => window.__pose(o)", off)
            await pg.wait_for_timeout(2600)
            await shot(pg, f"{SHOTS}/museum_{TAG}_avatar_natural_{label}.png")
        await b.close()

        # 확대 컷 — 새 브라우저 페이지에서 바로 촬영(앞선 페이지의 WebGL 컨텍스트 소실 방지)
        b2 = await p.chromium.launch(args=ARGS, env={**os.environ, "LD_LIBRARY_PATH": LP})
        ctx2 = await b2.new_context(viewport={"width": 900, "height": 900}, device_scale_factor=1)
        pg2 = await ctx2.new_page()
        pg2.on("console", lambda m: errs.append(f"[{m.type}] {m.text[:200]}") if m.type == "error" else None)
        pg2.on("pageerror", lambda e: errs.append(f"[pageerror] {str(e)[:240]}"))
        await pg2.goto(BASE, wait_until="domcontentloaded")
        await pg2.wait_for_function("() => document.querySelector('#loading')?.classList.contains('done')", timeout=150000)
        await pg2.wait_for_timeout(1500)
        await pg2.evaluate("""() => {
          __museum.friend.setEnabled(false);
          for (const id of ['hud-top', 'minimap-wrap', 'hud-bottom', 'friend-bubble', 'crosshair']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; }
          __museum.setView('first');
          __museum.player.yaw = 0; __museum.player.pitch = -0.40; __museum.player.applyCamera();
          __museum.zoom(22);
          const A = __museum.avatar, P = __museum.player;
          const orig = A.update.bind(A);
          window.__pose = (yawOff, dist, pitch) => {
            P.pitch = pitch; P.applyCamera();
            A.update = (dt, s) => { const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
              orig(dt, { ...s, x: P.pos.x + fx * dist, z: P.pos.z + fz * dist, y: 0, speed: 0, moveYaw: null, pose: 'walk', yaw: P.yaw + yawOff }); A.setVisible(true); };
          };
        }""")
        await pg2.wait_for_timeout(600)
        try:
            await pg2.wait_for_function("() => Math.abs(__museum.fov - 32) < 1.0", timeout=40000)
        except Exception as e:
            print("  zoom settle:", str(e)[:80], flush=True)
        await pg2.evaluate("() => window.__pose(3.14159265, 1.45, -0.37)")
        for _ in range(40):
            await pg2.wait_for_timeout(300)
            try:
                if await pg2.evaluate("(t) => { const r = __museum.avatar.root.rotation.y; return Math.abs(Math.atan2(Math.sin(r - t), Math.cos(r - t))) < 0.02; }", 3.14159265):
                    break
            except Exception:
                pass
        await pg2.wait_for_timeout(900)
        await shot(pg2, f"{SHOTS}/museum_{TAG}_avatar_natural_face_closeup.png")
        await pg2.evaluate("() => window.__pose(2.35, 1.5, -0.40)")
        for _ in range(40):
            await pg2.wait_for_timeout(300)
            try:
                if await pg2.evaluate("(t) => { const r = __museum.avatar.root.rotation.y; return Math.abs(Math.atan2(Math.sin(r - t), Math.cos(r - t))) < 0.02; }", 2.35):
                    break
            except Exception:
                pass
        await pg2.wait_for_timeout(900)
        await shot(pg2, f"{SHOTS}/museum_{TAG}_avatar_natural_34_closeup.png")
        await b2.close()

        check("콘솔 에러 0", len(errs) == 0, str(errs[:3]))
        await b.close()
    if httpd:
        httpd.shutdown()
    ok = sum(1 for r in results if r[1]); tot = len(results)
    print(f"\nSUMMARY: {ok}/{tot}", flush=True)
    for n, o, d in results:
        if not o:
            print("  FAILED:", n, d, flush=True)
    sys.exit(0 if ok == tot else 1)

asyncio.run(main())
