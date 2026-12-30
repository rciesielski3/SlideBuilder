# Slide Builder

Build a playground slide from snap-together pieces, send a rider down it and score the run. 2D side-view mobile game: TypeScript, Vite, Phaser 4, Capacitor 9. Android first.

## Requirements

- Node 24 (`.nvmrc`), pnpm 10 (`corepack enable`)
- [gitleaks](https://github.com/gitleaks/gitleaks#installing) (pre-commit hook)
- Android builds: JDK 21, Android Studio 2026.1.4 or newer, SDK 37

## Start

```bash
nvm use
corepack enable
pnpm install
pnpm dev          # http://localhost:5173
pnpm verify       # the quality gate
pnpm sim:report   # random-track outcome, score and dismount stats, args: [seed] [count]
pnpm levels:report   # full enumeration of legal tracks per level: star shares, thresholds, reference, random share = mean 3-star share over lengths 1..budget; args: [level id...] [--suggest]
pnpm exec jiti scripts/w3-three-star-tracks.ts   # stored 3-star tracks of a world (also w1, w2) in src/content/fixtures; the check that later worlds do not repeat them reads these
pnpm exec playwright install chromium && pnpm test:e2e
pnpm measure:crash # crash computation time, needs the Chromium above; --device for a phone, see Android
```

`pnpm test:e2e` builds this worktree and serves it on a port derived from the worktree path (4173 on CI) for the e2e build and on the next port for a second server with the plain production build (`e2e/production.spec.ts`: sound, switches and unfinished content in the bundle the player gets); it never reuses a running server. If the port is taken the run fails: stop that server or set `E2E_PORT` (1024-65535).

## Controls

Add up to 12 pieces from the bottom bar, undo the last one, then press Ride. A tap during the ride or the crash skips to the score. On the result screen, after half a second, Levels returns to the level select, Fix track returns to the editor with the track kept, and Next starts the next unlocked level. The game opens on the home screen (Play, then a world, then a level). The gear on the home screen opens the settings: language, sound and vibration switches (both on by default), progress reset and About. Android back steps one screen up, and on the home screen a second press exits.

## Android

Debug builds install as `com.adateo.slidebuilder.dev` ("Slide Builder Dev") next to the Play version. Purchases do not work in them.

Release signing reads the `UPLOAD_STORE_FILE`, `UPLOAD_STORE_PASSWORD`, `UPLOAD_KEY_ALIAS` and `UPLOAD_KEY_PASSWORD` Gradle properties (keep them in `~/.gradle/gradle.properties`, never in the repo). Without all four, release builds are unsigned.

Day to day:

```bash
pnpm cap:sync     # build + copy web assets into android/
pnpm cap:open     # run on a device or emulator from Android Studio
```

Ride and ragdoll computation time (`rideMs` and `ragdollMs`), not part of the gate:

```bash
pnpm measure:crash            # desktop Playwright Chromium (install it first, see Start) at 1x, 4x and 6x CPU throttling
pnpm measure:crash --device   # attached phone over adb; set ANDROID_SERIAL if several are attached
```

`--device` installs a debuggable e2e build, then reinstalls the normal web assets in a non-debuggable, debug-signed APK. It needs `adb` on `PATH`, and `ANDROID_HOME` or `android/local.properties` for Gradle. Keep the phone unlocked. It installs `com.adateo.slidebuilder.dev` and leaves the Play version alone. Gradle needs JDK 21 or newer in `JAVA_HOME` (Android Studio's bundled JBR works). Capacitor enables WebView debugging only when `SLIDE_WEBVIEW_DEBUG=1` is set during `cap sync`, but WebView itself always allows it in a debuggable APK, including a plain `installDebug`.

## Release

`Android` workflow (manual dispatch) runs the full `CI` workflow alongside building a signed AAB, checks the upload certificate and, when `dry_run` is off on `main`, uploads to the closed (`alpha`, default) or internal track with the release notes (only if `CI` passed) and tags `build-<versionCode>`.

Needs a GitHub environment `release` (restricted to `main`, so dry runs also run from `main`) holding secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `PLAYSTORE_SERVICE_ACCOUNT_JSON` and variable `ANDROID_UPLOAD_SHA1`. The first AAB is uploaded by hand in Play Console.

Bump before each upload: `pnpm version:bump patch`. Then add `release-notes/<version>/whatsnew-pl-PL` and `whatsnew-en-US` (up to 500 characters each); publishing fails without them.

## Architecture

- `src/core`: track geometry, ride simulation (fixed timestep, deterministic), scoring. No engine or platform imports.
- `src/render`: Phaser scenes that draw the core state and forward input.

See `AGENTS.md` for commands, conventions and the agent roster.

## Licence

Copyright (c) 2026 Adateo Rafał Ciesielski. All rights reserved. The source is published for portfolio viewing only; see `LICENSE`.
