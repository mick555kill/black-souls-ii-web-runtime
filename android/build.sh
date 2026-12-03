#!/usr/bin/env bash
# Requires Android SDK build-tools 35, platform android-35, and JDK 17+.
set -eu
cd "$(dirname "$0")/.."
bt="${BUILD_TOOLS:-${ANDROID_HOME:-}/build-tools/35.0.0}"
platform="${ANDROID_JAR:-${ANDROID_HOME:-}/platforms/android-35/android.jar}"
out="${OUT_DIR:-$PWD/android/out}"
mkdir -p "$out"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/assets" "$tmp/classes"
cp -r web adapters vendor game "$tmp/assets/"
sed 's@</html>@<script src="offline.js"></script></html>@' index.html > "$tmp/assets/index.html"
cp android/offline.js "$tmp/assets/"
"$bt/aapt" package -f -M android/AndroidManifest.xml -I "$platform" -A "$tmp/assets" -F "$tmp/base.apk"
if [[ -n "${ECJ_JAR:-}" ]]; then
    java -jar "$ECJ_JAR" -1.8 -proc:none -bootclasspath "$platform:$bt/core-lambda-stubs.jar" -d "$tmp/classes" android/src/io/bs2/runtime/*.java
else
    javac -source 8 -target 8 -bootclasspath "$platform:$bt/core-lambda-stubs.jar" -d "$tmp/classes" android/src/io/bs2/runtime/*.java
fi
"$bt/d8" --min-api 26 --lib "$platform" --output "$tmp" "$tmp"/classes/io/bs2/runtime/*.class
(cd "$tmp" && zip -q base.apk classes.dex)
"$bt/zipalign" -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
keystore="${BS2_KEYSTORE:-$HOME/.android/bs2-debug.keystore}"
if [[ ! -f "$keystore" ]]; then
    mkdir -p "$(dirname "$keystore")"
    keytool -genkeypair -keystore "$keystore" -storepass "${BS2_STOREPASS:-android}" -keypass "${BS2_STOREPASS:-android}" -alias bs2 -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=BS2 Android"
fi
"$bt/apksigner" sign --ks "$keystore" --ks-pass "pass:${BS2_STOREPASS:-android}" --out "$out/BS2-Offline.apk" "$tmp/aligned.apk"
"$bt/apksigner" verify --verbose "$out/BS2-Offline.apk"
