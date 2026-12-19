"""2026-12-19 미술관 검증 — 하단 버튼(이야기 스탬프북·소원보석 수집북) 개편 + 《아테네 학당》 움직이는 그림
   실행: BASE=http://127.0.0.1:8781/index.html python3 _tests/_verify_1219.py
        BASE=https://cc1825.github.io/museum/index.html TAG=live python3 _tests/_verify_1219.py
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
    # 실제 Google Apps Script(시트 '소원'·'이야기')로 검증용 데이터가 전송되지 않게 요청을 가로채 모킹한다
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
    return b, pg, errs


async def click(pg, sel, touch):
    if touch:
        await pg.locator(sel).tap()
    else:
        await pg.locator(sel).click()


HUD_JS = """() => {
  const r = (el) => { const b = el.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),r:Math.round(b.right),b:Math.round(b.bottom)}; };
  const st = document.querySelector('#btn-story'), wi = document.querySelector('#btn-wish');
  const btns = [...document.querySelectorAll('#hud-bottom > button')];
  return {
    vw: innerWidth, vh: innerHeight, bar: r(document.querySelector('#hud-bottom')),
    storyArt: Math.round(st.querySelector('.hc-art').getBoundingClientRect().width),
    wishArt: Math.round(wi.querySelector('.hc-art').getBoundingClientRect().width),
    storyLabel: st.querySelector('.hc-label').textContent, wishLabel: wi.querySelector('.hc-label').textContent,
    storyAria: st.getAttribute('aria-label'), wishAria: wi.getAttribute('aria-label'),
    storyTitle: st.getAttribute('title'), wishTitle: wi.getAttribute('title'),
    storyCount: st.querySelector('.hc-count').textContent, wishCount: wi.querySelector('.hc-count').textContent,
    stampsLit: st.querySelectorAll('.sb-stamp.on').length,
    overflow: document.querySelector('#hud-bottom').getBoundingClientRect().right > innerWidth + 0.5,
    btnsIn: btns.map(el => { const b = el.getBoundingClientRect(); return b.left >= -0.5 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5; }),
    noOverlap: btns.every((el, i) => i === 0 || btns[i-1].getBoundingClientRect().right <= el.getBoundingClientRect().left + 0.5),
  };
}"""


async def part_viewport(p, name, w, h, touch, full_shot=True):
    b, pg, errs = await new_page(p, w, h, touch)
    info = await pg.evaluate(HUD_JS)
    min_art = 44 if w > 768 else (30 if w <= 430 else 36)
    check(f"{name}: 하단 버튼 라벨 = 이야기 스탬프북 / 소원보석 수집북",
          info['storyLabel'] == '이야기 스탬프북' and info['wishLabel'] == '소원보석 수집북',
          f"{info['storyLabel']} / {info['wishLabel']}")
    check(f"{name}: 버튼 aria·title 새 이름 반영",
          '이야기 스탬프북' in info['storyAria'] and '소원보석 수집북' in info['wishAria']
          and '이야기 스탬프북' in info['storyTitle'] and '소원보석 수집북' in info['wishTitle'],
          f"{info['storyAria']} | {info['wishAria']}")
    check(f"{name}: 스탬프 다이어리·보석함 아트 크기({info['storyArt']}px/{info['wishArt']}px)",
          info['storyArt'] >= min_art and info['wishArt'] >= min_art)
    check(f"{name}: 하단 버튼 화면 안·겹침 없음", not info['overflow'] and all(info['btnsIn']) and info['noOverlap'],
          f"bar right={info['bar']['r']} vw={info['vw']}")
    check(f"{name}: 배지 숫자 표시(이야기 {info['storyCount']} · 보석 {info['wishCount']})",
          info['storyCount'].isdigit() and info['wishCount'].isdigit() and info['storyCount'] == '6'
          and info['stampsLit'] == 4, f"counts={info['storyCount']}/{info['wishCount']} lit={info['stampsLit']}")
    clip = {"x": max(0, info['bar']['x'] - 8), "y": max(0, info['bar']['y'] - 12),
            "width": min(w, info['bar']['w'] + 16), "height": info['bar']['h'] + 24}
    await shot(pg, f"museum_{TAG}_{name}_hud_1219.png", clip)
    if full_shot:
        await shot(pg, f"museum_{TAG}_{name}_full_1219.png")

    # ── 이야기 스탬프북 ─────────────────────────────────────
    await click(pg, '#btn-story', touch)
    await pg.wait_for_timeout(600)
    sb = await pg.evaluate("""() => {
      const open = !document.querySelector('#modal').classList.contains('hidden');
      const root = document.querySelector('.storybook');
      const cards = [...document.querySelectorAll('.storybook .story-card')];
      const sCard = cards.find(c => c.dataset.kind === 'sheet' && /아테네 학당 이야기/.test(c.textContent));
      return {
        open, book: !!root, title: document.querySelector('.storybook h2')?.textContent || '',
        cover: !!document.querySelector('.sb-cover'), coverCount: document.querySelector('.sb-cover-count b')?.textContent || '',
        albumStamps: document.querySelectorAll('.storybook .sb-sa').length,
        blanks: document.querySelectorAll('.storybook .sa-blank').length,
        secs: [...document.querySelectorAll('.sb-sec-head h3')].map(x => x.textContent),
        cards: cards.length, sheetCards: cards.filter(c => c.dataset.kind === 'sheet').length,
        stats: [...document.querySelectorAll('.sb-stats span')].map(x => x.textContent.replace(/\\s+/g, ' ').trim()),
        sCard: sCard ? {
          title: sCard.querySelector('.story-head b')?.textContent,
          trans: sCard.querySelector('.story-trans')?.textContent || '',
          tags: [...sCard.querySelectorAll('.sb-tag')].map(x => x.textContent),
          say: !!sCard.querySelector('.sb-say'), go: !!sCard.querySelector('.sb-go'), wall: !!sCard.querySelector('.sb-wall'),
        } : null,
      };
    }""")
    check(f"{name}: 이야기 스탬프북 버튼 → 스탬프북 모달",
          sb['open'] and sb['book'] and '이야기 스탬프북' in sb['title'], json.dumps({k: sb[k] for k in ('open', 'title')}, ensure_ascii=False))
    check(f"{name}: 스탬프 커버·앨범(도장 {sb['albumStamps']}·빈자리 {sb['blanks']})·통계",
          sb['cover'] and sb['albumStamps'] == sb['cards'] and sb['blanks'] >= 3 and sb['coverCount'].isdigit() and len(sb['stats']) == 3,
          f"stamps={sb['albumStamps']} cards={sb['cards']} blanks={sb['blanks']} stats={sb['stats']}")
    check(f"{name}: 두 섹션(은서가 지은 이야기 · 미술관에 올라온 이야기)과 시트 이야기 6개",
          len(sb['secs']) == 2 and sb['sheetCards'] == 6 and sb['cards'] >= 6, json.dumps(sb['secs'], ensure_ascii=False))
    sc = sb['sCard'] or {}
    check(f"{name}: 《아테네 학당 이야기》 카드 — 전사문·태그·들려주기·그림 보러 가기·벽에서 보기",
          bool(sb['sCard']) and '캠프반 어딨어요' in sc.get('trans', '') and sc.get('say') and sc.get('go') and sc.get('wall')
          and any('눈빛의 방' in t for t in sc.get('tags', [])), json.dumps(sc, ensure_ascii=False)[:240])
    await shot(pg, f"museum_{TAG}_{name}_storybook_1219.png")
    # 들려주기 버튼 동작 —— 브라우저 음성(speechSynthesis.speak)에 이야기 문장이 전달되는지
    await pg.evaluate("""() => { window.__spoken = []; try { speechSynthesis.speak = (u) => { window.__spoken.push({ text: u.text, lang: u.lang }); }; } catch (e) {} }""")
    await pg.evaluate("""() => { const b = [...document.querySelectorAll('.sb-card .sb-say')].find(x => x.closest('.sb-card').textContent.includes('아테네 학당')); if (b) b.click(); }""")
    await pg.wait_for_timeout(300)
    say = await pg.evaluate("""() => { const b = [...document.querySelectorAll('.sb-card .sb-say')].find(x => x.closest('.sb-card').textContent.includes('아테네 학당')); return { text: b?.textContent || '', pressed: b?.getAttribute('aria-pressed') || null, disabled: !!b?.disabled, spoken: window.__spoken || [] }; }""")
    spoken_txt = ' '.join(s.get('text', '') for s in say['spoken'])
    check(f"{name}: 이야기 '들려주기' → 음성으로 이야기 낭독",
          ('중단' in say['text'] and len(say['spoken']) > 0 and any(s.get('lang') == 'ko-KR' for s in say['spoken'])
           and any(('아테네 학당' in s.get('text', '') or '캠프반' in s.get('text', '')) for s in say['spoken']))
          or say['disabled'],
          json.dumps(say, ensure_ascii=False)[:200])
    await pg.evaluate("""() => { try { speechSynthesis.cancel(); } catch (e) {} const b = document.querySelector('.sb-say.on'); if (b) b.click(); }""")
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(250)

    # ── 소원보석 수집북 ─────────────────────────────────────
    zone0 = await pg.evaluate("() => __museum.zone")
    await click(pg, '#btn-wish', touch)
    await pg.wait_for_timeout(600)
    gb = await pg.evaluate("""() => {
      const open = !document.querySelector('#modal').classList.contains('hidden');
      const root = document.querySelector('.gembook');
      const halls = [...document.querySelectorAll('.gembook .gb-hall')];
      const chips = [...document.querySelectorAll('.gembook .gb-chip')].map(x => x.textContent.replace(/\\s+/g, ' ').trim());
      const hint = document.querySelector('.gembook .gb-hint-btn');
      return {
        open, book: !!root, title: document.querySelector('.gembook h2')?.textContent || '',
        zone: __museum.zone, halls: halls.length, arts: document.querySelectorAll('.gembook .gb-art').length,
        hints: document.querySelectorAll('.gembook .gb-hint-btn').length, dots: document.querySelectorAll('.gembook .gb-dot').length,
        chips, hero: document.querySelector('.gb-hero-count')?.textContent || '',
        totals: [...document.querySelectorAll('.gb-totals span')].map(x => x.textContent.replace(/\\s+/g, ' ').trim()),
        hallNames: halls.map(h => h.querySelector('.gb-hall-title b')?.textContent || ''),
        rooms: [...document.querySelectorAll('.gembook .gb-room-head b')].map(x => x.textContent),
        hintText: hint ? hint.parentElement.querySelector('.gb-hint')?.textContent || '' : '',
        gardenBtn: !!document.querySelector('.gembook .gb-garden'),
        goBtns: document.querySelectorAll('.gembook .gb-go').length,
      };
    }""")
    check(f"{name}: 소원보석 수집북 클릭 → 정원 미이동(zone={gb['zone']})·수집북 모달",
          gb['open'] and gb['book'] and '소원보석 수집북' in gb['title'] and gb['zone'] == zone0 and zone0 == 'rotunda',
          json.dumps({k: gb[k] for k in ('open', 'title', 'zone')}, ensure_ascii=False))
    check(f"{name}: 5관 50점 수집 현황(관 {gb['halls']}·작품 {gb['arts']}·보석 자리 {gb['dots']}·힌트 {gb['hints']}·보러 가기 {gb['goBtns']})",
          gb['halls'] == 5 and gb['arts'] == 50 and gb['dots'] == 50 and gb['hints'] == 50 and gb['goBtns'] == 50
          and gb['gardenBtn'] and len(gb['chips']) == 5 and len(gb['rooms']) == 10,
          f"halls={gb['halls']} arts={gb['arts']} rooms={len(gb['rooms'])}")
    check(f"{name}: 관별 이름·방 안내(앞방+뒷방 10개 방)", '사파이어' in ' '.join(gb['hallNames']) and '토파즈' in ' '.join(gb['hallNames'])
          and any('눈빛의 방' in r for r in gb['rooms']) and any('아이와 동물 친구들의 방' in r for r in gb['rooms'])
          and any('꽃 온실' in r for r in gb['rooms']),
          json.dumps(gb['hallNames'], ensure_ascii=False)[:220])
    # 힌트 펼치기
    await pg.evaluate("() => document.querySelector('.gembook .gb-hint-btn').click()")
    await pg.wait_for_timeout(200)
    hint = await pg.evaluate("""() => { const b = document.querySelector('.gembook .gb-hint-btn'); const h = b.parentElement.querySelector('.gb-hint'); return { hidden: h.hidden, text: h.textContent, expanded: b.getAttribute('aria-expanded'), label: b.textContent }; }""")
    check(f"{name}: 못 모은 보석 '힌트 보기' 펼침", hint['hidden'] is False and hint['expanded'] == 'true' and len(hint['text']) > 3 and '힌트 숨기기' in hint['label'],
          json.dumps(hint, ensure_ascii=False)[:160])
    await shot(pg, f"museum_{TAG}_{name}_gembook_1219.png")

    # 보석 3개 모은 상태(사파이어 아테네 학당 · 에메랄드 큰 파도 · 자수정 춤) + 내가 남긴 이야기 1개
    await pg.evaluate("""() => {
      const P = __museum.progress;
      ['school-of-athens', 'great-wave', 'dance'].forEach(id => P.solve(id));
      P.addStory({ artId: 'school-of-athens', title: '입학식에서 길 안내한 이야기', memo: '은서가 지어 본 캠프반 찾기 이야기', transcript: '캠프반이 어디 있는지 물어보고 같이 찾아갔다', audio: null });
      __museum.ui.close(); __museum.ui.updateHud();
    }""")
    await pg.wait_for_timeout(300)
    hud2 = await pg.evaluate(HUD_JS)
    check(f"{name}: 보석 3개 획득 후 배지·도장(이야기 {hud2['storyCount']} · 보석 {hud2['wishCount']})",
          hud2['storyCount'] == '7' and hud2['wishCount'] == '3' and hud2['stampsLit'] == 4,
          f"{hud2['storyCount']}/{hud2['wishCount']}")
    await click(pg, '#btn-wish', touch)
    await pg.wait_for_timeout(500)
    gb2 = await pg.evaluate("""() => ({
      got: document.querySelectorAll('.gembook .gb-art.got').length,
      lit: document.querySelectorAll('.gembook .gb-gem:not(.off)').length,
      dotsOn: document.querySelectorAll('.gembook .gb-dot.on').length,
      hero: document.querySelector('.gb-hero-count')?.textContent || '',
      gotTitles: [...document.querySelectorAll('.gembook .gb-art.got > .gb-art-main > b')].map(x => x.textContent),
      totals: [...document.querySelectorAll('.gb-totals span')].map(x => x.textContent.replace(/\\s+/g, ' ').trim()),
      chips: [...document.querySelectorAll('.gembook .gb-chip')].map(x => x.textContent.replace(/\\s+/g, ' ').trim()),
    })""")
    check(f"{name}: 모은 색색깔 젬 표시(획득 3점·젬 {gb2['lit']}개·도트 3/10)",
          gb2['got'] == 3 and gb2['dotsOn'] == 3 and gb2['lit'] >= 5 and gb2['hero'].replace(' ', '') == '3/50'
          and '아테네 학당' in gb2['gotTitles'], json.dumps(gb2, ensure_ascii=False)[:260])
    check(f"{name}: 수집북 합계·관별 카운트(던질 수 있는 보석 3개·관별 1/10)",
          any('모은 보석 3개' in t for t in gb2['totals']) and any('던질 수 있는 보석 3개' in t for t in gb2['totals'])
          and any(c.startswith('사파이어1/10') for c in gb2['chips']) and any(c.startswith('에메랄드1/10') for c in gb2['chips'])
          and any(c.startswith('자수정1/10') for c in gb2['chips']),
          json.dumps(gb2['totals'] + gb2['chips'], ensure_ascii=False))
    await shot(pg, f"museum_{TAG}_{name}_gembook_collected_1219.png")

    # 스탬프북 다시 열기(내가 남긴 이야기 + 시트 이야기 4)
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(200)
    await click(pg, '#btn-story', touch)
    await pg.wait_for_timeout(500)
    sb2 = await pg.evaluate("""() => ({
      cards: document.querySelectorAll('.storybook .story-card').length,
      local: document.querySelectorAll('.storybook .story-card[data-kind=local]').length,
      sheet: document.querySelectorAll('.storybook .story-card[data-kind=sheet]').length,
      del: document.querySelectorAll('.storybook .story-card[data-kind=local] .story-del').length,
      album: document.querySelectorAll('.storybook .sb-sa').length,
      cover: document.querySelector('.sb-cover-count b')?.textContent,
      localTitle: document.querySelector('.storybook .story-card[data-kind=local] .story-head b')?.textContent || '',
    })""")
    check(f"{name}: 내가 남긴 이야기 카드 + 앨범 도장 7개",
          sb2['local'] == 1 and sb2['sheet'] == 6 and sb2['cards'] == 7 and sb2['album'] == 7 and sb2['del'] == 1
          and sb2['cover'] == '7' and '입학식' in sb2['localTitle'], json.dumps(sb2, ensure_ascii=False))
    await shot(pg, f"museum_{TAG}_{name}_storybook_collected_1219.png")
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(200)

    # 수집북 '보러 가기' → 그림 앞으로 이동(모달 닫힘)
    await click(pg, '#btn-wish', touch)
    await pg.wait_for_timeout(400)
    await pg.evaluate("() => { const b = [...document.querySelectorAll('.gembook .gb-go')].find(x => x.dataset.art === 'school-of-athens'); if (b) b.click(); }")
    await pg.wait_for_timeout(500)
    go = await pg.evaluate("() => ({ modal: !document.querySelector('#modal').classList.contains('hidden'), toast: document.querySelector('#toast').textContent, zone: __museum.zone })")
    check(f"{name}: 수집북 '보러 가기 →' → 모달 닫힘·그림으로 이동 안내", not go['modal'] and '아테네 학당' in go['toast'], json.dumps(go, ensure_ascii=False))
    await pg.wait_for_timeout(300)

    # 수집북 '정원으로 가기' → 정원 이동
    await pg.evaluate("() => __museum.teleportLocal('rotunda', 0, 5.2, 0)")
    await pg.wait_for_timeout(400)
    await click(pg, '#btn-wish', touch)
    await pg.wait_for_timeout(400)
    await pg.evaluate("() => document.querySelector('.gembook .gb-garden')?.click()")
    await pg.wait_for_timeout(900)
    gz = await pg.evaluate("() => ({ zone: __museum.zone, modal: !document.querySelector('#modal').classList.contains('hidden') })")
    check(f"{name}: 수집북 안 '정원으로 가기' 버튼 → 정원 이동", gz['zone'] == 'garden' and not gz['modal'], json.dumps(gz))

    check(f"{name}: 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


async def part_docent_living(p):
    name = "desktop"
    b, pg, errs = await new_page(p, 1280, 800, False)
    vid_resp = []
    pg.on("response", lambda r: vid_resp.append((r.url, r.status)) if 'school-of-athens.mp4' in r.url else None)
    await pg.evaluate("() => __museum.setMode('free')")
    await pg.evaluate("() => __museum.teleportLocal('sapphire', 0, 5.8, 0)")
    await pg.wait_for_timeout(2600)
    await pg.evaluate("() => __museum.lookAtArt('school-of-athens', 4.3)")
    await pg.wait_for_timeout(1200)
    try:
        await pg.wait_for_function("""() => { const it = [...__museum.livingFx.items.entries()].find(([k]) => k === 'art:school-of-athens'); return it && it[1].active && it[1].video.readyState >= 2 && !it[1].video.paused; }""", timeout=20000)
    except Exception as e:
        print('  wait readyState:', str(e)[:80], flush=True)
    await pg.wait_for_timeout(600)
    wall = await pg.evaluate("""() => {
      const lf = __museum.livingFx;
      const it = [...lf.items.entries()].find(([k]) => k === 'art:school-of-athens');
      const fr = __museum.deps.interactiveArt.find(e => e.artId === 'school-of-athens');
      const ud = fr ? fr.frame.userData : {};
      const v = it ? it[1].video : null;
      return {
        key: it ? it[0] : null, active: it ? it[1].active : false, paused: v ? v.paused : null,
        rs: v ? v.readyState : null, duration: v ? v.duration : null, src: it ? it[1].src : null,
        t0: v ? v.currentTime : null,
        livingActive: !!ud.livingActive, livingStory: ud.livingStory || null,
        videoTex: !!(ud.planeMat && ud.planeMat.map && ud.planeMat.map.isVideoTexture),
        files: [...lf.fileSet], stories: lf.stories.map(s => ({ id: s.id, art: s.art, title: s.title, video: s.video })),
      };
    }""")
    await pg.wait_for_timeout(900)
    t1 = await pg.evaluate("""() => { const it = [...__museum.livingFx.items.entries()].find(([k]) => k === 'art:school-of-athens'); return it ? it[1].video.currentTime : null; }""")
    ok_wall = (wall['key'] == 'art:school-of-athens' and wall['active'] and wall['paused'] is False and wall['rs'] >= 2
               and abs((wall['duration'] or 0) - 8.0) < 0.3 and wall['src'] == 'living/school-of-athens.mp4'
               and wall['livingActive'] and wall['videoTex'] and 'school-of-athens.mp4' in str(wall['livingStory'])
               and t1 is not None and wall['t0'] is not None and t1 != wall['t0'])
    check("desktop: 《아테네 학당》 벽면 액자에서 living/school-of-athens.mp4 로드·재생", ok_wall,
          json.dumps({k: wall[k] for k in ('key', 'active', 'paused', 'rs', 'duration', 'src', 'livingActive')}, ensure_ascii=False))
    check("desktop: living/manifest.json에 school-of-athens 등록(파일·이야기)",
          'school-of-athens' in wall['files'] and any(s['id'] == 'sheet-school-of-athens' and s['video'] == 'living/school-of-athens.mp4' and s['art'] == 'school-of-athens' for s in wall['stories']),
          json.dumps(wall['stories'], ensure_ascii=False)[:260])
    await shot(pg, f"museum_{TAG}_desktop_wall_school_1219.png")

    # 도슨트 열기 → 이야기 라디오 → 벽 액자에서 그 이야기 영상 재생
    await pg.evaluate("() => __museum.openArt('school-of-athens')")
    await pg.wait_for_timeout(900)
    doc = await pg.evaluate("""() => {
      const items = [...document.querySelectorAll('.story-pick .sp-item')].map(el => el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 90));
      const radios = [...document.querySelectorAll('.story-pick input[type=radio]')].map(i => ({ v: i.value, checked: i.checked }));
      return { open: !document.querySelector('#modal').classList.contains('hidden'), docent: !!document.querySelector('.docent'),
        title: document.querySelector('.docent h2')?.textContent || '', items, radios };
    }""")
    check("desktop: 《아테네 학당》 도슨트 열림 + '이 작품에 저장한 이야기'에 아테네 학당 이야기",
          doc['open'] and doc['docent'] and doc['title'] == '아테네 학당' and len(doc['items']) >= 2
          and any(r['v'] == 'sheet-school-of-athens' for r in doc['radios']) and any('아테네 학당 이야기' in it for it in doc['items']),
          json.dumps(doc['items'], ensure_ascii=False)[:260])
    await pg.evaluate("() => { const sl = document.querySelector('.story-slot'); if (sl) sl.scrollIntoView({ block: 'center' }); }")
    await pg.wait_for_timeout(300)
    await shot(pg, f"museum_{TAG}_desktop_docent_school_1219.png")
    await pg.evaluate("""() => { const i = [...document.querySelectorAll('.story-pick input[type=radio]')].find(x => x.value === 'sheet-school-of-athens'); if (i) i.click(); }""")
    await pg.wait_for_timeout(2500)
    liv = await pg.evaluate("""() => {
      const lf = __museum.livingFx;
      const items = [...lf.items.entries()].map(([k, v]) => ({ k, active: v.active, paused: v.video.paused, rs: v.video.readyState, src: v.src }));
      const fr = __museum.deps.interactiveArt.find(e => e.artId === 'school-of-athens');
      const ud = fr ? fr.frame.userData : {};
      return { sel: Object.fromEntries(lf.selected), items, activeKeys: items.filter(i => i.active).map(i => i.k),
        livingStory: ud.livingStory || null, videoTex: !!(ud.planeMat && ud.planeMat.map && ud.planeMat.map.isVideoTexture) };
    }""")
    ok_sel = (liv['sel'].get('school-of-athens') == 'sheet-school-of-athens'
              and any(i['k'] == 'story:sheet-school-of-athens' and i['active'] and not i['paused'] and i['src'] == 'living/school-of-athens.mp4' for i in liv['items'])
              and 'school-of-athens.mp4' in str(liv['livingStory']) and liv['videoTex'])
    check("desktop: 라디오에서 '아테네 학당 이야기' 선택 → 벽 액자 영상 재생", ok_sel, json.dumps(liv, ensure_ascii=False)[:280])
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(1100)
    await shot(pg, f"museum_{TAG}_desktop_wall_school_story_1219.png")
    check("desktop: school-of-athens.mp4 네트워크 200/206 응답", len(vid_resp) > 0 and all(s in (200, 206) for _, s in vid_resp), str(vid_resp[:3]))
    check("desktop: 도슨트·living 검증 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


async def main():
    async with async_playwright() as p:
        only = os.environ.get("ONLY", "")
        view = os.environ.get("VIEW", "")
        if only != "docent":
            if not view or view == "desktop":
                await part_viewport(p, "desktop", 1280, 800, False)
            if not view or view == "tablet":
                await part_viewport(p, "tablet", 1024, 768, True, full_shot=False)
            if not view or view == "mobile":
                await part_viewport(p, "mobile", 390, 844, True)
        if only != "ui":
            await part_docent_living(p)
    ok = sum(1 for r in results if r[1]); tot = len(results)
    print(f"\nSUMMARY: {ok}/{tot}", flush=True)
    for n, o, d in results:
        if not o:
            print("  FAILED:", n, d, flush=True)
    sys.exit(0 if ok == tot else 1)

asyncio.run(main())
