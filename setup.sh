#!/usr/bin/env bash
# 🔱 MUSASHI BOT · setup.sh — تشغيل شامل بضغطة واحدة على الاستضافات (Pterodactyl وغيرها)
# اضبط Startup في اللوحة على: bash setup.sh
set -e
cd "$(dirname "$0")"

echo "🔱 [MUSASHI] تجهيز البوت والموقع..."

if [ ! -d node_modules ] || [ ! -x node_modules/.bin/semver ] && [ ! -d node_modules ]; then
  echo "📦 [MUSASHI] تنصيب اعتماديات البوت..."
  npm install --omit=dev
fi

if [ ! -f web/dist/index.html ]; then
  echo "🌐 [MUSASHI] بناء واجهة الموقع..."
  (cd web && npm install && npm run build)
fi

echo "🚀 [MUSASHI] بدء التشغيل..."
exec npm start
