"""2026-12-20 (6): 은서 얼굴 텍스처 img/candy_face.png — 고화질 정면 사진(IMG_0295) 순수 얼굴 전체 크롭

원본: attachments/2026-12-20/IMG_0295-ced7c7ee511442e68e5d027502a24cc7.jpg (1536×2048)
  — 완전 정면·고해상도·밝고 균일한 조명, 왼쪽 뺨 그림자 없음. 직전(5)은 IMG_0041 영상 18프레임(84×114)이라
    흐리고 어두웠던 반면, 이번 원본은 얼굴 자체가 가로 ~700px 이라 다운스케일해도 매우 선명하다.

처리 순서 (모든 좌표는 원본 1536×2048 기준):
  1) 미세 기울기 보정: 오른쪽 눈이 왼쪽 눈보다 ~17px 낮게(2.6°) 기울어 있어, 얼굴 중심 (667,842) 기준 +2.6° CCW 회전으로
     양눈을 수평(842)·얼굴 중심선을 수직에 맞춘다.
  2) 순수 얼굴 전체 크롭: 회전본에서 (310,520)~(1026,1396) = 716×876px. 이마 헤어라인 바로 위~턱끝, 양 볼 끝까지
     (얼굴 중심선 x=668 기준 좌우 ±358). 1024×1253 RGBA 로 Lanczos 리샘플(원본 해상도 유지).
  3) 이마 잔머리·가장자리 머리카락 정리:
     · 이마 위 반투명 잔머리 가닥: 국소 피부 밝기(MORPH_CLOSE 17px)보다 어두운 가는 선(diff>0.022)을
       y<701(눈썹 위) 구간만 cv2.inpaint(Telea)로 주변 피부를 이어 붙인다(눈썹·눈·코·입 영역은 제외).
     · 3D 앞머리·윗머리 뒤에 숨는 윗머리(y<648)와 왼쪽 볼 위로 늘어진 머리카락 띠(x<390, y 800~1320)는
       어둡고 저채도(rb<0.36 & lum<0.55 | lum<0.42) 픽셀을 주변 피부로 inpaint → 경계에 검은 띠가 생기지 않는다.
  4) 톤 보정: 3D 장면 조명(반구광 0.72) 아래에서 '환하고 균일한 복숭아빛 살구색'으로 보이도록
     감마 0.78 로 중간톤·그늘을 끌어올리고, 양 볼 평균이 TARGET_SKIN(#f7c6b4)이 되게 채널별 게인.
     TARGET_SKIN = (247,198,180) — js/avatar.js 몸 피부 재질(`skin`)·구체 바탕 SKIN_HEX 와 같은 값으로 통일한다.
     (사진 가장자리 링 평균 톤과 맞춘 값 — 바탕 피부색과의 이음새 없음)
  5) 알파 마스크: 얼굴 타원 (중심 663,962 · RX 362 · RY 442) — r<0.90 완전 불투명, 0.90→1.0 스무스 페더.
     타원 안에 들어온 가장자리 머리카락은 3)에서 이미 피부로 inpaint 되었고, 경계 부근(rr 0.86→1.0)은 색도
     피부색으로 수렴시켜 가면 경계가 보이지 않는다. 타원 바깥은 RGB=피부색, A=0.
     js/avatar.js 가 이 알파를 구면 정사영 역투영(FACE_HALF_X 0.680 · FACE_YTOP 0.450 · FACE_SPAN 1.309)으로
     정면 반구에 굽고, 바깥은 같은 피부색(#f7c6b4)으로 남긴다.
  · 얼굴 사진 투영 비율: 크롭 가로/세로 716/876=0.8174, 구면 세로 1.309·머리 X 0.82·두개골 Y 1.04 보정 후
    화면 비율 0.817(사진 비율과 1:1) — 잡아늘림 없음.

실행: python3 _tools/build_face.py
"""
import numpy as np
import cv2
from PIL import Image

SRC = '/workspace/attachments/2026-12-20/IMG_0295-ced7c7ee511442e68e5d027502a24cc7.jpg'
ROT_CENTER = (667.0, 842.0)      # 얼굴 중심(양눈 중점)
ROT_ANGLE = 2.6                  # CCW 보정: 오른쪽 눈이 17px 낮던 기울기
X0, X1 = 310, 1026               # 순수 얼굴 전체: 양 볼 끝까지 (중심선 668 ±358)
Y0, Y1 = 520, 1396               # 이마 헤어라인 위 ~ 턱끝
OUT_W = 1024
OUT_H = int(round(OUT_W * (Y1 - Y0) / (X1 - X0)))   # 1253
OUT = '/workspace/work/museum-deploy/img/candy_face.png'
TARGET_SKIN = np.array([247, 198, 180], np.float32)  # #f7c6b4 — 환한 복숭아빛 살구색(js/avatar.js skin과 같은 값)
# 얼굴 타원(알파 페더 경계) — 양 볼·이마·턱을 담는 타원. 눈썹 끝(rr≈0.87~0.93)은 불투명 안쪽에 들어온다.
ELL_CX, ELL_CY, ELL_RX, ELL_RY = 663.0, 962.0, 362.0, 442.0
FEATHER_IN = 0.90                # 타원 r 0.90→1.0 스무스 페더


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def main():
    bgr = cv2.imread(SRC)
    assert bgr is not None, SRC
    h, w = bgr.shape[:2]
    assert (w, h) == (1536, 2048), (w, h)

    # 1) 기울기 보정
    M = cv2.getRotationMatrix2D(ROT_CENTER, ROT_ANGLE, 1.0)
    rot = cv2.warpAffine(bgr, M, (w, h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)

    # 2) 순수 얼굴 전체 크롭 → 1024×1253
    crop = rot[Y0:Y1, X0:X1]
    up = cv2.resize(crop, (OUT_W, OUT_H), interpolation=cv2.INTER_LANCZOS4)
    rgb = cv2.cvtColor(up, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0

    xs = (np.arange(OUT_W, dtype=np.float32)[None, :] + 0.5) / OUT_W   # 0..1 크롭 좌표
    ys = (np.arange(OUT_H, dtype=np.float32)[:, None] + 0.5) / OUT_H
    gx = X0 + xs * (X1 - X0)       # 원본(회전본) 좌표
    gy = Y0 + ys * (Y1 - Y0)
    sc = OUT_W / (X1 - X0)         # 원본 px → 결과 px 배율 (1.430)

    R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    lum = 0.299 * R + 0.587 * G + 0.114 * B
    rb = R - B

    # 3) 머리카락 정리
    dark_hair = ((rb < 0.36) & (lum < 0.55)) | (lum < 0.42)
    lum_u8 = (np.clip(lum, 0, 1) * 255).astype(np.uint8)
    close = cv2.morphologyEx(lum_u8, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17)))
    diff = (close.astype(np.float32) - lum_u8.astype(np.float32)) / 255.0
    wisp = (diff > 0.022) & (gy < 701) & (gx > 360) & (gx < 980) & (gy > 520)
    rr = np.sqrt(((gx - ELL_CX) / ELL_RX) ** 2 + ((gy - ELL_CY) / ELL_RY) ** 2)

    clean = wisp
    clean |= dark_hair & (rr < 1.08) & (gy < 1325)                 # 타원 안·가장자리에 걸친 머리카락(윗머리·양옆·턱 아래)

    clean_u8 = (clean.astype(np.uint8) * 255)
    clean_u8 = cv2.dilate(clean_u8, np.ones((7, 7), np.uint8), iterations=1)
    # 이목구비는 절대 건드리지 않는다
    forbid = np.zeros((OUT_H, OUT_W), bool)
    forbid |= (gy >= 701) & (gy <= 900) & (gx >= 392) & (gx <= 975)   # 눈썹·눈
    forbid |= (gy >= 900) & (gy <= 1140) & (gx >= 560) & (gx <= 800)  # 코
    forbid |= (gy >= 1140) & (gy <= 1290) & (gx >= 520) & (gx <= 820) # 입
    clean_u8[forbid] = 0

    rgb_u8 = cv2.cvtColor((np.clip(rgb, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2BGR)
    inp = cv2.inpaint(rgb_u8, clean_u8, 9, cv2.INPAINT_TELEA)
    inp = cv2.cvtColor(inp, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
    soft = cv2.GaussianBlur((clean_u8 > 0).astype(np.float32), (0, 0), 1.8)[..., None]
    g = rgb * (1 - soft) + inp * soft

    # 4) 톤 보정 — 장면 조명 아래에서 환하고 균일한 복숭아빛 살구색
    g = np.power(np.clip(g, 0, 1), 0.78)

    def avg_region(x0, y0, x1, y1):
        m = (gx >= x0) & (gx < x1) & (gy >= y0) & (gy < y1)
        return g[m].mean(axis=0)
    cheekL = avg_region(420, 900, 540, 1020)
    cheekR = avg_region(800, 920, 920, 1040)
    cheek = (cheekL + cheekR) / 2 * 255.0
    gains = TARGET_SKIN / np.maximum(cheek, 1.0)
    g = np.clip(g * gains, 0, 1)
    g = np.where(g > 0.95, 0.95 + (1 - np.exp(-(g - 0.95) / 0.05)) * 0.05, g)
    lum2 = (0.299 * g[..., 0] + 0.587 * g[..., 1] + 0.114 * g[..., 2])[..., None]
    g = np.clip(lum2 + (g - lum2) * 0.97, 0, 1)
    blur = cv2.GaussianBlur(g, (0, 0), 1.6)
    g = np.clip(g + (g - blur) * 0.22, 0, 1)

    # 5) 알파 마스크 — 얼굴 타원 페더 + 경계 부근 색의 피부색 수렴(가면 경계 제거)
    skin = TARGET_SKIN / 255.0
    alpha = 1.0 - smoothstep(FEATHER_IN, 1.0, rr)
    # 턱 아래(목) 끝자락은 부드럽게 피부색으로 (턱선은 또렷하게, 목 그림자가 검은 띠로 남지 않게)
    alpha *= (1.0 - smoothstep(1384.0, 1398.0, gy))
    wconv = smoothstep(0.86, 1.0, rr)           # 타원 가장자리에서만 색을 피부색으로 수렴
    g2 = g * (1 - wconv[..., None]) + skin * wconv[..., None]
    out_rgb = g2 * alpha[..., None] + skin * (1 - alpha[..., None])
    out = np.dstack([
        (np.clip(out_rgb, 0, 1) * 255).round().astype(np.uint8),
        (alpha * 255).round().astype(np.uint8),
    ])
    Image.fromarray(out, 'RGBA').save(OUT, optimize=True)

    for name, (fx, fy) in {'forehead': (640, 620), 'browL': (440, 720), 'browR': (910, 725), 'cheekL': (470, 960),
                           'cheekR': (860, 980), 'nose': (680, 1075), 'mouth': (670, 1205), 'chin': (640, 1350),
                           'eyeline': (668, 842)}.items():
        u = (fx - X0) / (X1 - X0)
        v = (fy - Y0) / (Y1 - Y0)
        px, py = int(u * OUT_W), int(v * OUT_H)
        c = out[py - 5:py + 6, px - 5:px + 6, :3].reshape(-1, 3).mean(axis=0)
        a = alpha[py - 5:py + 6, px - 5:px + 6].mean()
        print(f'{name:8s} px=({px},{py}) RGB={c.round(0)} alpha={a:.2f}')
    print('saved', OUT, OUT_W, OUT_H, 'RGBA  cheek raw', cheek.round(1), 'gains', gains.round(3),
          'alpha mean', round(float(alpha.mean()), 3))


if __name__ == '__main__':
    main()
