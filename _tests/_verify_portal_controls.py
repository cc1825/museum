"""2026-12-20 미술관 검증 — 정원 은서 개인전 포털 연결 + 방향키 시점 회전
   실행: BASE=http://127.0.0.1:8781/index.html python3 _tests/_verify_portal_controls.py
        BASE=https://cc1825.github.io/museum/index.html TAG=live python3 _tests/_verify_portal_controls.py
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
SHOTS = os.environ.get("SHOTS", "/workspace/downloads")
TAG = os.environ.get("TAG", "local")
GALLERY = "https://kaylakang2323.github.io/La-Galerie-de-Candy/"
results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f" · {detail}" if detail else ""), flush=True)


async def shot(pg, name, clip=None):
    path = f"{SHOTS}/{name}"
    for i in range(4):
        try:
            await pg.wait_for_timeout(400)
            await pg.screenshot(path=path, clip=clip, timeout=50000)
            return path
        except Exception as e:
            print("  retry shot", name, str(e)[:60], flush=True)
            await pg.wait_for_timeout(1000)
    return None


async def new_page(p, w, h, touch=False):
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
    await pg.wait_for_timeout(1300)
    await pg.evaluate("() => { if (__museum.friend) __museum.friend.setEnabled(false); }")
    await pg.wait_for_timeout(200)
    return b, c, pg, errs


# 정원 포털 앞에 서서 포털 중앙을 바라보게 한다 (거리 후보를 바꿔가며 화면 중앙 픽이 portal 인 자리를 찾는다)
PORTAL_STAND_JS = """() => {
  const slot = __museum.layout.slots.find(s => s.id === 'garden');
  const a = slot.angleDeg * Math.PI / 180;
  const rotY = Math.atan2(-Math.cos(a), -Math.sin(a));
  const sx = Math.cos(a) * slot.distance, sz = Math.sin(a) * slot.distance;
  const l2w = (lx, lz) => [sx + lx * Math.cos(rotY) + lz * Math.sin(rotY), sz - lx * Math.sin(rotY) + lz * Math.cos(rotY)];
  const p = slot.room.portal;
  const pr = (p.rotYDeg || 0) * Math.PI / 180;
  const [wx, wz] = l2w(p.pos[0], p.pos[1]);
  const cx = Math.round(innerWidth / 2), cy = Math.round(innerHeight / 2);
  let picked = null, used = null;
  for (const d of [4.2, 5.2, 3.6, 6.0, 4.8]) {
    const lx = p.pos[0] + Math.sin(pr) * d, lz = p.pos[1] + Math.cos(pr) * d;
    __museum.teleportLocal('garden', lx, lz, 0);
    __museum.player.faceTo(wx, wz);
    __museum.player.pitch = Math.atan2(1.8 - 1.65, d);
    __museum.player.applyCamera();
    __museum.camera.updateMatrixWorld(true);
    const pk = __museum.pick(cx, cy);
    used = { d, lx, lz };
    picked = pk;
    if (pk && pk.kind === 'portal') break;
  }
  return { url: p.url, title: p.title, tagline: p.tagline, note: p.note, zone: __museum.zone,
           pos: __museum.pos, pick: picked, used, cx, cy };
}"""

MODAL_JS = """() => {
  const m = document.querySelector('#modal');
  const card = document.querySelector('.portal');
  const a = document.querySelector('.portal a.portal-go');
  const s = document.querySelector('.portal a.portal-same');
  const r = a ? a.getBoundingClientRect() : null;
  const mb = document.querySelector('.modal-body');
  return {
    open: !m.classList.contains('hidden'),
    card: !!card,
    title: card?.querySelector('h2')?.textContent || '',
    tag: card?.querySelector('.tag')?.textContent || '',
    note: card?.querySelector('p')?.textContent || '',
    text: card?.textContent || '',
    goHref: a?.getAttribute('href'), goTarget: a?.getAttribute('target'), goRel: a?.getAttribute('rel'),
    sameHref: s?.getAttribute('href'), sameTarget: s?.getAttribute('target') || null,
    slotText: document.querySelector('.portal .slot')?.textContent ?? null,
    goBox: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
                 inView: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5 } : null,
    body: { sh: mb.scrollHeight, ch: mb.clientHeight },
  };
}"""

STATE_JS = """() => ({ yaw: __museum.player.yaw, pitch: __museum.player.pitch, pos: { ...__museum.pos },
  mode: __museum.mode, zone: __museum.zone, modal: !document.querySelector('#modal').classList.contains('hidden'),
  active: document.activeElement?.tagName || null })"""


async def part_desktop(p):
    b, ctx, pg, errs = await new_page(p, 1280, 800, False)

    # ── 1) 포털 데이터 ─────────────────────────────────────
    info = await pg.evaluate("""() => {
      const slot = __museum.layout.slots.find(s => s.id === 'garden');
      const p = slot.room.portal;
      return { url: p.url || null, title: p.title, tagline: p.tagline, note: p.note };
    }""")
    check("desktop: 정원 포털 데이터에 개인전 URL 연결", info.get("url") == GALLERY, json.dumps(info, ensure_ascii=False))
    check("desktop: 포털 안내 문구에 '연결 대기' 없음",
          "연결 대기" not in info.get("note", "") and "개인전" in info.get("note", ""), info.get("note", ""))

    hint = await pg.evaluate("() => document.querySelector('#hint')?.textContent || ''")
    check("desktop: 하단 조작 안내에 방향키 시점 반영",
          "방향키 시점" in hint and "WASD 이동" in hint, hint[:120])

    # ── 2) 정원 포털 3D 클릭 → 확인 카드 ──────────────────
    st = await pg.evaluate(PORTAL_STAND_JS)
    check("desktop: 정원에서 포털(3D) 화면 중앙 픽 = portal",
          st["zone"] == "garden" and st["pick"] and st["pick"]["kind"] == "portal", json.dumps(st, ensure_ascii=False)[:260])
    await pg.wait_for_timeout(900)
    await shot(pg, f"museum_{TAG}_desktop_portal_scene.png")
    await pg.mouse.click(st["cx"], st["cy"])
    await pg.wait_for_timeout(500)
    md = await pg.evaluate(MODAL_JS)
    check("desktop: 포털 클릭 → 은서 개인전 확인 카드",
          md["open"] and md["card"] and "은서 개인전" in md["title"] and md["tag"] == "La Galerie de Candy",
          json.dumps({k: md[k] for k in ("open", "title", "tag")}, ensure_ascii=False))
    check("desktop: 카드 CTA <a> 가 개인전 URL·새 창(noopener)",
          md["goHref"] == GALLERY and md["goTarget"] == "_blank" and "noopener" in (md["goRel"] or ""),
          f"href={md['goHref']} target={md['goTarget']} rel={md['goRel']}")
    check("desktop: '같은 창에서 열기' 대체 링크도 개인전 URL",
          md["sameHref"] == GALLERY and md["sameTarget"] is None, f"href={md['sameHref']} target={md['sameTarget']}")
    check("desktop: '연결 자리(준비되면 연결)' 점선 슬롯 제거·안내 문구 중복 없음",
          md["slotText"] is None and "연결 자리" not in md["text"] and md["text"].count("한 방에 모으는") == 1
          and "관장은 은서, 큐레이터는 엄마" in md["note"], f"중복={md['text'].count('한 방에 모으는')}")
    check("desktop: 개인전 보러 가기 버튼 화면 안에 표시", bool(md["goBox"]) and md["goBox"]["inView"] and md["goBox"]["w"] >= 200,
          json.dumps(md["goBox"], ensure_ascii=False))
    await shot(pg, f"museum_{TAG}_desktop_portal_modal.png")

    # ── 3) 실제 이동: 새 창으로 개인전 페이지 ──────────────
    gp = None
    try:
        async with ctx.expect_page(timeout=25000) as pinfo:
            await pg.locator(".portal a.portal-go").click()
        gp = await pinfo.value
        await gp.wait_for_timeout(1500)   # 외부 폰트·스크립트가 느린 환경도 있어 로드 완료를 기다리지 않고 주소·제목만 확인
        g_url = gp.url
        g_title = await gp.title()
        check("desktop: 개인전 보러 가기 → 새 창이 La Galerie de Candy 로 이동",
              g_url.startswith(GALLERY) and ("Candy" in g_title or "은서" in g_title), f"{g_url} · {g_title}")
        try:
            await gp.screenshot(path=f"{SHOTS}/museum_{TAG}_desktop_portal_gallery_tab.png", timeout=20000)
        except Exception:
            pass
    except Exception as e:
        check("desktop: 개인전 보러 가기 → 새 창이 La Galerie de Candy 로 이동", False, str(e)[:200])
    finally:
        if gp is not None:
            try: await gp.close()
            except Exception: pass
        await pg.wait_for_timeout(600)   # 새 창이 닫혀 원래 탭이 다시 활성화(rAF 재개)될 때까지

    # 카드 닫고 키보드 검증으로
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(250)

    # ── 4) 방향키 = 시점 회전, WASD = 이동 ─────────────────
    #  SwiftShader 환경은 프레임이 느려(dt 0.05 상한) 키를 누른 시간이 아니라 회전량/이동량이
    #  목표에 닿을 때까지(최대 시간 제한) 눌러 확인한다.
    await pg.evaluate("() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); __museum.teleport('rotunda'); }")
    await pg.wait_for_timeout(500)

    def dp(a, b): return abs(a["pos"]["x"] - b["pos"]["x"]) + abs(a["pos"]["z"] - b["pos"]["z"])

    async def settled():
        for _ in range(24):
            p = await pg.evaluate("() => { const d = __museum.controls._debug().pending; return Math.abs(d.x) + Math.abs(d.y); }")
            if p < 1e-4: break
            await pg.wait_for_timeout(250)
        return await pg.evaluate(STATE_JS)

    async def hold_until(key, cond, max_ms=9000, poll_ms=250):
        await pg.keyboard.down(key)
        t = 0
        while t < max_ms:
            await pg.wait_for_timeout(poll_ms); t += poll_ms
            st = await pg.evaluate(STATE_JS)
            if cond(st): break
        await pg.keyboard.up(key)
        return await settled()

    s0 = await settled()
    s1 = await hold_until("ArrowLeft", lambda st: st["yaw"] - s0["yaw"] > 0.45)
    check("desktop: ArrowLeft = 시점 왼쪽 회전(yaw +), 위치 그대로",
          s1["yaw"] - s0["yaw"] > 0.45 and dp(s1, s0) < 0.002,
          f"dyaw={s1['yaw'] - s0['yaw']:.3f} dpos={dp(s1, s0):.4f}")
    s2 = await hold_until("ArrowRight", lambda st: st["yaw"] - s1["yaw"] < -0.45)
    check("desktop: ArrowRight = 시점 오른쪽 회전(yaw -), 위치 그대로",
          s2["yaw"] - s1["yaw"] < -0.45 and dp(s2, s1) < 0.002,
          f"dyaw={s2['yaw'] - s1['yaw']:.3f} dpos={dp(s2, s1):.4f}")
    s3 = await hold_until("ArrowUp", lambda st: st["pitch"] - s2["pitch"] > 0.30)
    check("desktop: ArrowUp = 시점 위(pitch +), 위치 그대로",
          s3["pitch"] - s2["pitch"] > 0.30 and dp(s3, s2) < 0.002,
          f"dpitch={s3['pitch'] - s2['pitch']:.3f} dpos={dp(s3, s2):.4f}")
    s4 = await hold_until("ArrowDown", lambda st: st["pitch"] - s3["pitch"] < -0.30)
    check("desktop: ArrowDown = 시점 아래(pitch -), 위치 그대로",
          s4["pitch"] - s3["pitch"] < -0.30 and dp(s4, s3) < 0.002,
          f"dpitch={s4['pitch'] - s3['pitch']:.3f} dpos={dp(s4, s3):.4f}")

    # 클램프: 이미 한계 근처에서 더 누르면 ±1.15 에서 멈춘다
    await pg.evaluate("() => { __museum.player.pitch = -1.08; __museum.player.applyCamera(); }")
    await pg.wait_for_timeout(300)
    await pg.keyboard.down("ArrowDown")
    for _ in range(24):
        await pg.wait_for_timeout(250)
        if await pg.evaluate("() => __museum.player.pitch") <= -1.1495: break
    await pg.keyboard.up("ArrowDown")
    await pg.wait_for_timeout(300)
    await pg.keyboard.down("ArrowDown"); await pg.wait_for_timeout(1200); await pg.keyboard.up("ArrowDown")
    s5 = await settled()
    check("desktop: ArrowDown 길게 눌러도 pitch 클램프(-1.15) 안에서 멈춤",
          -1.1501 <= s5["pitch"] <= -1.145, f"pitch={s5['pitch']:.4f}")
    await pg.evaluate("() => { __museum.player.pitch = 1.08; __museum.player.applyCamera(); }")
    await pg.wait_for_timeout(300)
    await pg.keyboard.down("ArrowUp")
    for _ in range(24):
        await pg.wait_for_timeout(250)
        if await pg.evaluate("() => __museum.player.pitch") >= 1.1495: break
    await pg.keyboard.up("ArrowUp")
    await pg.wait_for_timeout(300)
    await pg.keyboard.down("ArrowUp"); await pg.wait_for_timeout(1200); await pg.keyboard.up("ArrowUp")
    s6 = await settled()
    check("desktop: ArrowUp 길게 눌러도 pitch 클램프(+1.15) 안에서 멈춤",
          1.145 <= s6["pitch"] <= 1.1501, f"pitch={s6['pitch']:.4f}")

    # WASD 이동 유지
    await pg.evaluate("() => { __museum.teleport('rotunda'); }")
    await pg.wait_for_timeout(500)
    w0 = await settled()
    w1 = await hold_until("KeyW", lambda st: dp(st, w0) > 0.6, max_ms=12000)
    check("desktop: W(걷기) = 이동 유지 (위치 변화)",
          dp(w1, w0) > 0.5, f"dpos={dp(w1, w0):.3f}")
    a0 = await settled()
    a1 = await hold_until("KeyD", lambda st: dp(st, a0) > 0.4, max_ms=12000)
    check("desktop: D(옆걸음) = 이동 유지 (위치 변화)", dp(a1, a0) > 0.3, f"dpos={dp(a1, a0):.3f}")

    async def hold_for(key, ms):
        await pg.keyboard.down(key); await pg.wait_for_timeout(ms); await pg.keyboard.up(key)
        return await settled()

    # 모달 열림 중에는 방향키가 시점을 돌리지 않는다
    await pg.evaluate("() => __museum.ui.showHelp()")
    await pg.wait_for_timeout(350)
    help_txt = await pg.evaluate("() => document.querySelector('.modal-body')?.textContent || ''")
    check("desktop: 도움말에 새 조작 안내(시점=방향키, 이동=WASD)",
          "방향키 ← → 좌우 · ↑ ↓ 상하" in help_txt and "W A S D 로 걷기" in help_txt and "또는 방향키" not in help_txt,
          help_txt[:180].replace("\n", " "))
    h0 = await settled()
    h1 = await hold_for("ArrowLeft", 1500)
    check("desktop: 도움말 모달 열린 동안 방향키 시점 회전 없음",
          abs(h1["yaw"] - h0["yaw"]) < 0.01, f"dyaw={h1['yaw'] - h0['yaw']:.4f}")
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(250)

    # 입력창에 포커스가 있으면 방향키가 시점을 돌리지 않는다
    await pg.evaluate("""() => {
      const t = document.createElement('textarea'); t.id = '__test_ta';
      t.style.cssText = 'position:fixed;left:8px;top:8px;width:180px;height:44px;z-index:9999';
      document.body.appendChild(t); t.focus();
    }""")
    t0 = await settled()
    t1 = await hold_for("ArrowLeft", 1500)
    check("desktop: 입력창(textarea) 포커스 중 방향키 시점 회전 없음",
          t0["active"] == "TEXTAREA" and abs(t1["yaw"] - t0["yaw"]) < 0.01, f"active={t0['active']} dyaw={t1['yaw'] - t0['yaw']:.4f}")
    await pg.evaluate("() => { const t = document.querySelector('#__test_ta'); if (t) t.remove(); if (document.activeElement) document.activeElement.blur(); }")

    check("desktop: 콘솔 에러 0", len(errs) == 0, str(errs[:3]))
    await b.close()


async def part_mobile(p):
    b, ctx, pg, errs = await new_page(p, 390, 844, True)
    st = await pg.evaluate(PORTAL_STAND_JS)
    check("mobile: 정원 포털(3D) 화면 중앙 픽 = portal",
          st["zone"] == "garden" and st["pick"] and st["pick"]["kind"] == "portal", json.dumps(st, ensure_ascii=False)[:220])
    await pg.wait_for_timeout(900)
    await pg.touchscreen.tap(st["cx"], st["cy"])
    await pg.wait_for_timeout(550)
    md = await pg.evaluate(MODAL_JS)
    check("mobile: 포털 탭 → 확인 카드 + CTA 버튼 화면 안(가로 넘침 없음)",
          md["open"] and md["card"] and md["goHref"] == GALLERY and md["goTarget"] == "_blank"
          and bool(md["goBox"]) and md["goBox"]["inView"] and md["goBox"]["w"] >= 240,
          json.dumps({k: md[k] for k in ("open", "goHref", "goBox")}, ensure_ascii=False))
    await shot(pg, f"museum_{TAG}_mobile_portal_modal.png")
    gp = None
    try:
        async with ctx.expect_page(timeout=25000) as pinfo:
            await pg.locator(".portal a.portal-go").tap()
        gp = await pinfo.value
        await gp.wait_for_timeout(1500)
        g_url = gp.url
        g_title = await gp.title()
        check("mobile: 개인전 보러 가기 탭 → La Galerie de Candy 새 창 이동",
              g_url.startswith(GALLERY) and ("Candy" in g_title or "은서" in g_title), f"{g_url} · {g_title}")
    except Exception as e:
        check("mobile: 개인전 보러 가기 탭 → La Galerie de Candy 새 창 이동", False, str(e)[:200])
    finally:
        if gp is not None:
            try: await gp.close()
            except Exception: pass
    check("mobile: 콘솔 에러 0", len(errs) == 0, str(errs[:3]))
    await b.close()


async def main():
    httpd = start_server() if BASE.startswith("http://127.0.0.1") else None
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
