#!/usr/bin/env python3
"""시트 '소원' 탭 → data/wishes.json 스냅샷 갱신 도구

미술관의 소원은 Google 시트 `은서 미술관`(15DFVgb-znbaWsBmE8ieL8MPDBaWZTBENWZOpvh1AEG0) 의 '소원' 탭에 쌓인다.
앱은 공개 정적 사이트라 시트를 직접 읽지 못하므로, 이 스크립트로 시트 내용을 스냅샷(data/wishes.json)으로 떠서
소원보석 수집북의 '내가 빈 소원 내역'에 시트 기록을 보여 준다. (기기에서 새로 빈 소원은 localStorage 로 먼저 보이고,
같은 id 가 시트 스냅샷에도 있으면 한 번만 보인다.)

사용:
    python3 _tools/build_wishes.py            # gog 로 시트를 읽어 data/wishes.json 갱신
    python3 _tools/build_wishes.py --dry      # 읽기만 하고 출력
"""
import json, os, re, subprocess, sys
from datetime import datetime, timedelta, timezone

SHEET_ID = '15DFVgb-znbaWsBmE8ieL8MPDBaWZTBENWZOpvh1AEG0'
TAB = '소원'
ACCOUNT = 'kaylakang2323@gmail.com'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'wishes.json')
TZ = timezone(timedelta(hours=8))     # Asia/Shanghai


def parse_kr_datetime(s):
    """'2026. 12. 16 오후 5:42:57' → ISO(+08:00)"""
    m = re.match(r'\s*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\s*(오전|오후)?\s*(\d{1,2}):(\d{2}):(\d{2})', str(s))
    if not m:
        return None
    y, mo, d, ampm, h, mi, se = m.groups()
    h = int(h)
    if ampm == '오후' and h < 12: h += 12
    if ampm == '오전' and h == 12: h = 0
    return datetime(int(y), int(mo), int(d), h, int(mi), int(se), tzinfo=TZ).isoformat()


def main():
    dry = '--dry' in sys.argv
    out = subprocess.run(['gog', '--readonly', 'sheets', 'get', SHEET_ID, f'{TAB}!A1:F500', '--account', ACCOUNT],
                         capture_output=True, text=True)
    raw = out.stdout
    # gog 출력(외부 내용 마커·설명 줄)에서 JSON 본문만 꺼낸다
    m = re.search(r'\{"ok":\s*true.*\}\s*$', raw, re.S)
    if not m:
        print('gog sheets get 실패:', raw[:400], file=sys.stderr); sys.exit(1)
    data = json.loads(m.group(0))
    rows = data.get('data', {}).get('values', [])
    if not rows:
        print('시트가 비어 있습니다', file=sys.stderr); sys.exit(1)
    header = rows[0]
    idx = {name: i for i, name in enumerate(header)}
    wishes = []
    for r in rows[1:]:
        text = (r[idx.get('소원', 1)] if len(r) > idx.get('소원', 1) else '').strip()
        if not text:
            continue
        ts = parse_kr_datetime(r[idx.get('시각', 0)]) if len(r) > idx.get('시각', 0) else None
        wishes.append({
            'id': (r[idx.get('id', 3)] if len(r) > idx.get('id', 3) and r[idx.get('id', 3)] else f'sheet-{ts}-{text}').strip(),
            'text': text,
            'gems': int(float(r[idx.get('던진 보석 수', 2)] or 0)) if len(r) > idx.get('던진 보석 수', 2) else 0,
            'ts': ts or ''
        })
    snap = {
        '_note': "은서 미술관 Google 시트의 '소원' 탭 스냅샷 (_tools/build_wishes.py 로 갱신). 앱은 이 목록과 기기 localStorage 의 소원을 id 로 합쳐 소원보석 수집북의 '내가 빈 소원 내역'에 보여 준다.",
        'updated': datetime.now(TZ).replace(microsecond=0).isoformat(),
        'wishes': wishes
    }
    text = json.dumps(snap, ensure_ascii=False, indent=2) + '\n'
    if dry:
        print(text)
    else:
        with open(OUT, 'w', encoding='utf-8') as f:
            f.write(text)
        print(f'{len(wishes)}개 소원 → {os.path.relpath(OUT)}')


if __name__ == '__main__':
    main()
