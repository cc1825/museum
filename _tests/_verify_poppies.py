"""2026-12-20 미술관 검증 — 《양귀비꽃》(poppies) 이야기 2편 움직이는 그림
   실행: python3 _tests/_verify_poppies.py            (로컬: BASE=http://127.0.0.1:8781/index.html)
        BASE=https://cc1825.github.io/museum/index.html TAG=live python3 _tests/_verify_poppies.py
   Apps Script(script.google.com / script.googleusercontent.com) 요청은 page.route 로 모킹해 실제 시트에 쓰지 않는다.
"""
import asyncio, os, json, sys
from playwright.async_api import async_playwright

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


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f" · {detail}" if detail else ""), flush=True)


async def shot(pg, name):
    for i in range(4):
        try:
            await pg.wait_for_timeout(350)
            await pg.screenshot(path=f"{SHOTS}/{name}", timeout=60000)
            return
        except Exception as e:
            print("  retry shot", name, str(e)[:70], flush=True)
            await pg.wait_for_timeout(1200)
    print("  SHOT FAILED", name, flush=True)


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
    await pg.wait_for_function("() => document.querySelector('#loading')?.classList.contains('done')", timeout=210000)
    await pg.wait_for_timeout(1200)
    return b, pg, errs


def item_info_js(key):
    return """() => {
      const lf = __museum.livingFx;
      const it = [...lf.items.entries()].find(([k]) => k === %s);
      const fr = __museum.deps.interactiveArt.find(e => e.artId === 'poppies');
      const ud = fr ? fr.frame.userData : {};
      const v = it ? it[1].video : null;
      return { key: it ? it[0] : null, active: it ? it[1].active : false, paused: v ? v.paused : null,
        rs: v ? v.readyState : null, duration: v ? v.duration : null, src: it ? it[1].src : null,
        t: v ? v.currentTime : null, livingActive: !!ud.livingActive, livingStory: ud.livingStory || null,
        videoTex: !!(fr && fr.frame.userData.planeMat && fr.frame.userData.planeMat.map && fr.frame.userData.planeMat.map.isVideoTexture),
        sel: Object.fromEntries(lf.selected), activeKeys: [...lf.items.entries()].filter(([k, i]) => i.active).map(([k]) => k) };
    }""" % json.dumps(key)


async def wait_item(pg, key, timeout=20000):
    js = """(key) => { const lf = __museum.livingFx; const it = [...lf.items.entries()].find(([k]) => k === key);
      return !!(it && it[1].active && it[1].video.readyState >= 2 && !it[1].video.paused); }"""
    try:
        await pg.wait_for_function(js, arg=key, timeout=timeout)
    except Exception as e:
        print("  wait item:", key, str(e)[:80], flush=True)


async def main():
    async with async_playwright() as p:
        b, pg, errs = await new_page(p, 1280, 800)
        vid_resp = []
        pg.on("response", lambda r: vid_resp.append((r.url.split('/')[-1], r.status)) if '/living/poppies' in r.url else None)
        await pg.evaluate("() => { if (__museum.friend) __museum.friend.setEnabled(false); __museum.setMode('free'); __museum.teleportLocal('topaz', 0, 5.8, 0); }")
        await pg.wait_for_timeout(2600)
        await pg.evaluate("() => __museum.lookAtArt('poppies', 4.3)")
        await pg.wait_for_timeout(1200)
        await wait_item(pg, 'art:poppies')
        await pg.wait_for_timeout(700)
        wall = await pg.evaluate(item_info_js('art:poppies'))
        await pg.wait_for_timeout(1000)
        t1 = await pg.evaluate("() => { const lf = __museum.livingFx; const it = [...lf.items.entries()].find(([k]) => k === 'art:poppies'); return it ? it[1].video.currentTime : null; }")
        ok_wall = (wall['key'] == 'art:poppies' and wall['active'] and wall['paused'] is False and wall['rs'] >= 2
                   and abs((wall['duration'] or 0) - 8.0) < 0.3 and wall['src'] == 'living/poppies.mp4'
                   and wall['livingActive'] and wall['videoTex'] and 'poppies.mp4' in str(wall['livingStory'])
                   and t1 is not None and wall['t'] is not None and t1 != wall['t'])
        check("《양귀비꽃》 벽면 액자에서 기본 living/poppies.mp4 로드·재생", ok_wall,
              json.dumps({k: wall[k] for k in ('key', 'active', 'paused', 'rs', 'duration', 'src', 'livingActive', 'liveStory')} if False else {k: wall[k] for k in ('key', 'active', 'paused', 'rs', 'duration', 'src', 'livingActive')}, ensure_ascii=False))
        await shot(pg, f"museum_{TAG}_desktop_wall_poppies_default.png")

        # 도슨트 → 이 작품에 저장한 이야기 라디오에 양귀비꽃 이야기 2편
        await pg.evaluate("() => __museum.openArt('poppies')")
        await pg.wait_for_timeout(1000)
        doc = await pg.evaluate("""() => {
          const items = [...document.querySelectorAll('.story-pick .sp-item')].map(el => el.textContent.replace(/\\s+/g, ' ').trim());
          const radios = [...document.querySelectorAll('.story-pick input[type=radio]')].map(i => ({ v: i.value, checked: i.checked }));
          const lf = __museum.livingFx;
          return { open: !document.querySelector('#modal').classList.contains('hidden'), docent: !!document.querySelector('.docent'),
            title: document.querySelector('.docent h2')?.textContent || '', items, radios,
            files: [...lf.fileSet], stories: lf.stories.map(s => ({ id: s.id, art: s.art, title: s.title, memo: s.memo, video: s.video })) };
        }""")
        story1 = next((s for s in doc['stories'] if s['id'] == 'sheet-poppies-1'), None)
        story2 = next((s for s in doc['stories'] if s['id'] == 'sheet-poppies-2'), None)
        check("living/manifest.json — poppies 기본 파일 + 양귀비꽃 이야기 2편 등록",
              'poppies' in doc['files'] and story1 and story2
              and story1['art'] == 'poppies' and story1['video'] == 'living/poppies-1.mp4' and story1['title'] == '양귀비꽃 이야기' and '뛰어놀았어요' in story1['memo']
              and story2['art'] == 'poppies' and story2['video'] == 'living/poppies-2.mp4' and story2['title'] == '양귀비 두 번째 이야기' and '춤을 췄어요' in story2['memo'],
              json.dumps([story1, story2], ensure_ascii=False)[:300])
        check("《양귀비꽃》 도슨트 열림 + 이야기 라디오(원래 그림·양귀비꽃 이야기·양귀비 두 번째 이야기)",
              doc['open'] and doc['docent'] and doc['title'] == '양귀비꽃'
              and any(r['v'] == 'sheet-poppies-1' for r in doc['radios']) and any(r['v'] == 'sheet-poppies-2' for r in doc['radios'])
              and any('양귀비꽃 이야기' in it and '뛰어놀았어요' in it for it in doc['items'])
              and any('양귀비 두 번째 이야기' in it and '춤을 췄어요' in it for it in doc['items']),
              json.dumps(doc['items'], ensure_ascii=False)[:300])
        await pg.evaluate("() => { const sl = document.querySelector('.story-slot'); if (sl) sl.scrollIntoView({ block: 'center' }); }")
        await pg.wait_for_timeout(300)
        await shot(pg, f"museum_{TAG}_desktop_docent_poppies.png")

        # 라디오 1 → 벽 액자 living/poppies-1.mp4
        await pg.evaluate("""() => { const i = [...document.querySelectorAll('.story-pick input[type=radio]')].find(x => x.value === 'sheet-poppies-1'); if (i) i.click(); }""")
        await wait_item(pg, 'story:sheet-poppies-1', 25000)
        await pg.wait_for_timeout(600)
        p1 = await pg.evaluate(item_info_js('story:sheet-poppies-1'))
        await pg.wait_for_timeout(900)
        t1b = await pg.evaluate("() => { const lf = __museum.livingFx; const it = [...lf.items.entries()].find(([k]) => k === 'story:sheet-poppies-1'); return it ? it[1].video.currentTime : null; }")
        check("라디오에서 '양귀비꽃 이야기' 선택 → 벽 액자 living/poppies-1.mp4 재생(뛰어노는 아이들)",
              p1['sel'].get('poppies') == 'sheet-poppies-1' and p1['key'] == 'story:sheet-poppies-1' and p1['active'] and p1['paused'] is False
              and p1['src'] == 'living/poppies-1.mp4' and 'poppies-1.mp4' in str(p1['livingStory']) and p1['videoTex']
              and t1b is not None and p1['t'] is not None and t1b != p1['t'] and p1['activeKeys'] == ['story:sheet-poppies-1'],
              json.dumps({k: p1[k] for k in ('key', 'active', 'paused', 'src', 'livingStory', 'activeKeys')}, ensure_ascii=False))
        await pg.evaluate("() => __museum.ui.close()")
        await pg.wait_for_timeout(1300)
        await shot(pg, f"museum_{TAG}_desktop_wall_poppies_story1.png")

        # 라디오 2 → living/poppies-2.mp4
        await pg.evaluate("() => __museum.openArt('poppies')")
        await pg.wait_for_timeout(900)
        await pg.evaluate("() => { const sl = document.querySelector('.story-slot'); if (sl) sl.scrollIntoView({ block: 'center' }); }")
        await pg.evaluate("""() => { const i = [...document.querySelectorAll('.story-pick input[type=radio]')].find(x => x.value === 'sheet-poppies-2'); if (i) i.click(); }""")
        await wait_item(pg, 'story:sheet-poppies-2', 25000)
        await pg.wait_for_timeout(600)
        p2 = await pg.evaluate(item_info_js('story:sheet-poppies-2'))
        check("라디오에서 '양귀비 두 번째 이야기' 선택 → 벽 액자 living/poppies-2.mp4 재생(바람에 춤추는 양귀비)",
              p2['sel'].get('poppies') == 'sheet-poppies-2' and p2['key'] == 'story:sheet-poppies-2' and p2['active'] and p2['paused'] is False
              and p2['src'] == 'living/poppies-2.mp4' and 'poppies-2.mp4' in str(p2['livingStory']) and p2['videoTex']
              and p2['activeKeys'] == ['story:sheet-poppies-2'],
              json.dumps({k: p2[k] for k in ('key', 'active', 'paused', 'src', 'livingStory', 'activeKeys')}, ensure_ascii=False))
        await pg.evaluate("() => __museum.ui.close()")
        await pg.wait_for_timeout(1300)
        await shot(pg, f"museum_{TAG}_desktop_wall_poppies_story2.png")

        # '원래 그림' → 기본 living/poppies.mp4 로 복귀
        await pg.evaluate("() => __museum.openArt('poppies')")
        await pg.wait_for_timeout(800)
        await pg.evaluate("""() => { const i = [...document.querySelectorAll('.story-pick input[type=radio]')].find(x => x.value === ''); if (i) i.click(); }""")
        await wait_item(pg, 'art:poppies', 20000)
        await pg.wait_for_timeout(500)
        p0 = await pg.evaluate(item_info_js('art:poppies'))
        check("라디오 '원래 그림' → 기본 living/poppies.mp4 로 복귀",
              p0['sel'].get('poppies') is None and p0['key'] == 'art:poppies' and p0['active'] and p0['paused'] is False and p0['src'] == 'living/poppies.mp4',
              json.dumps({k: p0[k] for k in ('sel', 'key', 'active', 'paused', 'src')}, ensure_ascii=False))
        await pg.evaluate("() => __museum.ui.close()")
        await pg.wait_for_timeout(300)

        # 이야기 스탬프북에 양귀비꽃 이야기 2편 카드 (벽에서 보기 버튼)
        await pg.locator('#btn-story').click()
        await pg.wait_for_timeout(700)
        sb = await pg.evaluate("""() => { const cards = [...document.querySelectorAll('.storybook .story-card')];
          const pick = (t) => { const c = cards.find(x => x.textContent.includes(t)); return c ? { kind: c.dataset.kind, title: c.querySelector('.story-head b')?.textContent, wall: !!c.querySelector('.sb-wall'), trans: c.querySelector('.story-trans')?.textContent || '' } : null; };
          return { sheet: document.querySelectorAll('.storybook .story-card[data-kind=sheet]').length, cards: cards.length,
            p1: pick('양귀비꽃 이야기'), p2: pick('양귀비 두 번째 이야기') }; }""")
        check("이야기 스탬프북 — 양귀비꽃 이야기 2편 카드(시트·벽에서 보기) · 시트 이야기 6개",
              sb['sheet'] == 6 and sb['p1'] and sb['p2'] and sb['p1']['wall'] and sb['p2']['wall']
              and sb['p1']['kind'] == 'sheet' and '뛰어놀았어요' in sb['p1']['trans'] and '춤을 췄어요' in sb['p2']['trans'],
              json.dumps(sb, ensure_ascii=False)[:300])
        await pg.evaluate("() => __museum.ui.close()")
        await pg.wait_for_timeout(250)

        names = [n for n, _ in vid_resp]
        check("양귀비 영상 네트워크 응답 200/206 (poppies.mp4·poppies-1.mp4·poppies-2.mp4)",
              all(s in (200, 206) for _, s in vid_resp) and any('poppies.mp4' == n for n in names)
              and any('poppies-1.mp4' in n for n in names) and any('poppies-2.mp4' in n for n in names), str(vid_resp[:6]))
        check("desktop: 양귀비꽃 living 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
        await b.close()

        # 모바일: 도슨트 라디오에서 이야기 고르기
        b2, pg2, errs2 = await new_page(p, 390, 844, True)
        await pg2.evaluate("() => { if (__museum.friend) { __museum.friend.setEnabled(false); } __museum.setMode('free'); __museum.teleportLocal('topaz', 0, 5.8, 0); }")
        await pg2.wait_for_timeout(2400)
        await pg2.evaluate("() => __museum.lookAtArt('poppies', 4.3)")
        await pg2.wait_for_timeout(900)
        await pg2.evaluate("() => __museum.openArt('poppies')")
        await pg2.wait_for_timeout(900)
        await pg2.evaluate("() => { const sl = document.querySelector('.story-slot'); if (sl) sl.scrollIntoView({ block: 'center' }); }")
        await pg2.wait_for_timeout(300)
        mdoc = await pg2.evaluate("""() => ({ radios: [...document.querySelectorAll('.story-pick input[type=radio]')].map(i => i.value),
          overflow: document.querySelector('.story-pick') ? document.querySelector('.story-pick').scrollWidth > document.querySelector('.modal-body').clientWidth + 1 : null })""")
        check("모바일: 양귀비꽃 도슨트 라디오 — 이야기 2편·가로 넘침 없음",
              'sheet-poppies-1' in mdoc['radios'] and 'sheet-poppies-2' in mdoc['radios'] and mdoc['overflow'] is False, json.dumps(mdoc))
        await shot(pg2, f"museum_{TAG}_mobile_docent_poppies.png")
        await pg2.evaluate("""() => { const i = [...document.querySelectorAll('.story-pick input[type=radio]')].find(x => x.value === 'sheet-poppies-1'); if (i) i.click(); }""")
        await wait_item(pg2, 'story:sheet-poppies-1', 25000)
        mp = await pg2.evaluate(item_info_js('story:sheet-poppies-1'))
        check("모바일: 라디오에서 '양귀비꽃 이야기' 선택 → living/poppies-1.mp4 재생",
              mp['active'] and mp['paused'] is False and mp['src'] == 'living/poppies-1.mp4', json.dumps({k: mp[k] for k in ('active', 'paused', 'src')}))
        await pg2.evaluate("() => __museum.ui.close()")
        await pg2.wait_for_timeout(1000)
        await shot(pg2, f"museum_{TAG}_mobile_wall_poppies_story1.png")
        check("모바일: 양귀비꽃 콘솔 에러 0", len(errs2) == 0, str(errs2[:2]))
        await b2.close()

        ok = sum(1 for r in results if r[1]); tot = len(results)
        print(f"\nSUMMARY: {ok}/{tot}", flush=True)
        for n, o, d in results:
            if not o:
                print("  FAILED:", n, d, flush=True)
        sys.exit(0 if ok == tot else 1)

asyncio.run(main())
