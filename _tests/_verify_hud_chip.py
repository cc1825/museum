"""2026-12-23 미술관 검증 — 우상단 보석·스탬프 카운터 칩(#hud-stats) 제거 + 상단 HUD 정렬/겹침 0
   실행(로컬): BASE=http://127.0.0.1:8793/index.html TAG=local python3 _tests/_verify_hud_chip.py
   실행(라이브): BASE=https://cc1825.github.io/museum/index.html TAG=live python3 _tests/_verify_hud_chip.py
"""
import asyncio, os, json, functools, http.server, socket, threading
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
PORT = int(os.environ.get("PORT", "8793"))
BASE = os.environ.get("BASE", "http://127.0.0.1:8793/index.html")
TAG = os.environ.get("TAG", "local")
OUTDIR = os.environ.get("OUTDIR", "/workspace/downloads/hud_chip_verify")
results = []


def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": detail})
    print(("PASS " if ok else "FAIL ") + name + (f" · {detail}" if detail else ""), flush=True)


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


LAYOUT_JS = """() => {
  const round = (n) => Math.round(n * 10) / 10;
  const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: round(b.left), t: round(b.top), r: round(b.right), b: round(b.bottom), w: round(b.width), h: round(b.height) }; };
  const isShown = (el) => { if (!el) return false; const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
  const overlap = (a, b) => !!a && !!b && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;
  const pills = [...document.querySelectorAll('.hud-pills > button')].filter(isShown).map((el) => ({ id: el.id, text: el.textContent.trim(), ...rect(el) }));
  const pillOverlaps = [];
  for (let i = 0; i < pills.length; i++) for (let j = i + 1; j < pills.length; j++) if (overlap(pills[i], pills[j])) pillOverlaps.push([pills[i].id, pills[j].id]);
  const zone = rect(document.querySelector('#zone-badge'));
  const map = rect(document.querySelector('#minimap-wrap'));
  const banner = document.querySelector('#banner').classList.contains('hidden') ? null : rect(document.querySelector('#banner'));
  const story = document.querySelector('#btn-story'), wish = document.querySelector('#btn-wish');
  const bottom = [...document.querySelectorAll('#hud-bottom > button')].filter(isShown).map((el) => ({ id: el.id, ...rect(el) }));
  const bottomOverlaps = [];
  for (let i = 0; i < bottom.length; i++) for (let j = i + 1; j < bottom.length; j++) if (overlap(bottom[i], bottom[j])) bottomOverlaps.push([bottom[i].id, bottom[j].id]);
  const outside = [...pills, ...bottom, zone, map, banner].filter(Boolean).filter((r) => r.l < -0.5 || r.r > innerWidth + 0.5 || r.t < -0.5 || r.b > innerHeight + 0.5);
  const pillRows = [...new Set(pills.map((p) => p.t))];
  const maxPillBottom = pills.reduce((m, p) => Math.max(m, p.b), 0);
  return {
    vw: innerWidth, vh: innerHeight,
    hudStats: !!document.querySelector('#hud-stats'),
    gemCountEl: !!document.querySelector('#gem-count'),
    stampCountEl: !!document.querySelector('#stamp-count'),
    gemGlyphInTop: document.querySelector('#hud-top').textContent.includes('💎'),
    stampGlyphInTop: document.querySelector('#hud-top').textContent.includes('📖'),
    pills, pillOverlaps, pillRows, maxPillBottom,
    zone, map, banner: banner,
    gapPillsZone: zone ? round(zone.t - maxPillBottom) : null,
    gapPillsMap: map ? round(map.t - maxPillBottom) : null,
    gapZoneMap: (zone && map) ? round(map.l - zone.r) : null,
    gapMapBanner: (map && banner) ? round(banner.t - map.b) : null,
    gapZoneBanner: (zone && banner) ? round(banner.t - zone.b) : null,
    overlapZoneMap: overlap(zone, map),
    overlapPillsZone: pills.some((p) => overlap(p, zone)),
    overlapPillsMap: pills.some((p) => overlap(p, map)),
    overlapBannerZone: overlap(banner, zone),
    overlapBannerMap: overlap(banner, map),
    overlapBannerPills: pills.some((p) => overlap(p, banner)),
    gapZoneMapTop: zone ? round((map ? map.t : 0) - zone.b) : null,
    gapZoneBottomMax: zone ? round(Math.max(map ? map.t : 0, map ? map.t : 0) - zone.b) : null,
    mapTopBelowPills: map ? round(map.t - Math.max(...pills.map((p) => p.b))) : null,
    bottom, bottomOverlaps, outside,
    storyLabel: story.querySelector('.hc-label').textContent,
    wishLabel: wish.querySelector('.hc-label').textContent,
    storyCount: story.querySelector('.hc-count').textContent,
    wishCount: wish.querySelector('.hc-count').textContent,
    storyAria: story.getAttribute('aria-label'),
    wishAria: wish.getAttribute('aria-label'),
    storyFlex: Math.round(story.getBoundingClientRect().width),
    wishFlex: Math.round(wish.getBoundingClientRect().width),
    scrollOverflow: Math.round(document.documentElement.scrollWidth - innerWidth),
    bodyScrollOverflow: Math.round(document.body.scrollWidth - innerWidth),
  };
}"""


async def run(browser, mode, w, h, touch):
    c = await browser.new_context(viewport={"width": w, "height": h}, is_mobile=touch, has_touch=touch, device_scale_factor=2 if touch else 1)
    pg = await c.new_page()
    pg.set_default_timeout(120000)
    errs, fails = [], []
    pg.on("console", lambda m: errs.append(f"[{m.type}] {m.text[:200]}") if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(f"[pageerror] {str(e)[:250]}"))
    pg.on("requestfailed", lambda r: fails.append(f"{r.url[:100]} {r.failure}") if r.url.startswith("http") else None)
    url = BASE + ("?v=" if "?" not in BASE else "&v=") + str(int(__import__("time").time()))
    await pg.goto(url, wait_until="domcontentloaded")
    await pg.wait_for_function("() => document.querySelector('#loading')?.classList.contains('done')", timeout=180000)
    await pg.wait_for_timeout(1500)
    await pg.evaluate("() => { if (__museum.friend) __museum.friend.setEnabled(false); __museum.ui.updateHud(); }")
    await pg.wait_for_timeout(400)

    tag = f"{TAG}_{mode}"
    L = await pg.evaluate(LAYOUT_JS)
    print(f"\n=== {tag} {w}x{h} ===", flush=True)
    print(json.dumps(L, ensure_ascii=False), flush=True)

    # 1) 우상단 칩 제거
    check(f"{tag}: #hud-stats 제거", not L["hudStats"], "DOM에 없음")
    check(f"{tag}: #gem-count·#stamp-count 제거", not L["gemCountEl"] and not L["stampCountEl"])
    check(f"{tag}: 상단에 💎·📖 카운터 없음", not L["gemGlyphInTop"] and not L["stampGlyphInTop"])

    # 2) 상단 버튼 줄 정렬·겹침 없음
    check(f"{tag}: 상단 필 버튼 {len(L['pills'])}개 표시", len(L["pills"]) >= 5, ",".join(p["text"] for p in L["pills"]))
    check(f"{tag}: 필 버튼 서로 겹침 0", not L["pillOverlaps"], str(L["pillOverlaps"]))
    check(f"{tag}: 필–전체맵 칩 겹침 0", not L["overlapPillsZone"])
    check(f"{tag}: 필–미니맵 겹침 0", not L["overlapPillsMap"])
    check(f"{tag}: 전체맵 칩–미니맵 겹침 0", not L["overlapZoneMap"], f"가로 간격 {L['gapZoneMap']}px")
    if touch:
        check(f"{tag}: 상단 필 아래 여백 정돈(0<gap<=22)", L["gapPillsZone"] is not None and 0 < L["gapPillsZone"] <= 22, f"필→전체맵 {L['gapPillsZone']}px · 필→미니맵 {L['gapPillsMap']}px")
    else:
        check(f"{tag}: 미니맵이 상단 버튼 줄 아래(겹침 0)", L["gapPillsZone"] is not None and L["gapPillsMap"] is not None and L["gapPillsMap"] > 0, f"필→미니맵 {L['gapPillsMap']}px · 칩 하단→미니맵 상단 {L['gapZoneMapTop']}px")
    check(f"{tag}: 요소 화면 밖 넘침 0", not L["outside"], str(L["outside"])[:160])

    # 3) 하단 스탬프북·수집북 카운터/기능 유지
    check(f"{tag}: 하단 라벨 유지", L["storyLabel"] == "이야기 스탬프북" and L["wishLabel"] == "소원보석 수집북", f"{L['storyLabel']} / {L['wishLabel']}")
    check(f"{tag}: 하단 카운트 숫자 표시", L["storyCount"].isdigit() and L["wishCount"].isdigit(), f"스탬프북 {L['storyCount']} · 수집북 {L['wishCount']}")
    check(f"{tag}: 하단 버튼 겹침 0", not L["bottomOverlaps"], str(L["bottomOverlaps"]))

    # 하단 모달 동작 + updateHud null 안전성
    modal_ok = await pg.evaluate("""() => {
      const modal = document.querySelector('#modal');
      document.querySelector('#btn-story').click();
      const opened = !modal.classList.contains('hidden') && !!document.querySelector('#modal .storybook');
      modal.querySelector('.modal-close').click();
      const closed = modal.classList.contains('hidden');
      document.querySelector('#btn-wish').click();
      const wishOpened = !modal.classList.contains('hidden') && !!document.querySelector('#modal .gembook');
      const inner = document.querySelector('#modal .modal-body').textContent.slice(0, 120);
      modal.querySelector('.modal-close').click();
      return { opened, closed, wishOpened, inner, modalHiddenAfter: modal.classList.contains('hidden') };
    }""")
    check(f"{tag}: 이야기 스탬프북 모달 열림/닫힘", modal_ok["opened"] and modal_ok["closed"], modal_ok["inner"][:60])
    check(f"{tag}: 소원보석 수집북 모달 열림/닫힘", modal_ok["wishOpened"] and modal_ok["modalHiddenAfter"])

    # updateHud 반복 호출(진행 변화 시) null 에러 없음
    upd = await pg.evaluate("""() => {
      try {
        for (let i = 0; i < 5; i++) __museum.ui.updateHud();
        return { ok: true, story: document.querySelector('#btn-story .hc-count').textContent, wish: document.querySelector('#btn-wish .hc-count').textContent };
      } catch (e) { return { ok: false, err: String(e) }; }
    }""")
    check(f"{tag}: updateHud 반복 호출 안전", upd["ok"], json.dumps(upd, ensure_ascii=False))

    await pg.screenshot(path=f"{OUTDIR}/hud_{tag}_top.png", clip={"x": 0, "y": 0, "width": w, "height": min(h, 320)})
    await pg.screenshot(path=f"{OUTDIR}/hud_{tag}_full.png")

    # 방 이동 배너 + 맵 접기 상태 겹침
    await pg.evaluate("() => { __museum.teleport('sapphire', 0, 0, 0); }")
    await pg.wait_for_timeout(900)
    Lb = await pg.evaluate(LAYOUT_JS)
    await pg.screenshot(path=f"{OUTDIR}/hud_{tag}_room.png")
    b_ok = (Lb["banner"] is not None and not Lb["overlapBannerZone"] and not Lb["overlapBannerMap"] and not Lb["overlapBannerPills"])
    check(f"{tag}: 방 배너 표시 시 미니맵/칩/필과 겹침 0", b_ok,
          f"배너 {Lb['banner']['l'] if Lb['banner'] else None},{Lb['banner']['t'] if Lb['banner'] else None} {Lb['banner']['w'] if Lb['banner'] else None}x{Lb['banner']['h'] if Lb['banner'] else None} · 미니맵 bottom {Lb['map']['b']} · 칩 bottom {Lb['zone']['b']} · vertical gap {Lb['gapMapBanner']}")
    await pg.evaluate("() => { document.querySelector('#zone-badge').click(); }")
    await pg.wait_for_timeout(500)
    Lm = await pg.evaluate(LAYOUT_JS)
    await pg.screenshot(path=f"{OUTDIR}/hud_{tag}_maphidden.png")
    m_ok = (Lm["banner"] is None or (not Lm["overlapBannerZone"] and not Lm["overlapBannerMap"] and not Lm["overlapBannerPills"]))
    check(f"{tag}: 맵 접힘 상태 배너 겹침 0", m_ok, f"배너 top {Lm['banner']['t'] if Lm['banner'] else None} · gapZoneBanner {Lm['gapZoneBanner']}")
    await pg.evaluate("() => { document.querySelector('#zone-badge').click(); }")
    await pg.wait_for_timeout(300)

    # 4) 콘솔 에러·가로 넘침
    check(f"{tag}: 가로 넘침 0px", L["scrollOverflow"] <= 0 and L["bodyScrollOverflow"] <= 0, f"scroll {L['scrollOverflow']} / body {L['bodyScrollOverflow']}")
    check(f"{tag}: 콘솔 에러 0", len(errs) == 0, "; ".join(errs)[:300])
    check(f"{tag}: 실패 요청 0", len(fails) == 0, "; ".join(fails)[:200])
    await c.close()


async def main():
    os.makedirs(OUTDIR, exist_ok=True)
    httpd = start_server()
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=ARGS, env={**os.environ, "LD_LIBRARY_PATH": LP})
        await run(browser, "mobile", 390, 844, True)
        await run(browser, "desktop", 1280, 800, False)
        await browser.close()
    if httpd: httpd.shutdown()
    ok = sum(1 for r in results if r["ok"])
    print(f"\n=== SUMMARY {ok}/{len(results)} ===", flush=True)
    with open(f"{OUTDIR}/hud_chip_{TAG}_results.json", "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=1)
    raise SystemExit(0 if ok == len(results) else 1)


if __name__ == "__main__":
    asyncio.run(main())
