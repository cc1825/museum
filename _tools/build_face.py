"""2026-12-20: 은서 '얼굴 전체' 사진 텍스처 img/candy_face.png 만들기

원본: attachments/2026-12-20/IMG_0041-457f99db9ae849f78422b9cebd82a9b0.mp4 18번째 프레임(t=0.60s)
  — 295프레임 중 정면·환한 미소·선명도(라플라시안 81)·밝기 상위권으로 고른 프레임.
  이전(82×116, 이목구비만)과 달리 **머리 윤곽·이마·양 볼·턱선·목까지 포함한 얼굴 전체**를
  프레임 좌표 (428,345)~(566,548) = 138×203px 에서 자르고, 512×753 로 업스케일해
  3D 머리 구체의 정면 역투영(정사영) 텍스처로 쓴다. (js/avatar.js 가 구면 equirect 캔버스에
  x=-sin(lon)cos(lat), y=sin(lat) 로 역투영하므로, 정면에서 볼 때 사진 비율 그대로 보인다.)
  어두운 실내 조명 → 3D 피부색(#d7aa93 = 215,170,147)에 맞춘 밝고 화사한 살구빛으로 톤 보정하고
  (감마 + 채널별 게인), 머리카락은 3D 머리 재질(#1a1412)에 맞춰 어둡게 정리, 이목구비는 언샤프.
  테두리 페더링은 넣지 않는다(불투명 RGB) — 가장자리 페이드아웃은 avatar.js 가 구면 위
  목/귀 바깥 끝자락에서만 얇게 처리한다.
실행: python3 _tools/build_face.py
"""
import numpy as np
import cv2
from PIL import Image

SRC = '/workspace/attachments/2026-12-20/IMG_0041-457f99db9ae849f78422b9cebd82a9b0.mp4'
FRAME = 18                       # t = 0.60s
BOX = (428, 345, 566, 548)       # 얼굴 전체: 머리 윤곽·이마·볼·턱·목 (138×203)
OUT_W, OUT_H = 512, 753          # 138:203 비율 그대로 (3.71× 업스케일)
OUT = '/workspace/work/museum-deploy/img/candy_face.png'
TARGET_SKIN = np.array([215, 170, 147], np.float32)   # #d7aa93 — 몸 피부 재질과 같은 톤
HAIR_RGB = np.array([26, 20, 18], np.float32)         # #1a1412 — 3D 머리 재질과 같은 톤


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
    # 1) 영상 압축 노이즈만 살짝 줄이고 Lanczos 로 업스케일
    den = cv2.fastNlMeansDenoisingColored(cv2.cvtColor(crop, cv2.COLOR_RGB2BGR), None, 2.2, 2.2, 5, 11)
    den = cv2.cvtColor(den, cv2.COLOR_BGR2RGB)
    up = cv2.resize(den, (OUT_W, OUT_H), interpolation=cv2.INTER_LANCZOS4).astype(np.float32) / 255.0

    # 2) 톤 보정 — 감마로 그늘진 얼굴을 끌어올리고, 밝은 볼이 #d7aa93 이 되도록 채널별 게인
    raw = up.copy()
    H, W = up.shape[:2]
    g = np.power(np.clip(up, 0, 1), 0.82)
    cheek = g[int(0.46 * H):int(0.53 * H), int(0.27 * W):int(0.36 * W)].reshape(-1, 3).mean(axis=0) * 255.0
    gains = TARGET_SKIN / np.maximum(cheek, 1.0)
    g = np.clip(g * gains, 0, 1)
    # 하이라이트가 날아가지 않게 부드러운 롤오프 + 채도 아주 살짝 정리
    g = np.where(g > 0.85, 0.85 + (1 - np.exp(-(g - 0.85) / 0.15)) * 0.15, g)
    lum = (0.299 * g[..., 0] + 0.587 * g[..., 1] + 0.114 * g[..., 2])[..., None]
    g = np.clip(lum + (g - lum) * 0.98, 0, 1)

    # 3) 머리카락 — 원본에서 어두운 부분(머리·눈동자·콧구멍·입안)은 #1a1412 로 정리해 3D 머리와 이어지게
    raw_l = 0.299 * raw[..., 0] + 0.587 * raw[..., 1] + 0.114 * raw[..., 2]
    hm = np.clip((0.34 - raw_l) / 0.18, 0, 1)[..., None]      # raw luma 41 이하 → 1, 87 이상 → 0
    hm = hm * hm * (3 - 2 * hm)
    hair = HAIR_RGB / 255.0
    g = g * (1 - hm) + hair * hm
    # 3-1) 사진 왼쪽 위의 회색·갈색 벽/문틀 배경(피부도 머리도 아닌 저채도 밝은 영역)은 머리카락으로 채워
    #      3D 단발 셸 밖으로 배경이 새어 보이지 않게 한다 (피부는 R-B가 크므로 마스크에서 제외)
    xs = (np.arange(W, dtype=np.float32)[None, :] + 0.5) / W
    ys = (np.arange(H, dtype=np.float32)[:, None] + 0.5) / H
    rb = raw[..., 0] - raw[..., 2]
    bg = ((xs < 0.27) & (ys < 0.70) & (rb < 0.205) & (raw_l > 0.20)).astype(np.float32)
    bg = cv2.GaussianBlur(bg, (0, 0), 2.5)[..., None]
    g = g * (1 - bg) + hair * bg

    # 4) 이목구비 선명하게 — 약한 CLAHE + 언샤프
    lab = cv2.cvtColor((np.clip(g, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2LAB)
    lab[..., 0] = cv2.createCLAHE(clipLimit=1.1, tileGridSize=(4, 6)).apply(lab[..., 0])
    g = cv2.cvtColor(lab, cv2.COLOR_LAB2RGB).astype(np.float32) / 255.0
    blur = cv2.GaussianBlur(g, (0, 0), 1.8)
    g = np.clip(g + (g - blur) * 0.40, 0, 1)

    out = (g * 255).round().astype(np.uint8)
    Image.fromarray(out, 'RGB').save(OUT, optimize=True)
    for name, (cx, cy) in {'forehead': (0.49, 0.25), 'cheekL': (0.32, 0.50), 'cheekR': (0.70, 0.50), 'chin': (0.50, 0.69), 'neck': (0.50, 0.86), 'hair': (0.07, 0.45)}.items():
        px = out[int(cy * OUT_H) - 4:int(cy * OUT_H) + 5, int(cx * OUT_W) - 4:int(cx * OUT_W) + 5].reshape(-1, 3).mean(axis=0)
        print(name, px.round(1))
    print('saved', OUT, OUT_W, OUT_H, 'gains', gains.round(3))


if __name__ == '__main__':
    main()
