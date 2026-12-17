#!/usr/bin/env bash
# فك أصول الصور (.b64 → .png) قبل بناء APK — الأصول محفوظة نصيًا في المستودع
# لأن رفع الملفات الثنائية غير متاح في أدوات المشروع (نفس نمط manga-site).
set -euo pipefail
cd "$(dirname "$0")"
find assets-b64 -name '*.png.b64' | while read -r f; do
  rel="${f#assets-b64/}"
  out="app/src/main/res/${rel%.b64}"
  mkdir -p "$(dirname "$out")"
  base64 -d "$f" > "$out"
  echo "decoded $out"
done
