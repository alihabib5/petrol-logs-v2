#!/bin/sh
# Runs Gradle with the tools found on this computer: sh scripts/gradle.sh assembleDebug
cd "$(dirname "$0")/../android" || exit 1
[ -n "$JAVA_HOME" ] || { echo "Set JAVA_HOME to a full Java 17 or newer (a JDK, with jlink)"; exit 1; }
[ -n "$ANDROID_HOME" ] || { echo "Set ANDROID_HOME to the Android SDK folder"; exit 1; }
exec ./gradlew --console=plain "$@"
