"""클로드 모네 《양귀비꽃》(원작 img/099.jpg, 1100×839) — 은서 이야기 2편의 움직이는 그림

시트 `이야기` 탭 2026-12-20 이야기 2건:
  1) smxpvyc3rkms / `양귀비꽃 이야기`      — "첫 번째 이야기: 양귀비 밭에서 뛰어놀았어요"
  2) smxpvyd8mbvo / `양귀비 두 번째 이야기` — "두 번째 이야기: 붉은 꽃이 바람에 춤을 췄어요"

만드는 법:
  · poppies-1.mp4 (이야기 1) — AI 영상(videos --image, 16:9 로 미리 자른 그림 입력)을
    원작 좌표에 그대로 겹친다(정렬 오차 <1px). AI 가 그린 부분은 원작 아래쪽 y≥220 띠뿐이고,
    위 하늘·나무는 원작 픽셀을 그대로 둔다(경계 y 220→300 페더). 8초 동안 0→1→0 핑퐁 루프:
    흰 원피스의 아이가 양귀비 밭을 뛰어놀고 파란 양산을 든 여인이 따라 걷는다.
  · poppies-2.mp4 (이야기 2) — 원작 픽셀 그대로 위에서 붉은 양귀비들이 바람결에 춤춘다.
    양귀비 붉은 점 하나하나(연결 성분)에 제각기 다른 위상을 주어 좌우·위아래로 흔들리고
    밭 전체로는 물결이 왼쪽에서 오른쪽으로 퍼지며, 하늘 구름은 천천히 오간다. 작은 꽃잎 몇 장이
    바람에 날린다.
  · poppies.mp4 (기본 액자 영상, 이야기를 고르지 않았을 때) — 같은 원작의 잔잔한 산들바람 버전.

출력: 960×732(원작 비율 1.311), 24fps, 8초 H.264 → living/poppies.mp4 · living/poppies-1.mp4 · living/poppies-2.mp4
실행: python3 _tools/poppies_motion.py [frames|encode|all]
"""
import cv2, numpy as np, math, os, subprocess, sys

SRC = 'img/099.jpg'
AI_SRC = os.environ.get('AI_SRC', '_audio/poppies_ai1_src.mp4')
FR_DIR = '_audio/poppies_frames'
T = 8.0
FPS = 24
OUT_W, OUT_H = 960, 732
CROP_Y0 = 220            # AI 영상(16:9 크롭)이 덮는 원작 세로 범위 220..839
FEATHER = 80             # y 220→300 페이드


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ── 공용: 원작 / 마스크 ────────────────────────────────────────────
O = cv2.imread(SRC)
Hh, Ww = O.shape[:2]
yy, xx = np.mgrid[0:Hh, 0:Ww].astype(np.float32)
b, g, r = O[..., 0].astype(int), O[..., 1].astype(int), O[..., 2].astype(int)
RED = ((r > 115) & (r > g * 1.26) & (r > b * 1.2) & (yy > 380)).astype(np.uint8)
RED = cv2.morphologyEx(RED, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
RED = cv2.dilate(RED, np.ones((3, 3), np.uint8), 1)
w_poppy = cv2.GaussianBlur(RED.astype(np.float32), (0, 0), 7.0)
w_poppy = np.clip(w_poppy * 1.9, 0, 1)
# 양귀비 하나하나의 위상 (붉은 점 연결 성분마다 다른 값)
num, labels, stats, cents = cv2.connectedComponentsWithStats(RED, 8)
rng = np.random.default_rng(20261220)
ph_lbl = rng.uniform(0, 2 * math.pi, num).astype(np.float32)
ph_lbl[0] = 0
phi = ph_lbl[labels]
phi = cv2.GaussianBlur(phi, (0, 0), 2.0)
w_field = smoothstep(430, 580, yy) * 0.5             # 밭 전체의 잔물결(언덕·나무·서명은 제자리)
wf = np.clip(w_poppy + w_field * (1 - w_poppy), 0, 1).astype(np.float32)
w_sky = (1 - smoothstep(150, 265, yy)).astype(np.float32)
# 꽃잎 입자 (이야기 2 전용)
pet_rng = np.random.default_rng(1220)
PETALS = []
for i in range(9):
    PETALS.append(dict(x0=pet_rng.uniform(120, 980), y0=pet_rng.uniform(470, 800), f1=pet_rng.uniform(1, 2),
                       p1=pet_rng.uniform(0, 6.3), p2=pet_rng.uniform(0, 6.3), p3=pet_rng.uniform(0, 6.3),
                       amp=pet_rng.uniform(28, 70), sz=pet_rng.uniform(1.8, 3.0)))


def wind_frame(t, amp=7.0, cycles=2.0, dance=0.5, petals=False, nd=4):
    """원작 위에 산들바람·춤추는 양귀비 (t: 0..1, 8초 주기)."""
    ph = 2 * math.pi * t
    wave1 = np.sin(cycles * ph - (xx * 0.017 + yy * 0.010))
    wave2 = np.cos(cycles * 2 * ph + phi - xx * 0.030)
    swamp = np.cos(cycles * ph + phi * 0.7 - xx * 0.024)
    dx = amp * wf * (0.62 * wave1 + 0.38 * wave2)
    dy = amp * wf * (0.42 * swamp + 0.12 * wave1)
    if dance > 0:
        # 양귀비만 제자리에서 작은 원을 그리며 춤춘다
        a = amp * dance * w_poppy
        dx += a * np.cos(nd * ph + phi * 2.0)
        dy += a * np.sin(nd * ph + phi * 2.0)
    # 하늘 구름 천천히 오간다
    dx += 9.0 * w_sky * np.sin(ph)
    dy += 1.2 * w_sky * np.sin(2 * ph)
    mapx = (xx + dx).astype(np.float32)
    mapy = (yy + dy).astype(np.float32)
    out = cv2.remap(O, mapx, mapy, interpolation=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT101)
    if petals:
        out = draw_petals(out, t, ph)
    return out


def draw_petals(fr, t, ph):
    ov = fr.copy().astype(np.float32)
    layer = np.zeros_like(fr)
    for k, p in enumerate(PETALS):
        px = p['x0'] + p['amp'] * (0.6 * math.sin(ph * p['f1'] + p['p1']) + 0.4 * math.sin(2 * ph * p['f1'] + p['p2']))
        py = p['y0'] + 16 * math.sin(2 * ph * p['f1'] + p['p3']) - 10 * math.sin(ph + p['p1'])
        ang = 30 * math.sin(ph * p['f1'] + p['p2']) + 12 * k
        col = (int(58 + 18 * math.sin(ph + k)), int(62 + 20 * math.sin(ph + k * 1.7)), 214 + int(18 * math.sin(ph * 2 + k)))
        cv2.ellipse(layer, (int(px), int(py)), (int(p['sz'] * 1.5), int(p['sz'])), ang, 0, 360, col, -1, cv2.LINE_AA)
    layer = cv2.GaussianBlur(layer, (0, 0), 0.8)
    m = (layer.max(axis=2) > 0).astype(np.float32)
    m = cv2.GaussianBlur(m, (0, 0), 0.8)[..., None] * 0.82
    out = ov * (1 - m) + layer.astype(np.float32) * m
    return np.clip(out, 0, 255).astype(np.uint8)


# ── 이야기 1: AI 영상(뛰어노는 아이들) 원작 합성 ───────────────────────
def render_story1():
    cap = cv2.VideoCapture(AI_SRC)
    ai = []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        ai.append(cv2.resize(f, (Ww, Hh - CROP_Y0), interpolation=cv2.INTER_AREA))
    cap.release()
    assert len(ai) > 30, len(ai)
    print('AI frames', len(ai), ai[0].shape)
    O_f = O.astype(np.float32)
    y0 = CROP_Y0
    wmask = smoothstep(0, FEATHER, np.arange(Hh - y0, dtype=np.float32))[:, None, None]
    n = int(T * FPS)
    os.makedirs(FR_DIR, exist_ok=True)
    for fn in os.listdir(FR_DIR):
        os.remove(os.path.join(FR_DIR, fn))
    for f in range(n):
        t = f / n
        u = (t / 0.5) if t < 0.5 else ((1 - t) / 0.5)          # 8초 동안 0→1→0
        idx = u * (len(ai) - 1)
        i0 = int(math.floor(idx)); i1 = min(len(ai) - 1, i0 + 1)
        fr = idx - i0
        a = ai[i0] if fr <= 0.001 else cv2.addWeighted(ai[i0], 1 - fr, ai[i1], fr, 0)
        out = O.copy()
        out[y0:] = np.clip(O_f[y0:] * (1 - wmask) + a.astype(np.float32) * wmask, 0, 255).astype(np.uint8)
        out = cv2.resize(out, (OUT_W, OUT_H), interpolation=cv2.INTER_AREA)
        cv2.imwrite(os.path.join(FR_DIR, '%04d.jpg' % f), out, [cv2.IMWRITE_JPEG_QUALITY, 93])
    return n


def render_wind(amp, cycles, dance, petals, name):
    d = FR_DIR + '_' + name
    os.makedirs(d, exist_ok=True)
    for fn in os.listdir(d):
        os.remove(os.path.join(d, fn))
    n = int(T * FPS)
    for f in range(n):
        fr = wind_frame(f / n, amp=amp, cycles=cycles, dance=dance, petals=petals)
        fr = cv2.resize(fr, (OUT_W, OUT_H), interpolation=cv2.INTER_AREA)
        cv2.imwrite(os.path.join(d, '%04d.jpg' % f), fr, [cv2.IMWRITE_JPEG_QUALITY, 93])
    return d, n


def encode(frames_dir, out_path):
    cmd = ['ffmpeg', '-y', '-v', 'error', '-framerate', str(FPS), '-i', os.path.join(frames_dir, '%04d.jpg'),
           '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '25',
           '-movflags', '+faststart', '-an', out_path]
    subprocess.run(cmd, check=True)
    print('encoded', out_path, round(os.path.getsize(out_path) / 1024), 'KB')


def preview(name):
    """미리보기 6프레임 시트 (연속성 확인용)"""
    d = FR_DIR + '_' + name
    tiles = []
    for f in [0, 32, 64, 96, 128, 160]:
        im = cv2.imread(os.path.join(d, '%04d.jpg' % f))
        tiles.append(cv2.resize(im, (480, 366)))
    sheet = np.vstack([np.hstack(tiles[:3]), np.hstack(tiles[3:])])
    cv2.imwrite('/workspace/scratch/poppies_%s_sheet.jpg' % name, sheet, [cv2.IMWRITE_JPEG_QUALITY, 90])


if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if mode in ('all', 'frames', 's1'):
        n = render_story1()
        print('story1 frames', n)
    if mode in ('all', 'frames', 's2', 's0'):
        d2, n2 = render_wind(amp=10.0, cycles=3.0, dance=0.28, petals=False, name='s2')
        d0, n0 = render_wind(amp=5.0, cycles=1.0, dance=0.15, petals=False, name='s0')
        preview('s2'); preview('s0')
        print('wind frames', n2, n0)
    if mode in ('all', 'encode'):
        encode(FR_DIR, 'living/poppies-1.mp4')
        encode(FR_DIR + '_s2', 'living/poppies-2.mp4')
        encode(FR_DIR + '_s0', 'living/poppies.mp4')
