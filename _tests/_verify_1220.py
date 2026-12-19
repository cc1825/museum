"""2026-12-20 미술관 검증 — 소원 내역(수집북) · 비둘기 조형/모션 · 별빛 친구 정교화 · 은서 사진 얼굴/중단발
   실행: BASE=http://127.0.0.1:8781/index.html python3 _tests/_verify_1220.py
        BASE=https://cc1825.github.io/museum/index.html TAG=live python3 _tests/_verify_1220.py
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
            await pg.wait_for_timeout(350)
            await pg.screenshot(path=path, clip=clip, timeout=60000)
            return path
        except Exception as e:
            print("  retry shot", name, str(e)[:70], flush=True)
            await pg.wait_for_timeout(1200)
    print("  SHOT FAILED", name, flush=True)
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
    await pg.wait_for_timeout(1200)
    return b, pg, errs


def frames_js(body, n=26):
    """브라우저 안에서 n 프레임 동안 body(w, i, out) 를 샘플링한다."""
    return """() => new Promise((res) => {
      const out = { rows: [] };
      let i = 0;
      const tick = () => {
        try { %s } catch (e) { out.err = String(e); }
        if (++i >= %d) res(out); else requestAnimationFrame(tick);
      };
      tick();
    })""" % (body, n)


PIGEON_STRUCT_JS = """() => {
  const F = __museum.fountain;
  return {
    n: F.walkers.length,
    variants: F.walkers.map(w => w.variant),
    parts: F.walkers.map(w => ({
      head: !!w.parts.headG, wings: w.parts.wings.length, fan: w.parts.wings.every(g => !!g.wing && !!g.fan),
      legs: w.parts.legs.length, tail: w.parts.tail.children.length, pivot: !!w.parts.bodyPivot,
      meshes: (() => { let c = 0; w.g.traverse(o => { if (o.isMesh) c++; }); return c; })(),
      sc: +w.sc.toFixed(2), hasBeak: (() => { let c = 0; w.parts.headG.traverse(o => { if (o.isMesh) c++; }); return c; })()
    })),
    doveScale: +F.dove.scale.x.toFixed(2),
    doveMeshes: (() => { let c = 0; F.dove.traverse(o => { if (o.isMesh) c++; }); return c; })()
  };
}"""


async def part_friend(p):
    name = "desktop"
    b, pg, errs = await new_page(p, 1440, 900)
    await pg.evaluate("() => window.addEventListener('webglcontextlost', () => { console.error('WEBGL_CONTEXT_LOST'); })")
    # ── ③ 별빛 친구 정교화 ────────────────────────────────
    st = await pg.evaluate("""() => {
      const f = __museum.friend;
      let meshes = 0; f.model.traverse(o => { if (o.isMesh) meshes++; });
      const r = f.screenRect;
      return { meshes, tail: f.tail.length, wings: f.wings.length, hasHead: !!f.head, hasFluke: !!f.fluke,
        outer: f.wings.every(w => !!w.outer && !!w.tilt), rect: r, vw: innerWidth, vh: innerHeight };
    }""")
    check(f"별빛 친구 새 모델 구조(메시 {st['meshes']}개·꼬리 {st['tail']}절·날개 {st['wings']}단·머리·지느러미)",
          st['meshes'] >= 90 and st['tail'] == 9 and st['wings'] == 2 and st['hasHead'] and st['hasFluke'] and st['outer'],
          json.dumps({k: st[k] for k in ('meshes', 'tail', 'wings', 'hasHead', 'hasFluke', 'outer')}))
    check(f"별빛 친구 화면 안 표시(rect {st['rect']['w']}x{st['rect']['h']})",
          st['rect']['w'] > 40 and st['rect']['h'] > 30 and st['rect']['left'] >= -5 and st['rect']['right'] <= st['vw'] + 5,
          json.dumps(st['rect']))
    # 2026-12-20 슬림화: 머리 폭/높이 비율과 몸통 폭(모델 단위 · 전 0.74/0.70), 등 높이(탑승 좌석 계약 유지)
    slim = await pg.evaluate("""() => {
      const f = __museum.friend, V = f.root.position.constructor;
      f.model.updateMatrixWorld(true); f.head.updateMatrix();
      const box = (items) => { let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        items.forEach(([o, M]) => { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox;
          for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
            const v = new V(x, y, z).applyMatrix4(M);
            mn = [Math.min(mn[0], v.x), Math.min(mn[1], v.y), Math.min(mn[2], v.z)];
            mx = [Math.max(mx[0], v.x), Math.max(mx[1], v.y), Math.max(mx[2], v.z)]; } });
        return { w: mx[0] - mn[0], h: mx[1] - mn[1], d: mx[2] - mn[2], top: mx[1] };
      };
      const headItems = [];
      f.head.traverse((o) => { if (o.isMesh && o.geometry) { o.updateMatrix(); headItems.push([o, f.head.matrix.clone().multiply(o.matrix)]); } });
      const bodyItems = (f.body || []).map(o => { o.updateMatrix(); return [o, o.matrix.clone()]; });
      const hb = box(headItems), bb = box(bodyItems);
      return { headW: +hb.w.toFixed(3), headH: +hb.h.toFixed(3), headRatio: +(hb.w / hb.h).toFixed(2),
        bodyW: +bb.w.toFixed(3), bodyH: +bb.h.toFixed(3), bodyTop: +bb.top.toFixed(3), bodyN: (f.body || []).length };
    }""")
    print("  slim:", json.dumps(slim), flush=True)
    check(f"별빛 친구 슬림화 — 머리 폭 {slim['headW']}·높이 {slim['headH']} (비 {slim['headRatio']}) · 몸통 폭 {slim['bodyW']} (전 0.70)",
          slim['headRatio'] <= 0.92 and slim['headW'] <= 0.60 and slim['bodyW'] <= 0.56 and slim['bodyN'] == 3, json.dumps(slim))
    # 날개 팔랑임·꼬리 살랑임
    anim = await pg.evaluate("""() => new Promise((res) => {
      const f = __museum.friend, out = { flap: [], tail: [], head: [] }; let i = 0;
      const tick = () => {
        out.flap.push(+f.wings[0].flap.rotation.z.toFixed(3));
        out.tail.push(+f.tail[4].rotation.y.toFixed(3));
        out.head.push(+f.head.rotation.y.toFixed(3));
        if (++i >= 14) res(out); else requestAnimationFrame(tick);
      }; tick();
    })""")
    check("별빛 친구 날개 팔랑임·마디 꼬리 살랑임·고개 움직임",
          (max(anim['flap']) - min(anim['flap'])) > 0.04 and (max(anim['tail']) - min(anim['tail'])) > 0.02,
          f"flap {min(anim['flap'])}~{max(anim['flap'])} tail {min(anim['tail'])}~{max(anim['tail'])}")
    # 클로즈업 스크린샷 (친구 화면 사각형 주변)
    rr = st['rect']
    clip = {"x": max(0, rr['left'] - 36), "y": max(0, rr['top'] - 36), "width": rr['w'] + 72, "height": rr['h'] + 72}
    await shot(pg, f"museum_{TAG}_{name}_friend_closeup.png", clip)
    await shot(pg, f"museum_{TAG}_{name}_home_wide.png")
    # 탑승 비행
    await pg.evaluate("() => __museum.fly()")
    try:
        await pg.wait_for_function("() => __museum.friend.mounted && __museum.flight.state.mode === 'fly' && __museum.avatar.root.scale.x > 0", timeout=30000)
        await pg.wait_for_timeout(400)
    except Exception as e:
        print("  wait fly:", str(e)[:80], flush=True)
    fl = await pg.evaluate("""() => { const f = __museum.friend, fl = __museum.flight, a = __museum.avatar;
      const backTopWorld = f.root.position.y + (f.backTop || 0.40) * f.model.scale.x;
      const hipWorld = a.root.position.y + a.hipY;
      return { mounted: f.mounted, scale: +f.model.scale.x.toFixed(2), alt: +fl.alt.toFixed(2), mode: fl.state.mode,
        avatarY: +(a.root.position.y).toFixed(2), pose: a.pose.gait != null, seam: +(fl.alt - f.root.position.y).toFixed(2),
        backTop: +backTopWorld.toFixed(2), hip: +hipWorld.toFixed(2), seatGap: +(hipWorld - backTopWorld).toFixed(2) }; }""")
    check(f"별빛 타기 탑승 — 탈것 크기·고도({fl['scale']}× · {fl['alt']}m)·은서 등에 착석(엉덩이-등 간격 {fl['seatGap']}m)",
          fl['mounted'] and fl['scale'] >= 0.95 and fl['alt'] >= 2.2 and abs(fl['seam']) < 0.35 and abs(fl['seatGap']) < 0.12, json.dumps(fl))
    await shot(pg, f"museum_{TAG}_{name}_friend_mounted.png")
    await pg.evaluate("() => __museum.land()")
    try:
        await pg.wait_for_function("() => !__museum.friend.mounted && __museum.flight.state.mode === 'off'", timeout=20000)
    except Exception as e:
        print("  wait land:", str(e)[:80], flush=True)
    ld = await pg.evaluate("() => ({ mounted: __museum.friend.mounted, scale: +__museum.friend.model.scale.x.toFixed(2), alt: __museum.flight.alt })")
    check("별빛 친구 하차 → 도슨트 자리 복귀", (not ld['mounted']) and ld['scale'] < 0.4 and ld['alt'] == 0, json.dumps(ld))

    check(f"{name}: 별빛 친구 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


async def part_wishes(p):
    name = "desktop"
    b, pg, errs = await new_page(p, 1440, 900)
    await pg.evaluate("() => { if (__museum.friend) __museum.friend.setEnabled(false); }")
    # ── ① 소원보석 수집북 — 내가 빈 소원 내역 ────────────────
    await pg.locator('#btn-wish').click()
    await pg.wait_for_function("() => document.querySelector('.gembook')?.dataset.wishesLoaded === '1'", timeout=10000)
    await pg.wait_for_timeout(400)
    gb = await pg.evaluate("""() => {
      const cards = [...document.querySelectorAll('.gembook .gb-wishes .gw-card')];
      const txt = (el) => (el?.textContent || '').replace(/\\s+/g, ' ').trim();
      return {
        sec: !!document.querySelector('.gembook .gb-wishes'),
        title: document.querySelector('.gembook .gw-title h3')?.textContent || '',
        sum: txt(document.querySelector('.gembook .gw-sum')),
        n: cards.length,
        cards: cards.map(c => ({ src: c.dataset.source, no: txt(c.querySelector('.gw-no')), text: txt(c.querySelector('.gw-text')),
          meta: txt(c.querySelector('.gw-meta')), gems: txt(c.querySelector('.gw-gems')), hasGem: !!c.querySelector('.gw-gems svg.gb-gem') })),
        wishlogInGem: !!document.querySelector('.gembook .wish-log'),
        modalOpen: !document.querySelector('#modal').classList.contains('hidden'),
        zone: __museum.zone
      };
    }""")
    check("소원보석 수집북 안 '내가 빈 소원 내역' 섹션",
          gb['sec'] and gb['title'] == '내가 빈 소원 내역' and gb['modalOpen'] and gb['zone'] == 'rotunda',
          f"title={gb['title']} n={gb['n']} zone={gb['zone']}")
    check(f"시트 '소원' 탭 기록 6개 — 날짜·소원 문구·던진 보석 수 최신순({gb['sum']})",
          gb['n'] == 6 and gb['sum'] == '소원 6번 · 바친 보석 45개'
          and '도마뱀' in gb['cards'][0]['text'] and '2026.12.18 18:02' in gb['cards'][0]['meta'] and '5' in gb['cards'][0]['gems']
          and gb['cards'][0]['src'] == 'sheet' and gb['cards'][0]['no'] == '6'
          and all(c['hasGem'] and c['text'] and c['meta'] for c in gb['cards'])
          and '두번째 소원 테스트' in gb['cards'][-1]['text'] and gb['cards'][-1]['no'] == '1',
          json.dumps(gb['cards'][:2] + gb['cards'][-1:], ensure_ascii=False)[:300])
    await shot(pg, f"museum_{TAG}_{name}_gembook_wishes.png")
    # 2026-12-20: 소원 내역이 수집북 맨 아래(5대 관 목록 아래)·푸터 위에 있는지 + 스크롤
    pos = await pg.evaluate("""() => {
      const mbody = document.querySelector('#modal .modal-body');
      const halls = [...document.querySelectorAll('.gembook .gb-hall')];
      const hall = halls[halls.length - 1];
      const w = document.querySelector('.gembook .gb-wishes'), foot = document.querySelector('.gembook .gb-foot');
      const list = document.querySelector('.gembook .gw-list');
      const r = (e) => e.getBoundingClientRect();
      return { halls: halls.length, afterLastHall: !!(hall.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING),
        beforeFoot: !!(w.compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING),
        hallBottom: Math.round(r(hall).bottom), wishesTop: Math.round(r(w).top), wishesBottom: Math.round(r(w).bottom), footTop: Math.round(r(foot).top),
        bodyScrollH: mbody.scrollHeight, bodyClientH: mbody.clientHeight, bodyOverflow: getComputedStyle(mbody).overflowY,
        listMaxH: getComputedStyle(list).maxHeight, listOverflow: getComputedStyle(list).overflowY };
    }""")
    check(f"소원 내역이 수집북 맨 밑 — 5대 관 목록 {pos['halls']}개 아래·푸터 위",
          pos['halls'] == 5 and pos['afterLastHall'] and pos['beforeFoot'] and pos['hallBottom'] <= pos['wishesTop'] and pos['wishesBottom'] <= pos['footTop'],
          json.dumps(pos))
    check(f"수집북 모달 스크롤(본문 {pos['bodyClientH']}<{pos['bodyScrollH']} · 목록 max-height {pos['listMaxH']}/{pos['listOverflow']})",
          pos['bodyOverflow'] in ('auto', 'scroll') and pos['bodyScrollH'] > pos['bodyClientH'] and pos['listMaxH'] != 'none' and pos['listOverflow'] in ('auto', 'scroll'), json.dumps(pos))
    await pg.evaluate("() => { const b = document.querySelector('#modal .modal-body'); b.scrollTop = b.scrollHeight; }")
    await pg.wait_for_timeout(400)
    await shot(pg, f"museum_{TAG}_{name}_gembook_wishes_bottom.png")
    # 로컬 소원 합치기 + 같은 id 중복 제거 (시트로 POST 되지 않게 상태에 직접 추가)
    await pg.evaluate("""() => {
      const P = __museum.progress;
      P.state.wishes.push({ id: 'wmxstklzc', text: '실제로 우리 집에 도마뱀 아니면 고양이를 키우면 좋겠다!', gems: 5, ts: Date.now() });
      P.state.wishes.push({ id: 'wlocal1', text: '가족이 매일 건강하고 웃으며 지내게 해 주세요', gems: 8, ts: Date.now() + 2000 });
      __museum.ui.close(); __museum.ui.showGemBook();
    }""")
    await pg.wait_for_timeout(500)
    gb2 = await pg.evaluate("""() => {
      const cards = [...document.querySelectorAll('.gembook .gw-card')];
      const txt = (el) => (el?.textContent || '').replace(/\\s+/g, ' ').trim();
      return { n: cards.length, sum: txt(document.querySelector('.gw-sum')),
        first: { text: txt(cards[0]?.querySelector('.gw-text')), meta: txt(cards[0]?.querySelector('.gw-meta')), src: cards[0]?.dataset.source, gems: txt(cards[0]?.querySelector('.gw-gems')) },
        tags: cards.map(c => txt(c.querySelector('.gw-tag'))), dup: cards.filter(c => txt(c.querySelector('.gw-text')).includes('도마뱀')).length };
    }""")
    check("기기에서 빈 소원 합쳐 보기 — 최신 맨 위·'이 기기' 표시·시트와 같은 id 중복 0",
          gb2['n'] == 7 and gb2['dup'] == 1 and '이 기기' in gb2['first']['meta'] and '건강' in gb2['first']['text']
          and '8' in gb2['first']['gems'] and gb2['sum'] == '소원 7번 · 바친 보석 53개',
          json.dumps(gb2, ensure_ascii=False)[:300])
    await shot(pg, f"museum_{TAG}_{name}_gembook_wishes_local.png")
    # 소원이 많이 쌓였을 때: 목록 내부 스크롤(max-height 336px)로 편하게 내려서 볼 수 있다
    await pg.evaluate("""() => {
      const P = __museum.progress;
      for (let i = 0; i < 14; i++) P.state.wishes.push({ id: 'wscroll' + i, text: '쌓인 소원 ' + (i + 1) + ' — 가족이 매일 건강하고 웃으며 지내게 해 주세요', gems: 5 + (i % 5), ts: Date.now() - (i + 1) * 60000 });
      __museum.ui.close(); __museum.ui.showGemBook();
    }""")
    await pg.wait_for_timeout(500)
    sc = await pg.evaluate("""() => {
      const mbody = document.querySelector('#modal .modal-body'); const l = document.querySelector('.gembook .gw-list');
      mbody.scrollTop = mbody.scrollHeight;
      const lr = l.getBoundingClientRect(), mr = mbody.getBoundingClientRect();
      return { n: l.children.length, scrollH: l.scrollHeight, clientH: l.clientHeight, canScroll: l.scrollHeight > l.clientHeight + 4,
        inView: lr.top < mr.bottom && lr.bottom > mr.top };
    }""")
    await pg.wait_for_timeout(300)
    await pg.evaluate("() => { const l = document.querySelector('.gembook .gw-list'); l.scrollTop = l.scrollHeight; }")
    await pg.wait_for_timeout(300)
    await shot(pg, f"museum_{TAG}_{name}_gembook_wishes_scroll.png")
    check(f"소원이 쌓여도 스크롤로 보기 — 목록 {sc['n']}개·내부 스크롤 {sc['clientH']}/{sc['scrollH']}px",
          sc['n'] == 21 and sc['canScroll'] and sc['inView'], json.dumps(sc))
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(200)
    # 이야기 스탬프북에는 소원 내역이 없어야 한다
    await pg.locator('#btn-story').click()
    await pg.wait_for_timeout(700)
    sb = await pg.evaluate("""() => ({
      open: !!document.querySelector('.storybook'),
      wishLog: document.querySelectorAll('.storybook .wish-log').length,
      hasWishLog: document.body.textContent.includes('빌었던 소원'),
      slot: document.querySelector('.storybook .slot')?.textContent || '',
      cards: document.querySelectorAll('.storybook .story-card').length,
      secs: [...document.querySelectorAll('.sb-sec-head h3')].map(x => x.textContent)
    })""")
    check("이야기 스탬프북에서는 소원 내역 제거(이야기만) · 수집북 안내 문구",
          sb['open'] and sb['wishLog'] == 0 and not sb['hasWishLog'] and len(sb['secs']) == 2 and sb['cards'] >= 4
          and '소원보석 수집북' in sb['slot'],
          json.dumps(sb, ensure_ascii=False)[:260])
    await shot(pg, f"museum_{TAG}_{name}_storybook.png")
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(200)

    check(f"{name}: 소원내역·스탬프북 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


async def part_pigeons(p):
    name = "desktop"
    b, pg, errs = await new_page(p, 1440, 900)
    await pg.evaluate("() => window.addEventListener('webglcontextlost', () => { console.error('WEBGL_CONTEXT_LOST'); })")
    # ── ② 정원 비둘기 조형 & 모션 ─────────────────────────────
    await pg.evaluate("() => { __museum.friend.setEnabled(false); __museum.teleportLocal('garden', 0, 4.6, 0); }")
    await pg.wait_for_timeout(900)
    ps = await pg.evaluate(PIGEON_STRUCT_JS)
    check(f"비둘기 5마리 조형 — 머리·부리·날개(2겹)·부채꼬리·두 다리(메시 {min(x['meshes'] for x in ps['parts'])}~{max(x['meshes'] for x in ps['parts'])}개)",
          ps['n'] == 5 and set(ps['variants']) == {0, 1, 2} and all(
              x['head'] and x['wings'] == 2 and x['fan'] and x['legs'] == 2 and x['tail'] == 7 and x['pivot'] and x['meshes'] >= 30 and x['hasBeak'] >= 8
              for x in ps['parts']) and ps['doveScale'] == 1.5 and ps['doveMeshes'] >= 30,
          json.dumps({"n": ps['n'], "variants": ps['variants'], "meshes": [x['meshes'] for x in ps['parts']]}))

    # 걷기: 짧은 보폭 이동 + 고개 앞뒤 까딱임 + 두 다리 교차
    walk = await pg.evaluate("""() => new Promise((res) => {
      const out = { pos: [], headZ: [], legL: [], legR: [], fold: [] }; let i = 0, w = null;
      const tick = () => {
        const ws = __museum.fountain.walkers;
        if (!w || w.state !== 'walk' || w.curSpeed < 0.2) w = ws.find(x => x.state === 'walk' && x.curSpeed > 0.25) || w;
        if (w) {
          out.pos.push([w.x, w.z]); out.headZ.push(w.parts.headG.position.z);
          out.legL.push(w.parts.legs[0].leg.rotation.x); out.legR.push(w.parts.legs[1].leg.rotation.x);
          out.fold.push(w.fold);
        }
        if (++i >= 40) res(out); else requestAnimationFrame(tick);
      }; tick();
    })""")
    if walk.get('pos'):
        xs = [q[0] for q in walk['pos']]; zs = [q[1] for q in walk['pos']]
        moved = ((xs[-1] - xs[0]) ** 2 + (zs[-1] - zs[0]) ** 2) ** 0.5
        head_range = max(walk['headZ']) - min(walk['headZ'])
        opp = sum(1 for a, b in zip(walk['legL'], walk['legR']) if a * b < -0.001)
        leg_range = max(walk['legL']) - min(walk['legL'])
    else:
        moved = head_range = opp = leg_range = 0
    check(f"걷기 모션 — 짧은 보폭 이동 {moved:.2f}m·고개 까딱임 {head_range:.3f}·두 다리 교차 {opp}프레임",
          len(walk.get('pos', [])) >= 8 and moved > 0.08 and head_range > 0.02 and opp >= 3 and leg_range > 0.15,
          f"frames={len(walk.get('pos', []))} moved={moved:.2f} headZ={head_range:.3f} legs={leg_range:.3f} opp={opp}")

    # 쪼아 먹기 (pecking) — 한 마리를 idle→peck 으로
    peck = await pg.evaluate("""() => new Promise((res) => {
      const ws = __museum.fountain.walkers; const w = ws.find(x => x.y < 0.1 && !x.fly) || ws[0];
      w.state = 'idle'; w.timer = 0.01; w.peckN = 2; w.peckT = 0; w.curSpeed = 0; w.fly = null;
      const out = { bend: [], headX: [], state: [] }; let i = 0;
      const tick = () => {
        out.bend.push(+w.parts.bodyPivot.rotation.x.toFixed(3)); out.headX.push(+w.parts.headG.rotation.x.toFixed(3)); out.state.push(w.state);
        if (++i >= 30) res(out); else requestAnimationFrame(tick);
      }; tick();
    })""")
    check(f"바닥 쪼아 먹기 — 몸 숙임 {max(peck['bend']):.2f}·머리 내림 {max(peck['headX']):.2f} (peck 프레임 {peck['state'].count('peck')})",
          'peck' in peck['state'] and max(peck['bend']) > 0.2 and max(peck['headX']) > 0.4,
          f"bend={max(peck['bend'])} headX={max(peck['headX'])} states={set(peck['state'])}")

    # 자율 비행: idle → startFly → 날개 펼쳐 퍼덕이며 상승 → 착지
    await pg.evaluate("""() => {
      const w = __museum.fountain.walkers.find(x => x.y < 0.1) || __museum.fountain.walkers[0];
      w.state = 'idle'; w.timer = 0.01; w.peckN = 0; w.nextFlyAt = 0; w.fly = null; window.__pw = w;
    }""")
    try:
        await pg.wait_for_function("() => window.__pw && window.__pw.state === 'fly' && window.__pw.fly && window.__pw.fly.t > 0.15", timeout=12000)
    except Exception as e:
        print("  wait pigeon fly:", str(e)[:80], flush=True)
    flp = await pg.evaluate("""() => new Promise((res) => {
      const w = window.__pw; const out = { y: [], wing: [], fold: [], legs: [], dur: w.fly ? w.fly.dur : 0, peak: w.fly ? w.fly.peak : 0, dest: w.fly ? w.fly.dest.type : '' };
      let i = 0;
      const tick = () => {
        if (w.state === 'fly') {
          out.y.push(+w.y.toFixed(3)); out.wing.push(+w.parts.wings[0].wing.rotation.z.toFixed(3));
          out.fold.push(+w.fold.toFixed(2)); out.legs.push(+w.parts.legs[0].leg.rotation.x.toFixed(2));
        }
        if (++i >= 16 || w.state !== 'fly') res(out); else requestAnimationFrame(tick);
      }; tick();
    })""")
    check(f"비행 모션 — 날개 펼침(접힘 {min(flp['fold']) if flp['fold'] else '-'}→0)·퍼덕임·다리 접기·상승",
          len(flp['y']) > 0 and len(flp['wing']) > 0 and (max(flp['wing']) - min(flp['wing'])) > 0.25 and min(flp['fold']) < 0.5
          and max(flp['y']) > 0.12 and max(flp['legs']) > 0.5,
          json.dumps({k: (round(min(v), 2), round(max(v), 2)) if isinstance(v, list) and v else v for k, v in flp.items()}))
    try:
        await pg.wait_for_function("() => { const w = window.__pw; return w && !w.fly && w.state !== 'fly'; }", timeout=20000)
    except Exception as e:
        print("  wait pigeon land:", str(e)[:80], flush=True)
    await pg.wait_for_timeout(300)
    land = await pg.evaluate("""() => { const w = window.__pw; return { state: w.state, x: w.x, z: w.z, y: +w.y.toFixed(3), r: +Math.hypot(w.x, w.z).toFixed(2), fold: +w.fold.toFixed(2) }; }""")
    on_rim = land['state'] == 'perch' and abs(land['y'] - 0.565) < 0.03 and abs(land['r'] - 1.83) < 0.08
    on_ground = land['state'] in ('idle', 'walk', 'peck') and abs(land['y']) < 0.05 and 2.3 <= land['r'] <= 4.6
    check(f"비행 후 부드러운 착지 — {land['state']} (y={land['y']}, r={land['r']})", on_rim or on_ground, json.dumps(land))
    # 비행 중 클로즈업(둘째 새 수동 발사 → 공중에서 가까이)
    await pg.evaluate("""() => {
      const F = __museum.fountain; const w = F.walkers[1];
      w.fly = null; w.state = 'idle'; w.nextFlyAt = 0; w.y = 0; w.x = 2.9; w.z = 0.6; w.heading = 1.0;
      F.startFly(w); window.__pw2 = w;
    }""")
    try:
        await pg.wait_for_function("() => window.__pw2.fly && window.__pw2.fly.t > window.__pw2.fly.dur * 0.32", timeout=10000)
    except Exception as e:
        print("  wait fly2:", str(e)[:80], flush=True)
    await pg.evaluate("""() => {
      __museum.setView('first');
      const w = window.__pw2; const wp = w.g.position.clone(); w.g.getWorldPosition(wp);
      const P = __museum.player;
      P.pos.x = wp.x + 1.15; P.pos.z = wp.z + 1.15; P.faceTo(wp.x, wp.z);
      P.pitch = Math.atan2(wp.y + 0.28 - 1.65, Math.hypot(1.15, 1.15));
      P.mode = 'free'; P.applyCamera();
    }""")
    try:
        await pg.wait_for_function("() => !window.__pw2.fly", timeout=15000)
    except Exception:
        pass

    # 비둘기 클로즈업 3종 (흰·연회색·회색) — 새의 진행 방향 앞-옆에서
    CLOSE = """(args) => {
      const w = __museum.fountain.walkers[args.idx];
      const wp = w.g.position.clone(); w.g.getWorldPosition(wp);
      const P = __museum.player; const h = w.heading || 0;
      const fx = Math.sin(h), fz = Math.cos(h), rx = fz, rz = -fx;
      const a = args.ang * Math.PI / 180;
      const dx = fx * Math.cos(a) + rx * Math.sin(a), dz = fz * Math.cos(a) + rz * Math.sin(a);
      P.pos.x = wp.x + dx * args.dist; P.pos.z = wp.z + dz * args.dist;
      P.faceTo(wp.x, wp.z); P.pitch = args.pitch;
      P.mode = 'free'; P.seatedBase = null; P.route = null; P.bob = 0; P.applyCamera();
      return { state: w.state, variant: w.variant, y: +wp.y.toFixed(2) };
    }"""
    for idx, ang, label in [(0, 35, 'white'), (1, 95, 'lightgray'), (2, 150, 'gray')]:
        # 클로즈업 전: 그 새를 바닥 둘레의 한 자리에 내려 세운다 (다른 새의 비행에 휘말리지 않게)
        await pg.evaluate("""(i) => { const w = __museum.fountain.walkers[i]; const a = 0.9 + i * 1.1;
          w.fly = null; w.state = 'idle'; w.timer = 4; w.curSpeed = 0; w.y = 0; w.fold = 1;
          w.x = Math.cos(a) * 3.1; w.z = Math.sin(a) * 3.1; w.heading = a + 1.4; w.peckN = 0;
          for (const o of __museum.fountain.walkers) if (o !== w && o.state === 'fly') { o.fly = null; o.state = 'idle'; o.timer = 3; o.y = 0; }
        }""", idx)
        await pg.wait_for_timeout(500)
        info = await pg.evaluate(CLOSE, {"idx": idx, "dist": 0.86, "ang": ang, "pitch": -0.95})
        print("  pigeon closeup pose", label, info, flush=True)
    # 정원 전경으로 돌아가 비둘기 한 무리 샷
    await pg.evaluate("() => { __museum.teleportLocal('garden', 0, 3.4, 0); __museum.player.pitch = -0.12; __museum.player.applyCamera(); }")
    await pg.wait_for_timeout(900)

    # 소원 비둘기(두루마리 물고 상승)
    await pg.evaluate("() => { __museum.teleportLocal('garden', 0, 5.4, 0); __museum.player.pitch = 0.15; __museum.player.applyCamera(); }")
    await pg.wait_for_timeout(500)
    await pg.evaluate("() => __museum.fountain.fly()")
    dove1 = await pg.evaluate("""() => new Promise((res) => {
      const F = __museum.fountain, out = { y: [], wing: [], vis: F.dove.visible, sc: F.dove.scale.x };
      const t0 = performance.now();
      const tick = () => {
        out.y.push(+F.dove.position.y.toFixed(2));
        if (performance.now() - t0 < 2600) requestAnimationFrame(tick); else res(out);
      }; tick();
    })""")
    check("소원 비둘기(흰 비둘기·두루마리) 하늘로 상승",
          dove1['vis'] and dove1['sc'] == 1.5 and max(dove1['y']) > dove1['y'][0] + 0.1 and max(dove1['y']) > 1.5,
          f"vis={dove1['vis']} y {dove1['y'][0]}→{max(dove1['y'])}")
    try:
        await pg.wait_for_function("() => !__museum.fountain.flying", timeout=12000)
    except Exception:
        pass
    check(f"{name}: 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


CLOSE_PIGEON_JS = """(args) => {
  const w = __museum.fountain.walkers[args.idx];
  const wp = w.g.position.clone(); w.g.getWorldPosition(wp);
  const P = __museum.player; const h = w.heading || 0;
  const fx = Math.sin(h), fz = Math.cos(h), rx = fz, rz = -fx;
  const a = args.ang * Math.PI / 180;
  const dx = fx * Math.cos(a) + rx * Math.sin(a), dz = fz * Math.cos(a) + rz * Math.sin(a);
  P.pos.x = wp.x + dx * args.dist; P.pos.z = wp.z + dz * args.dist;
  P.faceTo(wp.x, wp.z); P.pitch = args.pitch;
  P.mode = 'free'; P.seatedBase = null; P.route = null; P.bob = 0; P.applyCamera();
  return { state: w.state, variant: w.variant, y: +wp.y.toFixed(2) };
}"""


async def part_pigeon_shots(p):
    """비둘기 클로즈업 3종 (흰·연회색·회색) — 짧은 새 페이지 (swiftshader 는 오래 돌린 페이지에서 컨텍스트를 잃는다)"""
    name = "desktop"
    b, pg, errs = await new_page(p, 1100, 800)
    await pg.evaluate("() => { if (__museum.friend) __museum.friend.setEnabled(false); }")
    await pg.evaluate("() => { __museum.teleportLocal('garden', 0, 4.6, 0); __museum.setView('first'); }")
    await pg.wait_for_timeout(1300)
    for idx, ang, label in [(0, 35, 'white'), (1, 95, 'lightgray'), (2, 150, 'gray')]:
        await pg.evaluate("""(i) => {
          const ws = __museum.fountain.walkers; const w = ws[i]; const a = 0.9 + i * 1.1;
          ws.forEach((o, k) => { o.fly = null; o.state = 'idle'; o.timer = 9; o.curSpeed = 0; o.peckN = 0; o.fold = 1; o.y = 0;
            if (k !== i) { const b = 0.9 + k * 1.1; o.x = Math.cos(b) * 3.9; o.z = Math.sin(b) * 3.9; } });
          w.x = Math.cos(a) * 3.1; w.z = Math.sin(a) * 3.1; w.heading = a + 1.4;
        }""", idx)
        await pg.wait_for_timeout(900)
        info = await pg.evaluate(CLOSE_PIGEON_JS, {"idx": idx, "dist": 0.86, "ang": ang, "pitch": -0.95})
        await pg.wait_for_timeout(300)
        await shot(pg, f"museum_{TAG}_{name}_pigeon_{label}.png")
        print("  shot pigeon", label, info, flush=True)
    check(f"{name}: 비둘기 클로즈업 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


async def part_pigeon_scene(p):
    """정원 전경 — 비둘기들이 분수대 앞쪽 둘레를 걷고 있는 모습 (새 페이지)"""
    name = "desktop"
    b, pg, errs = await new_page(p, 1100, 800)
    await pg.evaluate("() => { if (__museum.friend) __museum.friend.setEnabled(false); __museum.teleportLocal('garden', 0, 3.0, 0); }")
    await pg.wait_for_timeout(1300)
    await pg.evaluate("""() => {
      __museum.player.pitch = -0.14; __museum.player.applyCamera();
      const ws = __museum.fountain.walkers;
      const pos = [[-0.8, 3.0, -0.55], [-0.28, 2.95, 0.35], [0.36, 3.05, -0.45], [0.95, 3.3, 0.5], [0.03, 3.9, 0.15]];
      ws.forEach((w, k) => {
        const [a, r, turn] = pos[k];
        w.fly = null; w.y = 0; w.fold = 1; w.peckN = 0; w.curSpeed = 0; w.timer = 9; w.nextFlyAt = 1e9;
        w.x = Math.sin(a) * r; w.z = Math.cos(a) * r;
        w.heading = a + turn + Math.PI / 2;
        if (k % 2 === 1) { w.state = 'walk'; w.target = { x: Math.sin(a + 0.42) * r, z: Math.cos(a + 0.42) * r }; w.speed = 0.46; }
        else { w.state = 'idle'; }
      });
    }""")
    await pg.wait_for_timeout(700)
    await shot(pg, f"museum_{TAG}_{name}_garden_pigeons.png")
    check(f"{name}: 정원 비둘기 전경 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


async def part_pigeon_fly(p):
    """비행 중 비둘기 클로즈업 (새 페이지, 천천히 날게 해서 공중을 잡는다)"""
    name = "desktop"
    b, pg, errs = await new_page(p, 1100, 800)
    await pg.evaluate("() => { if (__museum.friend) __museum.friend.setEnabled(false); __museum.teleportLocal('garden', 0, 4.6, 0); __museum.setView('first'); }")
    await pg.wait_for_timeout(1300)
    await pg.evaluate("""() => {
      const F = __museum.fountain; const w = F.walkers[1];
      F.walkers.forEach((o, k) => { if (o !== w) { o.fly = null; o.state = 'idle'; o.timer = 9; o.peckN = 0; o.y = 0; o.x = Math.cos(2 + k) * 3.9; o.z = Math.sin(2 + k) * 3.9; } });
      w.fly = null; w.state = 'idle'; w.timer = 9; w.y = 0; w.x = 2.0; w.z = 1.4; w.heading = 2.2; w.nextFlyAt = 0; w.peckN = 0;
      window.__pw2 = w; F.startFly(w);
      if (w.fly) { w.fly.dur = 200; w.fly.peak = 1.55; w.fly.x1 = -0.6; w.fly.z1 = 2.8; w.fly.y1 = 0; w.fly.dest.type = 'idle'; }
    }""")
    try:
        await pg.wait_for_function("() => window.__pw2.fly", timeout=8000)
    except Exception as e:
        print("  wait fly2:", str(e)[:80], flush=True)
    # 천천히 나는 비행을 중간 높이로 빠르게 감아(공중 장면) 카메라를 새 앞에 둔다
    await pg.evaluate("""() => { if (window.__pw2.fly) { window.__pw2.fly.t = 62; window.__pw2.fly.dur = 200; window.__pw2.fly.peak = 1.55; window.__pw2.fly.x1 = -0.6; window.__pw2.fly.z1 = 2.8; window.__pw2.fly.y1 = 0; window.__pw2.fly.dest.type = 'idle'; } }""")
    try:
        await pg.wait_for_function("() => window.__pw2.y > 0.5", timeout=20000)
    except Exception as e:
        print("  wait fly2 height:", str(e)[:80], flush=True)
    await pg.evaluate("""() => {
      const w = window.__pw2; if (w.fly) w.fly.t = 62.05;
      const wp = w.g.position.clone(); w.g.getWorldPosition(wp);
      const P = __museum.player;
      // 새가 나아가는 방향 앞-옆에서 두 날개가 다 보이게
      const h = w.heading || 0, fx = Math.sin(h), fz = Math.cos(h), rx = fz, rz = -fx;
      const px = wp.x + fx * 1.15 + rx * 0.75, pz = wp.z + fz * 1.15 + rz * 0.75;
      P.pos.x = px; P.pos.z = pz; P.faceTo(wp.x, wp.z);
      P.pitch = Math.atan2(wp.y + 0.25 - 1.65, Math.hypot(px - wp.x, pz - wp.z)) - 0.12;
      P.mode = 'free'; P.applyCamera();
    }""")
    await pg.wait_for_timeout(120)
    await shot(pg, f"museum_{TAG}_{name}_pigeon_fly_close.png")
    check(f"{name}: 비행 비둘기 클로즈업 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


async def part_wish_dove(p):
    """소원 비둘기 — 소원을 빌면 흰 비둘기가 두루마리를 물고 하늘로 날아오른다 (새 페이지)"""
    name = "desktop"
    b, pg, errs = await new_page(p, 1100, 800)
    await pg.evaluate("() => { if (__museum.friend) __museum.friend.setEnabled(false); __museum.teleportLocal('garden', 0, 5.6, 0); }")
    await pg.wait_for_timeout(1300)
    await pg.evaluate("() => { __museum.player.pitch = 0.2; __museum.player.applyCamera(); __museum.fountain.fly(); }")
    try:
        await pg.wait_for_function("() => __museum.fountain.dove.position.y > 3.2", timeout=15000)
    except Exception as e:
        print("  wait wish dove:", str(e)[:80], flush=True)
    await shot(pg, f"museum_{TAG}_{name}_wish_dove_fly.png")
    check(f"{name}: 소원 비둘기 비행 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


async def part_avatar(p):
    """은서 캐릭터 — 사진 얼굴 텍스처·검정 중단발 — 정면/뒤/3-4/옆 클로즈업"""
    name = "desktop"
    b, pg, errs = await new_page(p, 900, 900)
    av = await pg.evaluate("""() => {
      const A = __museum.avatar;
      let face = null, hair = 0;
      A.head.traverse(o => { if (o.isMesh && o.material && o.material.map && o.material.transparent) face = o; });
      A.head.traverse(o => { if (o.isMesh && o.material && o.material.color) { const h = o.material.color.getHexString(); if (h === '1a1412' || h === '2c211c') hair++; } });
      const img = face && face.material.map.image;
      return { hasFace: !!face, texW: img ? img.naturalWidth || img.width : 0, texH: img ? img.naturalHeight || img.height : 0,
        hairMeshes: hair, headMeshes: (() => { let c = 0; A.head.traverse(o => { if (o.isMesh) c++; }); return c; })(),
        facePos: face ? face.position.toArray().map(v => +v.toFixed(3)) : null };
    }""")
    check(f"은서 웃는 얼굴 사진 텍스처 매핑(텍스처 {av['texW']}x{av['texH']}·비율 {round(av['texW'] / max(1, av['texH']), 3)}·머리 메시 {av['headMeshes']}개·머리카락 {av['hairMeshes']}개)",
          av['hasFace'] and av['texW'] >= 600 and av['texH'] >= 880 and abs(av['texW'] / max(1, av['texH']) - 0.70) < 0.03 and av['hairMeshes'] >= 20 and av['headMeshes'] >= 25, json.dumps(av))
    avslim = await pg.evaluate("""() => { const A = __museum.avatar;
      let face = null; A.head.traverse(o => { if (o.isMesh && o.material && o.material.map && o.material.transparent) face = o; });
      const V = A.root.position.constructor; A.root.updateWorldMatrix(true, true);
      face.geometry.computeBoundingBox(); const b = face.geometry.boundingBox;
      let mn = [1e9, 1e9], mx = [-1e9, -1e9];
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        const v = new V(x, y, z).applyMatrix4(face.matrixWorld); mn = [Math.min(mn[0], v.x), Math.min(mn[1], v.y)]; mx = [Math.max(mx[0], v.x), Math.max(mx[1], v.y)]; }
      return { sx: +A.head.scale.x.toFixed(2), sy: +A.head.scale.y.toFixed(2), parentOk: A.head.parent === A.torso,
        faceW: +(mx[0] - mn[0]).toFixed(3), faceH: +(mx[1] - mn[1]).toFixed(3), faceRatio: +((mx[0] - mn[0]) / (mx[1] - mn[1])).toFixed(3) };
    }""")
    check(f"은서 얼굴 가로 비율 슬림화 — 머리 X 스케일 {avslim['sx']} · 얼굴 패치 가로 {avslim['faceW']} / 세로 {avslim['faceH']} (비 {avslim['faceRatio']}) · 목 위에 연결",
          avslim['sx'] <= 0.86 and avslim['sy'] == 1 and avslim['parentOk'] and 0.64 <= avslim['faceRatio'] <= 0.74, json.dumps(avslim))
    # 게임 속 3인칭 모습
    await shot(pg, f"museum_{TAG}_{name}_avatar_ingame.png")
    # 클로즈업용: 1인칭 카메라 앞에 세워서 촬영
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
    await pg.wait_for_timeout(1200)
    for label, off in [("front", 3.14159265), ("back", 0.0), ("34", 2.35)]:
        await pg.evaluate("(o) => window.__pose(o)", off)
        await pg.wait_for_timeout(3400)
        await shot(pg, f"museum_{TAG}_{name}_avatar_{label}.png")
    # 정면 얼굴 클로즈업(확대)
    await pg.evaluate("() => { __museum.zoom(18); __museum.player.pitch = -0.36; __museum.player.applyCamera(); }")
    await pg.evaluate("() => window.__pose(3.14159265, 1.55)")
    await pg.wait_for_timeout(1400)
    await shot(pg, f"museum_{TAG}_{name}_avatar_face_closeup.png")
    check(f"{name}: 은서 캐릭터 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


async def part_mobile(p):
    name = "mobile"
    b, pg, errs = await new_page(p, 390, 844, True)
    st = await pg.evaluate("""() => { const r = __museum.friend.screenRect; return { r, vw: innerWidth, vh: innerHeight }; }""")
    check(f"모바일: 별빛 친구 화면 안({st['r']['w']}x{st['r']['h']})",
          st['r']['w'] > 15 and st['r']['left'] >= 0 and st['r']['right'] <= st['vw'], json.dumps(st['r']))
    await shot(pg, f"museum_{TAG}_{name}_home.png")
    await pg.locator('#btn-wish').tap()
    await pg.wait_for_function("() => document.querySelector('.gembook')?.dataset.wishesLoaded === '1'", timeout=10000)
    await pg.wait_for_timeout(400)
    gb = await pg.evaluate("""() => {
      const cards = [...document.querySelectorAll('.gembook .gw-card')];
      const sheet = document.querySelector('.modal-sheet'); const sr = sheet.getBoundingClientRect();
      const cr = cards.map(c => c.getBoundingClientRect());
      return { n: cards.length, title: document.querySelector('.gw-title h3')?.textContent,
        overflowX: cards.some(r => r.right > sr.right + 1 || r.left < sr.left - 1),
        panelOverflow: document.querySelector('.gb-wishes').scrollWidth > document.querySelector('.gb-wishes').clientWidth + 1,
        sheetW: Math.round(sr.width), vw: innerWidth,
        sum: (document.querySelector('.gw-sum')?.textContent || '').replace(/\\s+/g, ' ').trim() };
    }""")
    check("모바일: 소원보석 수집북 — 내가 빈 소원 내역 6개·가로 넘침 없음",
          gb['n'] == 6 and gb['title'] == '내가 빈 소원 내역' and not gb['overflowX'] and not gb['panelOverflow'] and gb['sum'] == '소원 6번 · 바친 보석 45개',
          json.dumps(gb, ensure_ascii=False))
    await shot(pg, f"museum_{TAG}_{name}_gembook_wishes.png")
    # 2026-12-20: 모바일에서도 소원 내역이 맨 아래 — 모달을 끝까지 내려 확인
    await pg.evaluate("() => { const b = document.querySelector('#modal .modal-body'); b.scrollTop = b.scrollHeight; }")
    await pg.wait_for_timeout(450)
    mb = await pg.evaluate("""() => { const b = document.querySelector('#modal .modal-body'), w = document.querySelector('.gembook .gb-wishes');
      const wr = w.getBoundingClientRect(), br = b.getBoundingClientRect(); const halls = [...document.querySelectorAll('.gembook .gb-hall')];
      return { inView: wr.top < br.bottom - 20 && wr.bottom <= br.bottom + 2, hallBefore: !!(halls[halls.length - 1].compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING),
        listMaxH: getComputedStyle(document.querySelector('.gembook .gw-list')).maxHeight };
    }""")
    check(f"모바일: 소원보석 수집북 맨 아래로 스크롤해 내가 빈 소원 내역 보기(목록 {mb['listMaxH']})",
          mb['inView'] and mb['hallBefore'], json.dumps(mb))
    await shot(pg, f"museum_{TAG}_{name}_gembook_wishes_bottom.png")
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(250)
    await pg.locator('#btn-story').tap()
    await pg.wait_for_timeout(700)
    sb = await pg.evaluate("() => ({ wishLog: document.querySelectorAll('.storybook .wish-log').length, open: !!document.querySelector('.storybook') })")
    check("모바일: 이야기 스탬프북에 소원 내역 없음", sb['open'] and sb['wishLog'] == 0, json.dumps(sb))
    await shot(pg, f"museum_{TAG}_{name}_storybook.png")
    await pg.evaluate("() => __museum.ui.close()")
    await pg.wait_for_timeout(250)
    # 비둘기 이동
    await pg.evaluate("() => __museum.teleportLocal('garden', 0, 4.6, 0)")
    await pg.wait_for_timeout(600)
    d0 = await pg.evaluate("() => __museum.fountain.walkers.map(w => [w.x, w.z])")
    await pg.wait_for_timeout(2200)
    d1 = await pg.evaluate("() => __museum.fountain.walkers.map(w => [w.x, w.z])")
    moved = sum(1 for a, c in zip(d0, d1) if ((a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2) ** 0.5 > 0.04)
    check(f"모바일: 정원 비둘기 움직임({moved}/5마리)", moved >= 2, f"moved={moved}")
    await shot(pg, f"museum_{TAG}_{name}_garden.png")
    check(f"{name}: 콘솔 에러 0", len(errs) == 0, str(errs[:2]))
    await b.close()


async def main():
    async with async_playwright() as p:
        only = os.environ.get("ONLY", "")
        only_set = set(x for x in only.split(",") if x)
        parts = [("friend", part_friend), ("wishes", part_wishes), ("pigeons", part_pigeons), ("pigeonshots", part_pigeon_shots), ("pigeonscene", part_pigeon_scene), ("pigeonfly", part_pigeon_fly), ("wishdove", part_wish_dove), ("avatar", part_avatar), ("mobile", part_mobile)]
        for key, fn in parts:
            if not only_set or key in only_set:
                await fn(p)
    ok = sum(1 for r in results if r[1]); tot = len(results)
    print(f"\nSUMMARY: {ok}/{tot}", flush=True)
    for n, o, d in results:
        if not o:
            print("  FAILED:", n, d, flush=True)
    sys.exit(0 if ok == tot else 1)

asyncio.run(main())
