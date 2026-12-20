"""2026-12-20 미술관 검증 — 은서 3D 캐릭터 얼굴 자연 합성 + 단정한 중단발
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
    // 얼굴 사진은 u 0.629~0.871, v(위=theta/π) 0.261~0.878 에 합성돼 있다
    const fx0 = 0.75 - (1.52 / (2 * Math.PI)), fx1 = 0.75 + (1.52 / (2 * Math.PI));
    const fy0 = 0.820 / Math.PI, fy1 = (0.820 + 1.938) / Math.PI;
    const near = 0.012;
    const corners = [px(fx0 + near, fy0 + near), px(fx1 - near, fy0 + near), px(fx0 + near, fy1 - near), px(fx1 - near, fy1 - near)];
    const centers = [px(0.75, (fy0 + fy1) / 2), px(0.75, fy0 + (fy1 - fy0) * 0.42), px(0.75, fy0 + (fy1 - fy0) * 0.68)];
    samples = { base, cornerDev: corners.map(c => d(c, base)), centerDev: centers.map(c => d(c, base)), centerPx: centers };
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
        check("은서 머리 전체 캔버스 텍스처(2048×1024) — 얼굴 사진 합성, 별도 반투명 가면 패치 없음",
              av["skullFound"] and av["canvasTex"] and av["texW"] == 2048 and av["texH"] == 1024
              and av["transparentFace"] == 0,
              json.dumps({k: av[k] for k in ("skullFound", "texW", "texH", "canvasTex", "transparentFace")}))
        sm = av["samples"] or {}
        check("얼굴 가장자리는 피부 바탕색에 자연스럽게 페더링(모서리 편차 ≤ 12) · 얼굴 중앙은 이목구비로 구분(편차 ≥ 20)",
              bool(sm) and max(sm["cornerDev"]) <= 12 and max(sm["centerDev"]) >= 20,
              json.dumps({k: sm.get(k) for k in ("base", "cornerDev", "centerDev")}))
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
