"""Vẽ ảnh bìa minh hoạ cho chiến dịch mẫu (seed) – ảnh tự vẽ: không bản quyền, không người thật.

Chỉ chạy khi muốn vẽ lại (cần Pillow, KHÔNG có trong requirements – backend không dùng lúc chạy):

    pip install pillow
    python -m app.scripts.seed_assets.make_covers

Muốn dùng ảnh thật: thay file PNG/JPG trong thư mục covers/ (giữ nguyên tên, ≤ 5 MB, ảnh ngang
16:9). Không dùng ảnh nhận ra được người nhận hỗ trợ – ảnh bìa là công khai.
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

W, H = 960, 540
OUT = Path(__file__).parent / "covers"


def _gradient(top: tuple, bottom: tuple) -> Image.Image:
    img = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(img)
    for y in range(H):
        t = y / (H - 1)
        d.line([(0, y), (W, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    return img


def _soft_circles(img: Image.Image, color: tuple, items) -> None:
    """Vòng tròn mờ trang trí nền. Chỉ làm mờ mặt nạ alpha rồi tô màu trơn → không bị viền tối
    (làm mờ thẳng lớp RGBA sẽ kéo màu đen của vùng trong suốt vào mép)."""
    mask = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(mask)
    for x, y, r, a in items:
        d.ellipse([x - r, y - r, x + r, y + r], fill=a)
    img.paste(Image.new("RGB", (W, H), color), (0, 0), mask.filter(ImageFilter.GaussianBlur(18)))


def _heart(d: ImageDraw.ImageDraw, cx: int, cy: int, s: int, fill) -> None:
    d.ellipse([cx - s, cy - s * 0.75, cx, cy + s * 0.25], fill=fill)
    d.ellipse([cx, cy - s * 0.75, cx + s, cy + s * 0.25], fill=fill)
    d.polygon([(cx - s * 0.97, cy - s * 0.1), (cx + s * 0.97, cy - s * 0.1), (cx, cy + s * 1.05)], fill=fill)


def _shadow(img: Image.Image, box, radius=28, offset=(10, 14)) -> None:
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [box[0] + offset[0], box[1] + offset[1], box[2] + offset[0], box[3] + offset[1]],
        radius=radius, fill=45)
    img.paste(Image.new("RGB", (W, H), (0, 0, 0)), (0, 0), mask.filter(ImageFilter.GaussianBlur(14)))


def hospital() -> Image.Image:
    """Viện phí chạy thận – bệnh viện + chữ thập + trái tim."""
    img = _gradient((204, 251, 241), (94, 196, 182))
    _soft_circles(img, (255, 255, 255), [(150, 110, 120, 120), (820, 420, 160, 90)])
    _shadow(img, (300, 150, 660, 470))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([300, 150, 660, 470], 28, fill=(255, 255, 255))
    d.rectangle([300, 150, 660, 210], fill=(13, 148, 136))
    for i in range(3):
        for j in range(2):
            x, y = 330 + i * 110, 250 + j * 100
            d.rounded_rectangle([x, y, x + 70, y + 60], 10, fill=(204, 251, 241))
    d.rounded_rectangle([445, 380, 515, 470], 10, fill=(13, 148, 136))
    d.rounded_rectangle([460, 60, 500, 140], 8, fill=(239, 68, 68))
    d.rounded_rectangle([440, 80, 520, 120], 8, fill=(239, 68, 68))
    _heart(d, 760, 200, 46, (244, 114, 182))
    return img


def school() -> Image.Image:
    """Tiếp sức đến trường – chồng sách, bút chì, mũ tốt nghiệp."""
    img = _gradient((254, 243, 199), (251, 191, 36))
    _soft_circles(img, (255, 255, 255), [(820, 100, 130, 110), (120, 450, 150, 90)])
    _shadow(img, (250, 300, 710, 470), radius=16)
    d = ImageDraw.Draw(img)
    books = [((250, 400, 710, 470), (59, 130, 246)), ((280, 340, 680, 400), (16, 185, 129)),
             ((300, 280, 660, 340), (239, 68, 68))]
    for box, color in books:
        d.rounded_rectangle(box, 12, fill=color)
        d.rectangle([box[0] + 20, box[1] + 14, box[2] - 20, box[1] + 22], fill=(255, 255, 255))
    d.polygon([(480, 130), (640, 195), (480, 260), (320, 195)], fill=(30, 41, 59))
    d.rectangle([400, 205, 560, 255], fill=(30, 41, 59))
    d.line([(640, 195), (640, 265)], fill=(250, 204, 21), width=6)
    d.ellipse([630, 260, 650, 280], fill=(250, 204, 21))
    d.polygon([(760, 470), (800, 470), (800, 250), (760, 250)], fill=(250, 204, 21))
    d.polygon([(760, 250), (800, 250), (780, 210)], fill=(253, 230, 138))
    d.polygon([(772, 226), (788, 226), (780, 210)], fill=(30, 41, 59))
    return img


def house() -> Image.Image:
    """Lợp lại mái nhà sau bão – ngôi nhà, mái mới, mưa và nắng sau bão."""
    img = _gradient((186, 230, 253), (125, 211, 252))
    _soft_circles(img, (255, 255, 255), [(200, 120, 110, 140), (330, 100, 90, 140), (760, 110, 100, 120)])
    d = ImageDraw.Draw(img)
    d.ellipse([760, 60, 880, 180], fill=(253, 224, 71))
    for x in range(40, W, 70):
        for y in range(40, 260, 90):
            d.line([(x + (y // 90) * 20, y), (x - 10 + (y // 90) * 20, y + 30)], fill=(255, 255, 255), width=4)
    d.rectangle([0, 460, W, H], fill=(134, 239, 172))
    _shadow(img, (320, 270, 640, 470), radius=8)
    d.rectangle([320, 270, 640, 470], fill=(255, 247, 237))
    d.polygon([(290, 280), (480, 140), (670, 280)], fill=(194, 65, 12))
    for i in range(1, 6):
        x = 290 + i * 63
        d.line([(x, 280), (480 + (x - 480) * 0.25, 160)], fill=(234, 88, 12), width=5)
    d.rounded_rectangle([445, 370, 515, 470], 6, fill=(146, 64, 14))
    d.rounded_rectangle([350, 320, 420, 380], 6, fill=(125, 211, 252))
    d.rounded_rectangle([540, 320, 610, 380], 6, fill=(125, 211, 252))
    return img


def heart() -> Image.Image:
    """Phẫu thuật tim – trái tim lớn + nhịp tim."""
    img = _gradient((252, 231, 243), (244, 114, 182))
    _soft_circles(img, (255, 255, 255), [(160, 140, 140, 120), (820, 420, 160, 100)])
    d = ImageDraw.Draw(img)
    _heart(d, 480, 250, 170, (225, 29, 72))
    pts = [(120, 300), (330, 300), (370, 230), (410, 370), (450, 180), (500, 330), (530, 300), (840, 300)]
    d.line(pts, fill=(255, 255, 255), width=14, joint="curve")
    _heart(d, 800, 140, 34, (255, 255, 255))
    return img


def wheelchair() -> Image.Image:
    """Xe lăn và vật lý trị liệu – xe lăn hình khối đơn giản."""
    img = _gradient((237, 233, 254), (167, 139, 250))
    _soft_circles(img, (255, 255, 255), [(800, 130, 140, 120), (150, 420, 150, 100)])
    d = ImageDraw.Draw(img)
    c = (76, 29, 149)
    d.ellipse([300, 230, 540, 470], outline=c, width=22)
    d.ellipse([400, 330, 440, 370], fill=c)
    d.ellipse([600, 410, 660, 470], outline=c, width=14)
    d.line([(420, 350), (420, 150)], fill=c, width=22)
    d.line([(420, 300), (620, 300)], fill=c, width=22)
    d.line([(620, 300), (630, 420)], fill=c, width=16)
    d.line([(420, 150), (370, 150)], fill=c, width=18)
    d.rounded_rectangle([560, 280, 690, 310], 12, fill=c)
    _heart(d, 760, 200, 40, (255, 255, 255))
    return img


COVERS = {
    "chay-than.png": hospital,
    "den-truong.png": school,
    "mai-nha.png": house,
    "phau-thuat-tim.png": heart,
    "xe-lan.png": wheelchair,
}


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for name, draw in COVERS.items():
        img = draw().quantize(colors=128, method=Image.Quantize.MEDIANCUT)
        path = OUT / name
        img.save(path, optimize=True)
        print(f"{path.name}: {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
