#!/usr/bin/env bash
# بناء APK يدويًا بأدوات Android SDK مباشرة (aapt2/javac/d8/zipalign/apksigner)
# بديل عن Gradle عند الحاجة — نفس المصادر والموارد والمانيفست.
# المتطلبات: JAVA_HOME (JDK 17) وANDROID_HOME فيه platforms/android-34
# وbuild-tools/34.0.0. التوقيع debug تجريبي يُولَّد محليًا ولا يُحفظ في المستودع.
set -euo pipefail
cd "$(dirname "$0")"
: "${JAVA_HOME:?اضبط JAVA_HOME على JDK 17}"
: "${ANDROID_HOME:?اضبط ANDROID_HOME على مجلد Android SDK}"
export PATH="$JAVA_HOME/bin:$PATH"
BT="$ANDROID_HOME/build-tools/34.0.0"
ANDROID_JAR="$ANDROID_HOME/platforms/android-34/android.jar"
OUT="app/build/manual"
rm -rf "$OUT" && mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/dex" "$OUT/res"

bash decode-assets.sh >/dev/null
"$BT/aapt2" compile --dir app/src/main/res -o "$OUT/res/res.zip"
"$BT/aapt2" link -o "$OUT/unsigned.apk" -I "$ANDROID_JAR" \
  --manifest app/src/main/AndroidManifest.xml \
  --java "$OUT/gen" --min-sdk-version 24 --target-sdk-version 34 \
  --version-code 1 --version-name 1.0.0 "$OUT/res/res.zip"
"$JAVA_HOME/bin/javac" -encoding UTF-8 -source 17 -target 17 -cp "$ANDROID_JAR" -d "$OUT/classes" \
  "$OUT/gen/com/musashi/manga/R.java" \
  app/src/main/java/com/musashi/manga/MainActivity.java
"$BT/d8" --lib "$ANDROID_JAR" --min-api 24 --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class')
cp "$OUT/unsigned.apk" "$OUT/with-dex.apk"
(cd "$OUT/dex" && zip -q ../with-dex.apk classes.dex)
"$BT/zipalign" -f 4 "$OUT/with-dex.apk" "$OUT/aligned.apk"
if [ ! -f "$OUT/debug.keystore" ]; then
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$OUT/debug.keystore" \
    -storepass android -keypass android -alias androiddebugkey \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Musashi Manga Debug,O=Musashi,C=OM" >/dev/null 2>&1
fi
"$BT/apksigner" sign --ks "$OUT/debug.keystore" --ks-pass pass:android \
  --key-pass pass:android --out "$OUT/musashi-manga.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify --verbose "$OUT/musashi-manga.apk" | sed -n "1,3p"
"$BT/aapt2" dump badging "$OUT/musashi-manga.apk" | sed -n "1,8p"
ls -la "$OUT/musashi-manga.apk"
