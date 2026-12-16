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
pnpm sim:report   # random-track outcome and score stats, args: [seed] [count]
pnpm exec playwright install chromium && pnpm test:e2e
```

## Controls

Add up to 12 pieces from the bottom bar, undo the last one, then press Ride. A tap during the ride or the crash skips to the score. On the score screen, after half a second, a tap rides the same track again, and the Build button returns to the editor with the track kept.

## Android

Release signing reads the `UPLOAD_STORE_FILE`, `UPLOAD_STORE_PASSWORD`, `UPLOAD_KEY_ALIAS` and `UPLOAD_KEY_PASSWORD` Gradle properties (keep them in `~/.gradle/gradle.properties`, never in the repo). Without all four, release builds are unsigned.

Day to day:

```bash
pnpm cap:sync     # build + copy web assets into android/
pnpm cap:open     # run on a device or emulator from Android Studio
```

## Release

`Android` workflow (manual dispatch) verifies, builds a signed AAB, checks the upload certificate and, when `dry_run` is off on `main`, uploads to the internal or closed track and tags `build-<versionCode>`.

Needs a GitHub environment `release` (restricted to `main`, so dry runs also run from `main`) holding secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `PLAYSTORE_SERVICE_ACCOUNT_JSON` and variable `ANDROID_UPLOAD_SHA1`. The first AAB is uploaded by hand in Play Console.

Bump before each upload: `pnpm version:bump patch`.

## Architecture

- `src/core`: track geometry, ride simulation (fixed timestep, deterministic), scoring. No engine or platform imports.
- `src/render`: Phaser scenes that draw the core state and forward input.

See `AGENTS.md` for commands, conventions and the agent roster.
