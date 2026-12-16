#!/usr/bin/env python3
"""توليد أيقونات PWA من صورة هوية Musashi (assets/musashi.jpg).
قصّ مربع يبرز الشخصية، وmaskable بحشوة أمان. يتطلب Pillow.
الاستخدام: python3 tools/generate-icons.py  (يكتب في ../icons/)
"""
import os
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "assets", "musashi.jpg")
OUT = os.path.join(ROOT, "icons")


def square_crop(img):
    w, h = img.size
    side = int(min(w, h * 0.52))
    cx, cy = int(w * 0.54), int(h * 0.36)
    left = max(0, min(w - side, cx - side // 2))
    top = max(0, min(h - side, cy - side // 2))
    return img.crop((left, top, left + side, top + side))


def main():
    os.makedirs(OUT, exist_ok=True)
    crop = square_crop(Image.open(SRC).convert("RGB"))
    jobs = [("icon-192.png", 192, 0), ("icon-512.png", 512, 0),
            ("icon-maskable-512.png", 512, 0.12),
            ("apple-touch-icon.png", 180, 0),
            ("favicon-32.png", 32, 0), ("favicon-16.png", 16, 0)]
    for name, size, pad_ratio in jobs:
        if pad_ratio:
            inner = int(size * (1 - 2 * pad_ratio))
            img = Image.new("RGB", (size, size), (20, 14, 6))
            img.paste(crop.resize((inner, inner), Image.LANCZOS),
                      ((size - inner) // 2, (size - inner) // 2))
        else:
            img = crop.resize((size, size), Image.LANCZOS)
        path = os.path.join(OUT, name)
        img.quantize(colors=256, method=Image.MEDIANCUT).save(
            path, "PNG", optimize=True)
        print(name, img.size, os.path.getsize(path), "bytes")


if __name__ == "__main__":
    main()
