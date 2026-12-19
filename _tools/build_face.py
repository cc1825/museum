"""2026-12-20: 은서 웃는 얼굴 텍스처 img/candy_face.png 만들기

원본: attachments/2026-12-20/IMG_0041-457f99db9ae849f78422b9cebd82a9b0.mp4 18번째 프레임(t=0.60s)
  — 295프레임 중 정면·환한 미소·선명도(라플라시안 81)·밝기 상위권으로 고른 프레임.
  얼굴 영역(프레임 좌표 457,378 ~ 539,494 = 82×116px, 비율 0.703)을 잘라
  3D 얼굴 패치 비율(가로 0.154 × 세로 0.219 = 0.703)에 맞춘 640×912 RGBA 타원 텍스처로 만든다.
  어두운 실내 조명 → 밝고 따뜻한 살구빛으로 톤 보정(피부 보정 + CLAHE + 언샤프)하고,
  가장자리는 타원형 페더링으로 투명하게 두어 3D 피부 재질과 자연스럽게 이어진다.
실행: python3 _tools/build_face.py
"""
import numpy as np
import cv2
from PIL import Image

SRC = '/workspace/attachments/2026-12-20/IMG_0041-457f99db9ae849f78422b9cebd82a9b0.mp4'
FRAME = 18                       # t = 0.60s
BOX = (457, 378, 539, 494)       # 얼굴만: 이마/머리카락 경계 ~ 턱 끝 (82×116, 0.703)
OUT_W, OUT_H = 640, 912          # 3D 얼굴 패치 비율 0.703
OUT = '/workspace/work/museum-deploy/img/candy_face.png'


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
    face = fr[y0:y1, x0:x1].astype(np.float32) / 255.0
    # 1) 노이즈 완화 후 큰 해상도로 업스케일
    face8 = (face * 255).astype(np.uint8)
    face8 = cv2.bilateralFilter(face8, 5, 22, 22)
    up = cv2.resize(face8, (OUT_W, OUT_H), interpolation=cv2.INTER_LANCZOS4).astype(np.float32) / 255.0

    # 2) 밝기·피부톤 보정 — 어두운 실내 영상의 살구빛 → 3D 화면에서 환하게 보이는 warm peach
    #    cheek 기준 (0.62, 0.39, 0.31) → 목표 ≈ (0.83, 0.65, 0.55)
    g = np.power(np.clip(up, 0, 1), 0.80)          # 감마로 중간톤 끌어올림
    gains = np.array([1.03, 1.07, 1.05], np.float32)   # R/G/B 화이트밸런스
    g = np.clip(g * gains, 0, 1)
    # 채도 살짝 낮춰 자연스러운 피부톤
    lum = (0.299 * g[..., 0] + 0.587 * g[..., 1] + 0.114 * g[..., 2])[..., None]
    g = lum + (g - lum) * 0.95
    # 3) 이목구비 선명하게 — LAB L 에 CLAHE + 언샤프
    lab = cv2.cvtColor((np.clip(g, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2LAB)
    lab[..., 0] = cv2.createCLAHE(clipLimit=1.4, tileGridSize=(4, 6)).apply(lab[..., 0])
    g = cv2.cvtColor(lab, cv2.COLOR_LAB2RGB).astype(np.float32) / 255.0
    blur = cv2.GaussianBlur(g, (0, 0), 1.8)
    g = np.clip(g + (g - blur) * 0.38, 0, 1)

    # 4) 타원형 알파 페더링 (가장자리로 갈수록 투명)
    yy, xx = np.mgrid[0:OUT_H, 0:OUT_W].astype(np.float32)
    u = (xx - (OUT_W - 1) / 2) / ((OUT_W - 1) / 2)
    v = (yy - (OUT_H - 1) / 2) / ((OUT_H - 1) / 2)
    rr = np.sqrt(u * u + v * v)
    alpha = np.clip((1.0 - rr) / 0.16, 0, 1)
    alpha = alpha * alpha * (3 - 2 * alpha)

    rgba = np.dstack([(g * 255).astype(np.uint8), (alpha * 255).astype(np.uint8)])
    Image.fromarray(rgba, 'RGBA').save(OUT)
    # 피부톤 확인용 샘플
    for name, (cx, cy) in {'cheekL': (0.24, 0.56), 'cheekR': (0.76, 0.56), 'forehead': (0.5, 0.14), 'chin': (0.5, 0.88)}.items():
        px = rgba[int(cy * OUT_H) - 4:int(cy * OUT_H) + 5, int(cx * OUT_W) - 4:int(cx * OUT_W) + 5, :3].reshape(-1, 3).mean(axis=0)
        print(name, px.round(1))
    print('saved', OUT, OUT_W, OUT_H)


if __name__ == '__main__':
    main()
