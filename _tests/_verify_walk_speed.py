"""2026-12-21 미술관 검증 — 지상 보행 속도(은서 개인전 2.4 m/s) · 별빛 비행 속도(5.4 / 7.4 m/s) 분리
   실행: BASE=http://127.0.0.1:8792/index.html python3 _tests/_verify_walk_speed.py
        BASE=https://cc1825.github.io/museum/index.html TAG=live python3 _tests/_verify_walk_speed.py
   기준: 은서 개인전(La Galerie de Candy) 조이스틱 보행 `var sp=2.4*dt` → 최고 2.4 unit/s, 미는 만큼 비례.
         이야기 미술관 지상 보행(조이스틱·WASD) = 2.4 m/s (달리기 없음), 별빛 비행 = 기존 5.4 m/s(가속 7.4 m/s).
"""
import asyncio, os, json, sys, re, functools, http.server, socket, threading, urllib.request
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
BASE = os.environ.get("BASE", "http://127.0.0.1:8792/index.html")
TAG = os.environ.get("TAG", "local")
GALLERY = "https://kaylakang2323.github.io/La-Galerie-de-Candy/"
GALLERY_SPEED = 2.4
WALK = 2.4
FLY = 5.4
FLY_RUN = 7.4
results = []


def start_server():
    port = 8792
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


def near(v, target, tol=0.06):
    return abs(v - target) <= tol


TRACKER_JS = """() => {
  if (window.__speedTracker) return true;
  const T = {
    start() {
      const L = { t: 0, frames: 0, on: true, x0: __museum.pos.x, z0: __museum.pos.z, wall0: performance.now() };
      let last = performance.now();
      const step = (now) => {
        if (!L.on) return;
        L.t += Math.min(0.05, (now - last) / 1000); last = now; L.frames++;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      this.L = L;
    },
    stop() {
      const L = this.L; L.on = false;
      const x1 = __museum.pos.x, z1 = __museum.pos.z;
      const dx = x1 - L.x0, dz = z1 - L.z0, dist = Math.hypot(dx, dz);
      return {
        simT: +L.t.toFixed(3), wallT: +((performance.now() - L.wall0) / 1000).toFixed(3), frames: L.frames,
        dist: +dist.toFixed(3), speed: +(dist / Math.max(L.t, 1e-6)).toFixed(3),
        dx: +dx.toFixed(3), dz: +dz.toFixed(3), from: { x: +L.x0.toFixed(3), z: +L.z0.toFixed(3) },
        to: { x: +x1.toFixed(3), z: +z1.toFixed(3) }
      };
    }
  };
  window.__speedTracker = T;
  return true;
}"""

STATE_JS = """() => {
  const P = __museum.player, F = __museum.flight;
  return {
    pos: { x: +P.pos.x.toFixed(3), z: +P.pos.z.toFixed(3) },
    vel: +Math.hypot(P.vel.x, P.vel.z).toFixed(3),
    velX: +P.vel.x.toFixed(3), velZ: +P.vel.z.toFixed(3),
    mode: P.mode, zone: __museum.zone,
    flightMode: F ? F.state.mode : 'off',
    flightVel: F ? +Math.hypot(F.state.vx, F.state.vz).toFixed(3) : 0,
    alt: +(__museum.alt || 0).toFixed(2),
    stick: (() => { const s = __museum.controls._debug().stick; return { active: s.active, x: +s.x.toFixed(3), y: +s.y.toFixed(3) }; })()
  };
}"""


async def wait_until(fn, pg, timeout_s=25, step=200):
    for _ in range(int(timeout_s * 1000 / step)):
        if await pg.evaluate(fn):
            return True
        await pg.wait_for_timeout(step)
    return False


async def open_page(p, w, h, touch=False):
    b = await p.chromium.launch(args=ARGS, env={**os.environ, "LD_LIBRARY_PATH": LP})
    c = await b.new_context(viewport={"width": w, "height": h}, is_mobile=touch, has_touch=touch,
                            device_scale_factor=2 if touch else 1)
    pg = await c.new_page()

    async def _mock_apps_script(route):
        await route.fulfill(status=200, content_type="application/json", body='{"ok":true}')
    await pg.route("**script.google.com/**", _mock_apps_script)
    await pg.route("**script.googleusercontent.com/**", _mock_apps_script)
    errs = []
    pg.on("console", lambda m: errs.append(f"[{m.type}] {m.text[:200]}") if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(f"[pageerror] {str(e)[:240]}"))
    await pg.goto(BASE, wait_until="domcontentloaded")
    await pg.wait_for_function("() => document.querySelector('#loading')?.classList.contains('done')", timeout=150000)
    await pg.wait_for_timeout(1200)
    await pg.evaluate("() => { if (__museum.friend) __museum.friend.setEnabled(false); }")
    await pg.evaluate(TRACKER_JS)
    await pg.wait_for_timeout(200)
    return b, c, pg, errs


async def measure(pg, min_sim=0.5, max_wait_ms=15000):
    """입력이 이미 눌린(속도가 안정된) 상태에서 위치 이동량 / 시뮬레이션 시간을 잰다.
       SwiftShader 는 프레임이 매우 느려(hud dt 0.05 상한) 시뮬레이션 시간이 0.5s 이상 쌓일 때까지 기다린다."""
    await pg.evaluate("() => window.__speedTracker.start()")
    waited = 0
    while waited < max_wait_ms:
        await pg.wait_for_timeout(300); waited += 300
        t = await pg.evaluate("() => window.__speedTracker.L.t")
        if t >= min_sim:
            break
    res = await pg.evaluate("() => window.__speedTracker.stop()")
    st = await pg.evaluate(STATE_JS)
    return res, st


async def reset_garden(pg, lx=0, lz=12, yaw=0):
    await pg.evaluate("([x, z, y]) => { if (__museum.flight && __museum.flight.on) __museum.flight.reset(true); __museum.teleportLocal('garden', x, z, y); }", [lx, lz, yaw])
    await pg.wait_for_timeout(400)


async def part_desktop(p):
    b, ctx, pg, errs = await open_page(p, 1280, 800, False)

    # ── 0) 안내 문구에 지상 달리기 제거 · 비행 가속만 표시 ───────────
    hints = await pg.evaluate("() => ({ desk: document.querySelector('#hint')?.textContent || '', touch: document.querySelector('#hint-touch')?.textContent || '' })")
    check("desktop: 하단 안내 — 지상 'Shift 달리기' 제거, 별빛 비행 중 Shift 가속으로 정정",
          "Shift 달리기" not in hints["desk"] and "별빛 비행 중 Shift 가속" in hints["desk"]
          and "밀면 달리기" not in hints["touch"] and "비행 중 끝까지 밀면 가속" in hints["touch"],
          hints["desk"][:110])
    await pg.evaluate("() => __museum.ui.showHelp()")
    await pg.wait_for_timeout(300)
    help_txt = await pg.evaluate("() => document.querySelector('.modal-body')?.textContent || ''")
    check("desktop: 이용 안내 — WASD 걷기 유지, Shift 는 별빛 비행 가속으로 설명",
          "W A S D 로 걷기" in help_txt and "별빛 타고 날 때는 Shift" in help_txt and "Shift 로 빨리 걷기" not in help_txt,
          help_txt[:150].replace("\n", " "))
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(250)

    # ── 1) 지상 보행: 키보드 W (걷기) ───────────────────────────────
    await reset_garden(pg, 0, 12, 0)
    await pg.keyboard.down("KeyW")
    await wait_until("() => Math.hypot(__museum.player.vel.x, __museum.player.vel.z) >= 2.38", pg, 20)
    w_res, w_st = await measure(pg)
    await pg.keyboard.up("KeyW")
    await pg.wait_for_timeout(500)
    check("desktop: 지상 WASD 걷기 속도 = 개인전 2.4 m/s", near(w_st["vel"], WALK, 0.05),
          f"vel={w_st['vel']} m/s")
    check("desktop: 지상 WASD 좌표 이동량/시간 = 2.4 m/s", near(w_res["speed"], WALK, 0.12) and w_res["dist"] > 0.3,
          f"dist={w_res['dist']}m / simT={w_res['simT']}s = {w_res['speed']} m/s (dz={w_res['dz']})")

    # ── 2) 지상 보행: Shift+W 를 눌러도 달리지 않는다 ────────────────
    await reset_garden(pg, 0, 12, 0)
    await pg.keyboard.down("ShiftLeft")
    await pg.keyboard.down("KeyW")
    await wait_until("() => Math.hypot(__museum.player.vel.x, __museum.player.vel.z) >= 2.38", pg, 20)
    s_res, s_st = await measure(pg)
    await pg.keyboard.up("KeyW")
    await pg.keyboard.up("ShiftLeft")
    await pg.wait_for_timeout(500)
    check("desktop: 지상에서 Shift+W 를 눌러도 개인전 속도(2.4 m/s) 그대로 — 지상 달리기 없음",
          near(s_st["vel"], WALK, 0.05) and near(s_res["speed"], WALK, 0.12),
          f"vel={s_st['vel']} m/s · 이동 {s_res['dist']}m/{s_res['simT']}s={s_res['speed']} m/s")

    # ── 3) 별빛 친구 탑승 비행: 현재 속도 5.4 m/s 유지 ───────────────
    await reset_garden(pg, 0, 12, 0)
    await pg.evaluate("() => __museum.fly()")
    ok_fly = await wait_until("() => __museum.flight.state.mode === 'fly'", pg, 30)
    check("desktop: 별빛 타기 탑승 → 공중 비행 모드 진입", ok_fly, (await pg.evaluate(STATE_JS))["flightMode"])
    await pg.keyboard.down("KeyW")
    await wait_until("() => Math.abs(Math.hypot(__museum.flight.state.vx, __museum.flight.state.vz) - 5.4) < 0.04", pg, 45)
    f_res, f_st = await measure(pg)
    await pg.keyboard.up("KeyW")
    await pg.wait_for_timeout(300)
    check("desktop: 별빛 비행 속도 = 기존 5.4 m/s 유지", near(f_st["flightVel"], FLY, 0.06),
          f"flightVel={f_st['flightVel']} m/s · alt={f_st['alt']}m")
    check("desktop: 별빛 비행 좌표 이동량/시간 = 5.4 m/s (지상의 약 2.25배)",
          near(f_res["speed"], FLY, 0.2) and f_res["speed"] / max(w_res["speed"], 1e-6) > 1.9,
          f"dist={f_res['dist']}m / simT={f_res['simT']}s = {f_res['speed']} m/s · 비행/보행={f_res['speed'] / max(w_res['speed'], 1e-6):.2f}x")

    # ── 4) 별빛 비행 중 Shift 가속: 기존 7.4 m/s 유지 ────────────────
    await pg.evaluate("() => __museum.land()")
    await wait_until("() => __museum.flight.state.mode === 'off'", pg, 20)
    await reset_garden(pg, 0, 12, 0)
    await pg.evaluate("() => __museum.fly()")
    await wait_until("() => __museum.flight.state.mode === 'fly'", pg, 30)
    await pg.keyboard.down("ShiftLeft")
    await pg.keyboard.down("KeyW")
    await wait_until("() => Math.abs(Math.hypot(__museum.flight.state.vx, __museum.flight.state.vz) - 7.4) < 0.04", pg, 45)
    r_res, r_st = await measure(pg)
    await pg.keyboard.up("KeyW")
    await pg.keyboard.up("ShiftLeft")
    await pg.wait_for_timeout(300)
    check("desktop: 별빛 비행 가속(Shift) = 기존 7.4 m/s 유지", near(r_st["flightVel"], FLY_RUN, 0.08),
          f"flightVel={r_st['flightVel']} m/s · 이동 {r_res['dist']}m/{r_res['simT']}s={r_res['speed']} m/s")
    await pg.evaluate("() => __museum.land()")
    await wait_until("() => __museum.flight.state.mode === 'off'", pg, 20)

    # ── 5) 기존 조작 유지: 방향키 시점 회전, WASD 이동 ───────────────
    await reset_garden(pg, 0, 12, 0)
    y0 = await pg.evaluate("() => __museum.player.yaw")
    await pg.keyboard.down("ArrowLeft"); await pg.wait_for_timeout(900); await pg.keyboard.up("ArrowLeft")
    await pg.wait_for_timeout(400)
    y1 = await pg.evaluate("() => __museum.player.yaw")
    check("desktop: 방향키 시점 회전 유지", y1 - y0 > 0.1, f"dyaw={y1 - y0:.3f}")

    check("desktop: 콘솔 에러 0", len(errs) == 0, str(errs[:3]))
    await b.close()


JOY_EVENT_JS = """([type, fx, fy]) => {
  const j = document.getElementById('joystick');
  const r = j.getBoundingClientRect();
  const max = r.width / 2 - 12;
  const e = new PointerEvent(type, {
    pointerId: 77, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true,
    clientX: r.left + r.width / 2 + fx * max, clientY: r.top + r.height / 2 + fy * max,
    buttons: type === 'pointerup' ? 0 : 1
  });
  j.dispatchEvent(e);
  return { w: r.width, h: r.height, x: r.left, y: r.top };
}"""


async def part_mobile(p):
    b, ctx, pg, errs = await open_page(p, 390, 844, True)
    is_touch = await pg.evaluate("() => document.body.classList.contains('touch')")
    jb = await pg.evaluate("() => { const r = document.getElementById('joystick').getBoundingClientRect(); return { w: r.width, h: r.height, x: Math.round(r.x), y: Math.round(r.y) }; }")
    check("mobile: 터치 모드 · 좌하단 조이스틱 표시", is_touch and jb["w"] > 0 and jb["h"] > 0, json.dumps(jb))

    # ── 1) 조이스틱 끝까지 위로(전진): 지상 2.4 m/s ──────────────────
    await reset_garden(pg, 0, 12, 0)
    await pg.evaluate(JOY_EVENT_JS, ["pointerdown", 0, -1.0])
    await pg.wait_for_timeout(200)
    st0 = await pg.evaluate(STATE_JS)
    await wait_until("() => Math.hypot(__museum.player.vel.x, __museum.player.vel.z) >= 2.38", pg, 20)
    j_res, j_st = await measure(pg)
    check("mobile: 조이스틱 끝까지 밀기(전진) stick.y≈-1", st0["stick"]["active"] and st0["stick"]["y"] <= -0.95, json.dumps(st0["stick"]))
    check("mobile: 지상 조이스틱 최고 속도 = 개인전 2.4 m/s", near(j_st["vel"], WALK, 0.05),
          f"vel={j_st['vel']} m/s")
    check("mobile: 지상 조이스틱 좌표 이동량/시간 = 2.4 m/s", near(j_res["speed"], WALK, 0.12),
          f"dist={j_res['dist']}m / simT={j_res['simT']}s = {j_res['speed']} m/s (dz={j_res['dz']})")

    # ── 2) 조이스틱 반만 밀기: 개인전처럼 미는 만큼 비례(1.2 m/s) ─────
    await pg.evaluate(JOY_EVENT_JS, ["pointermove", 0, -0.5])
    await wait_until("() => Math.abs(Math.hypot(__museum.player.vel.x, __museum.player.vel.z) - 1.2) < 0.03", pg, 20)
    p_res, p_st = await measure(pg)
    check("mobile: 조이스틱 반만 밀기 → 절반 속도 ≈ 1.2 m/s (개인전 조이스틱 비례 방식)",
          near(p_st["vel"], 1.2, 0.08) and near(p_res["speed"], 1.2, 0.12),
          f"stick.y={p_st['stick']['y']} · vel={p_st['vel']} m/s · 이동 {p_res['dist']}m/{p_res['simT']}s={p_res['speed']} m/s")

    # ── 3) 조이스틱 놓기: 정지 ─────────────────────────────────────
    await pg.evaluate(JOY_EVENT_JS, ["pointerup", 0, 0])
    stopped = await wait_until("() => Math.hypot(__museum.player.vel.x, __museum.player.vel.z) < 0.1", pg, 15)
    r_st = await pg.evaluate(STATE_JS)
    check("mobile: 조이스틱 놓으면 정지", (not r_st["stick"]["active"]) and stopped and r_st["vel"] < 0.1,
          f"stick={r_st['stick']} vel={r_st['vel']}")

    # ── 4) 비행 중 조이스틱: 기존 속도 유지(끝까지 7.4 / 부분 5.4) ──
    await reset_garden(pg, 0, 12, 0)
    await pg.evaluate("() => __museum.fly()")
    ok_fly = await wait_until("() => __museum.flight.state.mode === 'fly'", pg, 30)
    check("mobile: 별빛 타기 탑승 → 비행 모드 진입", ok_fly, (await pg.evaluate(STATE_JS))["flightMode"])
    await pg.evaluate(JOY_EVENT_JS, ["pointerdown", 0, -1.0])
    await wait_until("() => Math.abs(Math.hypot(__museum.flight.state.vx, __museum.flight.state.vz) - 7.4) < 0.04", pg, 45)
    mf_res, mf_st = await measure(pg)
    check("mobile: 비행 중 조이스틱 끝까지 밀기 = 기존 가속 7.4 m/s 유지", near(mf_st["flightVel"], FLY_RUN, 0.08),
          f"flightVel={mf_st['flightVel']} m/s · 이동 {mf_res['dist']}m/{mf_res['simT']}s={mf_res['speed']} m/s")
    await pg.evaluate(JOY_EVENT_JS, ["pointerup", 0, 0])
    await pg.wait_for_timeout(700)
    # 다시 비행 위치를 되돌린 뒤 부분 밀기 5.4 확인
    await pg.evaluate("() => __museum.land()")
    await wait_until("() => __museum.flight.state.mode === 'off'", pg, 20)
    await reset_garden(pg, 0, 12, 0)
    await pg.evaluate("() => __museum.fly()")
    await wait_until("() => __museum.flight.state.mode === 'fly'", pg, 30)
    await pg.evaluate(JOY_EVENT_JS, ["pointerdown", 0, -0.5])
    await wait_until("() => Math.abs(Math.hypot(__museum.flight.state.vx, __museum.flight.state.vz) - 5.4) < 0.04", pg, 45)
    pf_res, pf_st = await measure(pg)
    await pg.evaluate(JOY_EVENT_JS, ["pointerup", 0, 0])
    check("mobile: 비행 중 조이스틱 반만 밀기 = 기존 순항 5.4 m/s 유지", near(pf_st["flightVel"], FLY, 0.06),
          f"stick.y={pf_st['stick']['y']} · flightVel={pf_st['flightVel']} m/s · 이동 {pf_res['dist']}m/{pf_res['simT']}s={pf_res['speed']} m/s")

    check("mobile: 콘솔 에러 0", len(errs) == 0, str(errs[:3]))
    await b.close()


def check_gallery_speed():
    try:
        req = urllib.request.Request(GALLERY, headers={"User-Agent": "Mozilla/5.0"})
        html = urllib.request.urlopen(req, timeout=90).read().decode("utf-8", "ignore")
        m = re.search(r"var sp=([0-9.]+)\*dt", html)
        val = float(m.group(1)) if m else None
        check("gallery(라이브): 은서 개인전 조이스틱 보행 상수 `var sp=?*dt` = 2.4 unit/s",
              val is not None and abs(val - GALLERY_SPEED) < 1e-6, f"sp={val}")
    except Exception as e:
        check("gallery(라이브): 은서 개인전 조이스틱 보행 상수 확인", False, str(e)[:160])


async def main():
    httpd = start_server() if BASE.startswith("http://127.0.0.1") else None
    if os.environ.get("CHECK_GALLERY", "1" if TAG == "live" else "0") == "1":
        check_gallery_speed()
    async with async_playwright() as p:
        view = os.environ.get("VIEW", "")
        if not view or view == "desktop":
            await part_desktop(p)
        if not view or view == "mobile":
            await part_mobile(p)
    if httpd:
        httpd.shutdown()
    ok = sum(1 for r in results if r[1]); tot = len(results)
    print(f"\nSUMMARY: {ok}/{tot}", flush=True)
    for n, o, d in results:
        if not o:
            print("  FAILED:", n, d, flush=True)
    sys.exit(0 if ok == tot else 1)

asyncio.run(main())
