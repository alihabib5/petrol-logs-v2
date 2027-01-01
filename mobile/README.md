# Safri for Android and iPhone

The app carries the website's own files (`app.html`, `js`, `css`, `img`) in a Capacitor shell. Change Safri in those files; this folder only adds what a phone needs.

| File | What it does |
|---|---|
| `scripts/build-web.mjs` | Builds `www/` from the website. Stops if `app.html` no longer looks as expected |
| `src/native.js` | Starts first: tokens, records, file saving, Back button, status bar |
| `src/vault.js` | A second copy of the records in private files, in case Android clears web storage |
| `src/secrets.js`, `SecretBox.java`, `SafriPlugin.swift` | Sign-in tokens, encrypted in the Android Keystore or the iPhone Keychain |
| `src/google.js`, `SafriPlugin.java` | Google sign-in through the phone, and "Save to" for a backup |
| `ios/App/` | The iPhone app. `App.xcodeproj` is for Xcode; `Package.swift` and `xtool.yml` are for xtool |
| `store/` | Play Store listing text, Data safety answers, notes for the reviewer |

The website and the app share one switch, `js/core/platform.js`. In a browser it is off and nothing changes.

## Tools

A full Java 17 (a JDK), the Android SDK (platform 37) and Node. The project uses Gradle 9.4.1 with Android Gradle plugin 9.2.1; `android/build.gradle` holds Capacitor's modules to the same plugin and to Java 17.

## Build and test

Set `JAVA_HOME` and `ANDROID_HOME`, then in this folder:

```
npm ci
npm test
npm run sync
sh scripts/gradle.sh assembleDebug
```

The test app is `android/app/build/outputs/apk/debug/app-debug.apk`.

## Google sign-in

It works only after an **Android** OAuth client exists in the same Google Cloud project as the website's client: package `app.vercel.safri` plus the SHA-1 of the key that signed the app. Three are needed: the debug key, the upload key, and **Google Play's own signing key** (Play Console > App integrity). Without the last one sign-in works on your desk and fails from the store. Then add the client ID that Google's tokens report (`aud`) to `GOOGLE_CLIENT_IDS` in `api/_shared.mjs` and `supabase/functions/track-signin/index.ts`. Client IDs are public.

`sh scripts/gradle.sh signingReport` shows the SHA-1. Until then the app says Google sign-in is not ready, and email sign-in and offline use work.

## Release

1. Make the upload key once, in Android Studio (Build > Generate Signed App Bundle). You choose the password. Keep the key and password outside this folder, with a copy in a safe place.
2. Create `android/keystore.properties` (ignored by Git) with `storeFile`, `storePassword`, `keyAlias`, `keyPassword`.
3. Raise `versionCode` in `android/app/build.gradle`.
4. `npm run sync`, then `sh scripts/gradle.sh bundleRelease`.
5. Run the store check: `bash <app-store-compliance>/agent-os/hooks/app-store-compliance-guard.sh <this folder>`. Update `.app-review-readiness.json`; a check marked `fail` stops it.

## iPhone

Xcode runs only on a Mac, so GitHub's Mac builds the app (`.github/workflows/iphone.yml`): on a push to `android-app`, on a pull request, or by hand from the Actions tab once the file is on `main`. It gives `Safri-unsigned.ipa` and a picture of the first screen in the simulator.

**Put it on your iPhone with [xtool](https://github.com/xtool-org/xtool).** On Windows xtool runs inside WSL. Sign in to your own Apple account when `xtool setup` asks, connect the iPhone by cable, then:

```
xtool install Safri-unsigned.ipa
```

With a free Apple account the app stops opening after 7 days and has to be installed again.

**Building with xtool alone** (`xtool dev build --ipa` in `ios/App`) also needs Swift and the Xcode `.xip` from Apple. Its files are ready, but this route has not been tried.

**Google sign-in** needs an **iOS** OAuth client in the same Google Cloud project, bundle ID `app.vercel.safri`. Put its client ID in `IPHONE_CLIENT_ID` (`src/native.js`) and in `GOOGLE_CLIENT_IDS` (`api/_shared.mjs`, `supabase/functions/track-signin/index.ts`). While it is empty the app offers only email sign-in and use without an account. Before the App Store, add a private sign-in choice such as Sign in with Apple: guideline 4.8 asks for one next to Google's.

**App Store.** xtool cannot upload to it. That needs the paid Apple Developer Program and a signed build sent from a Mac runner. Answers for the store forms are in `store/app-store.md`.
