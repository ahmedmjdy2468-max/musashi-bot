#!/bin/sh
# MUSASHI on Hugging Face Spaces — يشغّل البوت الأساسي على المنفذ 7860
# شرط HF: يجب أن يستمع شيء على app_port (7860) — خادم ألعاب MUSASHI المدمج يحقق ذلك
# عبر GAMES_PORT=7860 (يُضبط كـ Secret في إعدادات الـ Space).

set -e

REPO_URL="${GH_REPO_URL:-https://github.com/ahmedmjdy2468-max/musashi-bot.git}"
BRANCH="${GH_REPO_BRANCH:-vibe/v6-audit-f8ad31}"
APP_DIR="/app/bot"

if [ -n "$GH_REPO_TOKEN" ]; then
  REPO_URL="https://x-access-token:${GH_REPO_TOKEN}@github.com/ahmedmjdy2468-max/musashi-bot.git"
fi

if [ ! -d "$APP_DIR/.git" ]; then
  echo "[MUSASHI] جارٍ استنساخ المستودع (الفرع: $BRANCH)..."
  git clone --depth 1 -b "$BRANCH" "$REPO_URL" "$APP_DIR"
fi

cd "$APP_DIR"
echo "[MUSASHI] تثبيت المكتبات..."
npm install --omit=dev --no-audit --no-fund

echo "[MUSASHI] تشغيل البوت — كود الربط سيظهر في اللوج بعد الإقلاع"
exec node index.js
