"""2026-12-21 미술관 검증 — 벽면·문틀 Z-fighting 전수 수정 라이브/로컬 확인
   실행(라이브): PHASE=entrance BASE=https://cc1825.github.io/museum/index.html TAG=live python3 _tests/_verify_zfight_live.py
   실행(로컬):   PHASE=doors BASE=http://127.0.0.1:8792/index.html TAG=local python3 _tests/_verify_zfight_live.py
   각 장면은 새 페이지(새 WebGL 컨텍스트)로 띄워 SwiftShader 연속 텔레포트 시 텍스처 스래싱으로 캡처가 비는 문제를 피한다.
"""
import asyncio, os, json, re, functools, http.server, socket, threading, time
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
    "/workspace/.libs/nspr/lib",
])
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
PORT = int(os.environ.get("PORT", "8792"))
BASE = os.environ.get("BASE", "https://cc1825.github.io/museum/index.html")
TAG = os.environ.get("TAG", "live")
PHASE = os.environ.get("PHASE", "entrance")
OUTDIR = os.environ.get("OUTDIR", "/workspace/downloads/zfight_verify")
results = []


def start_server():
    if "127.0.0.1" not in BASE:
        return None
    try:
        s = socket.create_connection(("127.0.0.1", PORT), timeout=0.4); s.close(); return None
    except OSError:
        pass
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    class Quiet(http.server.ThreadingHTTPServer):
        def handle_error(self, *a): pass
        def log_message(self, *a): pass
    httpd = Quiet(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


AIM_JS = """([slotId, lx, lz, tx, tz, ty, view]) => {
  __museum.setView(view || 'first');
  __museum.teleportLocal(slotId, lx, lz, 0);
  const slot = __museum.layout.slots.find(s => s.id === slotId.replace(/-b$/, ''));
  const a = slot.angleDeg * Math.PI / 180, d = slot.distance;
  const tf = { x: Math.cos(a) * d, z: Math.sin(a) * d, rotY: Math.atan2(-Math.cos(a), -Math.sin(a)) };
  const wx = tf.x + tx * Math.cos(tf.rotY) + tz * Math.sin(tf.rotY);
  const wz = tf.z - tx * Math.sin(tf.rotY) + tz * Math.cos(tf.rotY);
  const P = __museum.player;
  P.yaw = Math.atan2(-(wx - P.pos.x), -(wz - P.pos.z));
  const dist = Math.hypot(wx - P.pos.x, wz - P.pos.z);
  P.pitch = Math.max(-1.0, Math.min(1.0, Math.atan2((ty == null ? 1.65 : ty) - P.eye, dist)));
  P.applyCamera();
}"""

# 한 페이지(=한 방·한 문) 안에서 연속으로 찍을 장면들
# kind: ('tp', slot, lx, lz, yawDeg, pitchDeg, view) | ('aim', slot, lx, lz, tx, tz, ty, view)
PAGES = {
    "entrance": [
        {"zone": "sapphire", "shots": [
            ("Z01_sapphire_entrance_IMG0319", "aim", "sapphire", 0.6, 8.6, -2.3, 11.0, 1.7, "third"),
            ("Z01b_sapphire_jamb_close", "aim", "sapphire", -0.5, 9.2, -2.29, 10.9, 2.2, "first"),
        ]},
        {"zone": "ruby", "shots": [
            ("Z02_ruby_entrance", "aim", "ruby", 0.6, 9.6, -2.3, 12.0, 1.7, "third"),
            ("Z02b_ruby_jamb_close", "aim", "ruby", -0.5, 10.2, -2.29, 11.9, 2.2, "first"),
        ]},
        {"zone": "emerald", "shots": [
            ("Z03_emerald_entrance", "aim", "emerald", 0.6, 9.6, -2.3, 12.0, 1.7, "third"),
            ("Z03b_emerald_jamb_close", "aim", "emerald", -0.5, 10.2, -2.29, 11.9, 2.2, "first"),
        ]},
        {"zone": "amethyst", "shots": [
            ("Z04_amethyst_entrance", "aim", "amethyst", 0.6, 9.6, -2.3, 12.0, 1.7, "third"),
            ("Z04b_amethyst_jamb_close", "aim", "amethyst", -0.5, 10.2, -2.29, 11.9, 2.2, "first"),
        ]},
        {"zone": "topaz", "shots": [
            ("Z05_topaz_entrance", "aim", "topaz", 0.6, 9.6, -2.3, 12.0, 1.7, "third"),
            ("Z05b_topaz_jamb_close", "aim", "topaz", -0.5, 10.2, -2.29, 12.05, 2.2, "first"),
        ]},
    ],
    "doors_a": [
        {"zone": "sapphire", "shots": [("Z06_sapphire_secretdoor", "aim", "sapphire", 6.4, 3.4, 7.0, 0.0, 1.6, "third")]},
        {"zone": "ruby", "shots": [("Z07_ruby_secretdoor", "aim", "ruby", 6.9, 3.4, 7.5, 0.0, 1.6, "third")]},
        {"zone": "emerald", "shots": [("Z08_emerald_secretdoor", "aim", "emerald", 6.9, 3.4, 7.5, 0.0, 1.6, "third")]},
        {"zone": "amethyst", "shots": [("Z09_amethyst_secretdoor", "aim", "amethyst", 6.4, 3.4, 7.0, 0.0, 1.6, "third")]},
    ],
    "doors_b": [
        {"zone": "topaz", "shots": [
            ("Z10_topaz_partition", "aim", "topaz", -0.6, 4.6, 0.0, 0.0, 2.4, "third"),
            ("Z10b_topaz_glassdoor", "aim", "topaz", 7.0, 2.8, 7.62, 0.0, 1.6, "first"),
        ]},
        {"zone": "topaz", "shots": [("Z11_topaz_roof_beams", "aim", "topaz", 0.5, 7.5, 0.5, 0.01, 9.0, "first")]},
        {"zone": "rotunda", "shots": [
            ("Z12_rotunda", "tr", "rotunda", 0.0, 2.0, 180, 4, "third"),
            ("Z13_rotunda_floor", "tr", "rotunda", 1.5, 2.5, 200, -20, "first"),
        ]},
        {"zone": "sapphire-b", "shots": [("Z14_sapphire_backview", "tp", "sapphire-b", 1.0, -8.5, 175, 2, "third")]},
    ],
    "rotunda": [
        {"zone": "rotunda", "shots": [("Z12_rotunda", "tr", "rotunda", 0.0, 2.0, 180, 4, "third")]},
        {"zone": "rotunda", "shots": [("Z13_rotunda_floor", "tr", "rotunda", 1.5, 2.5, 200, -20, "first")]},
    ],
}


async def run_page(browser, spec, idx):
    zone = spec["zone"]
    c = await browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
    pg = await c.new_page()
    pg.set_default_timeout(90000)
    errs, fails = [], []
    pg.on("console", lambda m: errs.append(f"[{m.type}] {m.text[:200]}") if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(f"[pageerror] {str(e)[:250]}"))
    pg.on("requestfailed", lambda r: fails.append(f"{r.url[:100]} {r.failure}") if r.url.startswith("http") else None)
    pg.on("response", lambda r: fails.append(f"{r.status} {r.url[:100]}") if r.status >= 400 else None)
    t0 = time.time()
    await pg.goto(BASE, wait_until="domcontentloaded")
    await pg.wait_for_function("() => document.querySelector('#loading')?.classList.contains('done')", timeout=180000)
    await pg.wait_for_timeout(1000)
    near = await pg.evaluate("() => __museum.camera.near")
    info = {"zone": zone, "near": near, "errors": [], "failed": [], "shots": []}
    for shot in spec["shots"]:
        tag, kind = shot[0], shot[1]
        if kind == "tp":
            _, _, slot, lx, lz, yaw, pitch, view = shot
            await pg.evaluate("([s,x,z,y,p,v]) => { __museum.setView(v); __museum.teleportLocal(s, x, z, y); __museum.player.pitch = p*Math.PI/180; __museum.player.applyCamera(); }", [slot, lx, lz, yaw, pitch, view])
        elif kind == "tr":
            _, _, zoneid, lx, lz, yaw, pitch, view = shot
            await pg.evaluate("([s,x,z,y,p,v]) => { __museum.setView(v); __museum.teleport(s, x, z, y); __museum.player.pitch = p*Math.PI/180; __museum.player.applyCamera(); }", [zoneid, lx, lz, yaw, pitch, view])
        else:
            _, _, slot, lx, lz, tx, tz, ty, view = shot
            await pg.evaluate(AIM_JS, [slot, lx, lz, tx, tz, ty, view])
        try:
            await pg.wait_for_function("() => { const z = __museum.zone; const st = __museum.stats().zones; return !!z && st[z] !== 'loading'; }", timeout=30000)
        except Exception:
            pass
        await pg.wait_for_timeout(2000)
        path = os.path.join(OUTDIR, f"{tag}_{TAG}.png")
        ok = False
        for _ in range(3):
            try:
                await pg.screenshot(path=path, timeout=30000)
                ok = True
                break
            except Exception:
                await pg.wait_for_timeout(1500)
        st = await pg.evaluate("() => ({ zone: __museum.zone, pos: __museum.pos, lost: (() => { const c = document.getElementById('scene'); const gl = c.getContext('webgl2') || c.getContext('webgl'); return gl ? gl.isContextLost() : null; })() })")
        info["shots"].append({"tag": tag, "path": path, "ok": ok, "zone": st["zone"], "lost": st["lost"]})
    info["errors"] = errs[:10]
    info["failed"] = fails[:10]
    info["sec"] = round(time.time() - t0, 1)
    await c.close()
    return info


async def main():
    httpd = start_server()
    os.makedirs(OUTDIR, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS, env={**os.environ, "LD_LIBRARY_PATH": LP})
        for i, spec in enumerate(PAGES[PHASE]):
            info = await run_page(b, spec, i)
            results.append(info)
            print(json.dumps(info, ensure_ascii=False), flush=True)
        await b.close()
    err_total = sum(len(r["errors"]) for r in results)
    fail_total = sum(len(r["failed"]) for r in results)
    shots = [s for r in results for s in r["shots"]]
    print(f"SUMMARY phase={PHASE} tag={TAG} pages={len(results)} shots={len(shots)} "
          f"shot_ok={sum(1 for s in shots if s['ok'])} lost={sum(1 for s in shots if s['lost'])} "
          f"console_errors={err_total} failed_requests={fail_total}", flush=True)


asyncio.run(main())
