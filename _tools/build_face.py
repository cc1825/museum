"""2026-12-20 (5): 은서 얼굴 텍스처 img/candy_face.png — 순수 얼굴만 타이트 크롭 + 알파 페더

원본: attachments/2026-12-20/IMG_0041-457f99db9ae849f78422b9cebd82a9b0.mp4 18번째 프레임(t=0.60s)
  — 295프레임 중 정면·환한 미소·선명도(라플라시안 81)·밝기 상위권으로 고른 프레임.

직전(2026-12-20 (4))은 머리 윤곽·목·옷까지 포함한 138×203 크롭이라, 3D 얼굴 개구부 안에
어두운 옷/목 그림자와 양옆 머리카락이 검은 띠로 남고 정작 얼굴은 작아 보였다.
이번에는 **순수 얼굴(이마 헤어라인 ~ 턱끝, 양 볼)** 만 타이트하게 자른다:
  · 프레임 좌표 (455,380)~(539,494) = 84×114px (비율 0.7368 — 사진 속 얼굴 타원과 일치)
  · 알파 마스크: 좌우 |dx| 0.72→1.0, 위 |dy| 0.76→1.0, 아래(턱끝) |dy| 0.90→1.0 으로 가장자리를
    투명하게 페더한다. 얼굴 바깥(머리카락·배경·특히 턱 아래 목 그림자)은 **알파 0** + RGB 살색(#d7aa93)으로
    비워 3D 두개골의 피부 바탕(#d7aa93)이 그대로 드러나게 한다(검은 턱 테두리·옆머리 띠 없음).
  · 얼굴 테두리에 걸친 머리카락(윗 이마 앞머리 가닥·관자놀이 옆머리: r>0.64 & 저채도 R-B<0.205 & luma<0.46 중
    바깥 테두리 r>0.82 까지 닿는 연결 성분)은 cv2.inpaint(Telea)로 주변 피부를 이어 붙여 지운다.
  · 톤 보정: 감마 0.82 로 그늘을 끌어올리고, 밝은 왼쪽 볼(프레임 465~478 × 438~453)이
    몸 피부 재질 #d7aa93(215,170,147) 이 되도록 채널별 게인 → 부드러운 하이라이트 롤오프.
    (ACES 톤매핑 아래에서 목·팔·귀(#d7aa93)와 같은 밝기로 렌더된다.)
  · 이전 코드의 '어두운 픽셀을 3D 머리색 #1a1412 로 치환' 마스크와 배경->머리 채우기는
    크롭이 순수 얼굴만 담으므로 제거 — 눈·눈썹·입술은 사진의 자연스러운 색을 살린다.
  · 출력은 **RGBA** 512×695 (84:114 비율 유지, 6.1× Lanczos 업스케일). 얼굴 밖은 RGB=#d7aa93, A=0.
  · js/avatar.js 는 이 알파를 섞어 구면 정사영 역투영(FACE_HALF_X 0.545·YTOP 0.270·SPAN 1.109)하고,
    바깥은 SKIN(#d7aa93)으로 남긴다.

실행: python3 _tools/build_face.py
"""
import numpy as np
import cv2
from PIL import Image

SRC = '/workspace/attachments/2026-12-20/IMG_0041-457f99db9ae849f78422b9cebd82a9b0.mp4'
FRAME = 18                       # t = 0.60s
BOX = (455, 380, 539, 494)       # 순수 얼굴 타원: 이마 헤어라인 ~ 턱끝, 양 볼 (84×114)
OUT_W, OUT_H = 512, 695          # 84:114 비율 그대로 (6.10× 업스케일)
OUT = '/workspace/work/museum-deploy/img/candy_face.png'
TARGET_SKIN = np.array([215, 170, 147], np.float32)   # #d7aa93 — 몸 피부 재질과 같은 톤
CHEEK_BOX = (465, 438, 478, 453)  # 프레임 좌표: 밝은 왼쪽 볼(톤 기준점)
FEATHER_IN = 0.72                 # 좌우(볼 가장자리): |dx| 0.72→1.0 페더 (볼 옆 그늘을 밝은 살색으로 부드럽게)
FEATHER_TOP = 0.76                # 위(이마 끝): |dy| 0.76→1.0 페더
FEATHER_BOT = 0.90                # 아래(턱끝): |dy| 0.90→1.0 페더


def read_frame(idx):
    cap = cv2.VideoCapture(SRC)
    i = 0
    fr = None
    while True:
        ok, f = cap.read()
        if not ok:
            break
        if i == idx:
            fr = f
            break
        i += 1
    cap.release()
    assert fr is not None
    return cv2.cvtColor(fr, cv2.COLOR_BGR2RGB)


def main():
    fr = read_frame(FRAME)
    x0, y0, x1, y1 = BOX
    crop = fr[y0:y1, x0:x1]
    Hc, Wc = crop.shape[:2]
    assert (Wc, Hc) == (84, 114)

    # 1) 영상 압축 노이즈만 살짝 줄이고 Lanczos 로 업스케일
    den = cv2.fastNlMeansDenoisingColored(cv2.cvtColor(crop, cv2.COLOR_RGB2BGR), None, 2.2, 2.2, 5, 11)
    den = cv2.cvtColor(den, cv2.COLOR_BGR2RGB)
    up = cv2.resize(den, (OUT_W, OUT_H), interpolation=cv2.INTER_LANCZOS4).astype(np.float32) / 255.0
    W, H = OUT_W, OUT_H
    xs = (np.arange(W, dtype=np.float32)[None, :] + 0.5) / W
    ys = (np.arange(H, dtype=np.float32)[:, None] + 0.5) / H

    # 2) 톤 보정 — 감마로 그늘진 얼굴을 끌어올리고, 밝은 왼쪽 볼이 #d7aa93 이 되도록 채널별 게인
    g = np.power(np.clip(up, 0, 1), 0.82)
    cx0, cy0, cx1, cy1 = CHEEK_BOX
    cheek_raw = fr[cy0:cy1, cx0:cx1].astype(np.float32) / 255.0
    cheek_up = np.power(cheek_raw, 0.82).reshape(-1, 3).mean(axis=0) * 255.0
    gains = TARGET_SKIN / np.maximum(cheek_up, 1.0)
    g = np.clip(g * gains, 0, 1)
    # 하이라이트가 날아가지 않게 부드러운 롤오프 + 채도 아주 살짝 정리
    g = np.where(g > 0.85, 0.85 + (1 - np.exp(-(g - 0.85) / 0.15)) * 0.15, g)
    lum = (0.299 * g[..., 0] + 0.587 * g[..., 1] + 0.114 * g[..., 2])[..., None]
    g = np.clip(lum + (g - lum) * 0.98, 0, 1)

    # 3) 이목구비 선명하게 — 약한 CLAHE + 언샤프
    lab = cv2.cvtColor((np.clip(g, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2LAB)
    lab[..., 0] = cv2.createCLAHE(clipLimit=1.1, tileGridSize=(4, 6)).apply(lab[..., 0])
    g = cv2.cvtColor(lab, cv2.COLOR_LAB2RGB).astype(np.float32) / 255.0
    blur = cv2.GaussianBlur(g, (0, 0), 1.8)
    g = np.clip(g + (g - blur) * 0.40, 0, 1)

    # 4) 얼굴 테두리에 걸친 머리카락(위 이마 앞머리 가닥· 양 관자놀이 옆머리)은 주변 피부로 채워 지운다.
    #  · 이목구비(눈·눈썹·입·콧구멍)는 모두 안쪽에 있으므로 r>0.64 이면서 저채도(R-B<0.205)·어두운(luma<0.46)
    #    픽셀 중 바깥 테두리(r>0.82)까지 닿는 연결 성분만 머리카락으로 본다.
    #  · 마스크를 살짝 넓혀 cv2.inpaint(Telea)로 주변 피부를 이어 붙이고, inpaint 영역만 부드럽게 섞는다.
    rr = np.sqrt(((xs - 0.5) / 0.5) ** 2 + ((ys - 0.5) / 0.5) ** 2)
    rb_raw = up[..., 0] - up[..., 2]
    lum_raw = 0.299 * up[..., 0] + 0.587 * up[..., 1] + 0.114 * up[..., 2]
    cand = ((rb_raw < 0.205) & (lum_raw < 0.46) & (rr > 0.64)).astype(np.uint8)
    n_lab, lab = cv2.connectedComponents(cand, connectivity=8)
    rim = set(np.unique(lab[rr > 0.82]).tolist()); rim.discard(0)
    hair = np.isin(lab, list(rim)).astype(np.uint8)
    hair = cv2.dilate(hair, np.ones((25, 25), np.uint8), iterations=1)
    g_u8 = (np.clip(g, 0, 1) * 255).astype(np.uint8)
    inp = cv2.inpaint(g_u8, hair, 10, cv2.INPAINT_TELEA).astype(np.float32) / 255.0
    hsoft = cv2.GaussianBlur(hair.astype(np.float32), (0, 0), 4.0)[..., None]
    g = np.clip(g * (1 - hsoft) + inp * hsoft, 0, 1)

    # 5) 알파 마스크 — 얼굴 안쪽 불투명, 가장자리로 갈수록 투명(살색으로 페더)
    #  · 좌우(볼 가장자리)는 |dx| 0.78→1.0, 위(이마: 3D 앞머리 뒤로 숨음)는 |dy| 0.76→1.0,
    #    아래(턱끝)는 |dy| 0.90→1.0 으로 페더 폭을 달리해 입·턱은 또렷하게 둔다.
    dx = (xs - 0.5) / 0.5
    dy = (ys - 0.5) / 0.5
    fx = 1.0 - (np.clip((np.abs(dx) - FEATHER_IN) / (1.0 - FEATHER_IN), 0, 1) ** 2 * (3 - 2 * np.clip((np.abs(dx) - FEATHER_IN) / (1.0 - FEATHER_IN), 0, 1)))
    ft_top = 1.0 - (np.clip((np.maximum(-dy, 0) - FEATHER_TOP) / (1.0 - FEATHER_TOP), 0, 1) ** 2 * (3 - 2 * np.clip((np.maximum(-dy, 0) - FEATHER_TOP) / (1.0 - FEATHER_TOP), 0, 1)))
    ft_bot = 1.0 - (np.clip((np.maximum(dy, 0) - FEATHER_BOT) / (1.0 - FEATHER_BOT), 0, 1) ** 2 * (3 - 2 * np.clip((np.maximum(dy, 0) - FEATHER_BOT) / (1.0 - FEATHER_BOT), 0, 1)))
    alpha = np.clip(fx * ft_top * ft_bot, 0, 1)

    # 6) 얼굴 밖은 RGB 도 피부색으로 채워(알파 0/페더 가장자리 모두 이음새 없이) RGBA 저장
    skin = TARGET_SKIN / 255.0
    rgb = g * alpha[..., None] + skin * (1 - alpha[..., None])
    out = np.dstack([
        (np.clip(rgb, 0, 1) * 255).round().astype(np.uint8),
        (alpha * 255).round().astype(np.uint8),
    ])
    Image.fromarray(out, 'RGBA').save(OUT, optimize=True)

    # 기준점 출력(불투명 얼굴 안쪽): 이마·양 볼·코·입·턱
    for name, (fx, fy) in {'forehead': (500, 402), 'cheekL': (470, 446), 'cheekR': (528, 446), 'nose': (500, 448),
                           'mouth': (500, 466), 'chin': (497, 486)}.items():
        u = (fx - x0 + 0.5) / Wc
        v = (fy - y0 + 0.5) / Hc
        px, py = int(u * W), int(v * H)
        c = out[py - 3:py + 4, px - 3:px + 4, :3].reshape(-1, 3).mean(axis=0)
        a = alpha[py - 3:py + 4, px - 3:px + 4].mean()
        print(f'{name:8s} px=({px},{py}) RGB={c.round(0)} alpha={a:.2f}')
    print('saved', OUT, OUT_W, OUT_H, 'RGBA  gains', gains.round(3), 'alpha mean', round(float(alpha.mean()), 3))


if __name__ == '__main__':
    main()
