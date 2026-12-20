"""2026-12-20 미술관 검증 — 은서 3D 캐릭터 얼굴 전체 사진 정사영 역투영 + 단정한 중단발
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
    // 얼굴 전체 사진(img/candy_face.png)은 정면 반구(u 0.5~1.0)에 정사영 역투영돼 있다:
    //   lon=(u-0.75)·360°, lat=(0.5-v)·180°, Y=sin(lat), 사진 세로 t=(0.841-Y)/1.943
    //   → 이마·앞머리(위 27°~)부터 양 볼·턱·목(아래 54°)까지, 좌우 ±43°(u 0.63~0.87) 창 안이 사진으로 꽉 찬다.
    let hole = 0, tot = 0;
    for (let u = 0.63; u <= 0.87; u += 0.005) for (let v = 0.35; v <= 0.80; v += 0.005) {
      tot++; if (d(px(u, v), base) < 6) hole++;
    }
    const P = { mouth: px(0.75, 0.65), cheekL: px(0.705, 0.61), cheekR: px(0.795, 0.61), chin: px(0.75, 0.80),
                hairL: px(0.60, 0.55), hairR: px(0.90, 0.55), back: px(0.45, 0.5), top: px(0.75, 0.15) };
    samples = { base, holeFrac: +(hole / tot).toFixed(4), mouthDev: d(P.mouth, base),
                cheekMaxCh: Math.max(...[P.cheekL, P.cheekR].flatMap(c => c.map((x, i) => Math.abs(x - base[i])))),
                chinDiff: Math.max(...P.chin.map((x, i) => Math.abs(x - base[i]))),
                hairLum: Math.max(...P.hairL), hairRLum: Math.max(...P.hairR), hairDev: Math.min(d(P.hairL, base), d(P.hairR, base)),
                backDev: d(P.back, base), topDev: d(P.top, base), P };
  }
  let skinBody = 0, skinSoftN = 0;
  A.root.traverse(o => { if (o.isMesh && o.material && o.material.color) { const h = o.material.color.getHexString(); if (h === 'd7aa93') skinBody++; if (h === 'c99c86') skinSoftN++; } });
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
        check("얼굴 앞면 전체(±43°·위 27°~아래 54°)가 사진으로 덮임 — 피부 바탕 단일색 구멍 ≤ 2%, 입·이목구비 편차 ≥ 20",
              bool(sm) and sm["holeFrac"] <= 0.02 and sm["mouthDev"] >= 20,
              json.dumps({k: sm.get(k) for k in ("holeFrac", "mouthDev")}))
        check("얼굴 전체 사진 그대로 — 양 볼·턱은 #d7aa93 계열(best 채널차 ≤ 45)·정면 양옆 머리 윤곽은 어두운 머리카락, 뒤통수·정수리는 피부 바탕",
              bool(sm) and sm["cheekMaxCh"] <= 45 and sm["chinDiff"] <= 45 and sm["hairLum"] <= 130 and sm["hairRLum"] <= 130
              and sm["hairDev"] >= 60 and sm["backDev"] == 0 and sm["topDev"] == 0,
              json.dumps({k: sm.get(k) for k in ("cheekMaxCh", "chinDiff", "hairLum", "hairRLum", "hairDev", "backDev", "topDev")}))
        check("피부·머리 메시 정리 — 머리 메시 6개(피부 3 + 윗머리 캡·앞머리 밴드·단발 셸 3)·머리카락 3덩어리 한 재질·가닥 캡슐 0개",
              av["headMeshes"] == 6 and av["hairCount"] == 3 and av["hairMatCount"] == 1 and av["capsuleHair"] == 0
              and av["hairTypes"].count("LatheGeometry") == 1,
              json.dumps({k: av[k] for k in ("headMeshes", "hairCount", "hairMatCount", "capsuleHair", "hairTypes")}))
        check("몸 피부색 = 얼굴 바탕 피부색(#d7aa93) · 머리 가로 비율 0.82 유지",
              sm.get("base") == [215, 170, 147] and av["skinBody"] > 0 and av["skinSoftN"] > 0 and av["headScaleX"] == 0.82,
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
        await pg2.evaluate("() => window.__pose(3.14159265, 1.45, -0.37)")
        await pg2.wait_for_timeout(2400)
        await shot(pg2, f"{SHOTS}/museum_{TAG}_avatar_natural_face_closeup.png")
        await pg2.evaluate("() => window.__pose(2.35, 1.5, -0.40)")
        await pg2.wait_for_timeout(2000)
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
