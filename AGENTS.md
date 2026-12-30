# Agents and project facts

Imported by `CLAUDE.md`. Agent definitions live in `.claude/agents/`.

## Agents

| Agent              | Role                                               | Tools                                           | Use when                                      | Returns                                                               |
| ------------------ | -------------------------------------------------- | ----------------------------------------------- | --------------------------------------------- | --------------------------------------------------------------------- |
| `implementer`      | Implements one scoped task against its AC          | read, write, edit, bash                         | writing or changing production code           | files changed, AC mapping, gate result, open questions                |
| `qa-engineer`      | Designs tests for the AC and runs the gate         | read, write, edit, bash                         | after implementation, before review           | AC-to-test mapping, files changed, gate summary, defects              |
| `reviewer`         | Read-only code, architecture and security review   | read-only, bash (git, `pnpm verify`)            | before every commit and before merging a PR   | findings ranked blocker/major/minor, then APPROVE or CHANGES REQUIRED |
| `security-auditor` | Read-only audit of secrets, deps, release, privacy | read-only, bash (`gitleaks`, `pnpm audit`, git) | before a Play release or on sensitive changes | findings by priority with file:line, impact and fix                   |

## Commands

- `pnpm dev`: Vite dev server (desktop browser, hot reload).
- `pnpm verify`: version consistency check, format check, lint, typecheck (app, core, node), unit tests with coverage, build, agent validation.
- `pnpm test:e2e`: Playwright against an e2e build (`--mode e2e`, with debug state) and, for `e2e/production.spec.ts`, against a second server with the plain production build in `dist-production/` (sound, switches, unfinished content).
- `pnpm sim:report [seed] [count]`: outcome, score and dismount stats over seeded random tracks; not part of `verify`.
- `pnpm levels:report [level id...] [--suggest]`: enumerates every legal track of each level in `src/content/worlds` (parallel, minutes for the largest levels); star shares vs difficulty targets, suggested `minScore`, reference and margin, bump-dominance check; `--suggest` prints only the suggested thresholds; not part of `verify`.
- `pnpm measure:crash [--device]`: crash computation time in desktop Chromium (CPU-throttled) or on an attached phone; not part of `verify`.
- `pnpm cap:sync`: build web assets and sync them into `android/`.
- `pnpm cap:open`: open `android/` in Android Studio.
- `pnpm version:check` / `pnpm version:bump <patch|minor|major>`: app version in `android/app/build.gradle` + `package.json`.
- `pnpm fix`: auto-fix lint and formatting.

## Stack

- TypeScript (strict), Vite, Phaser 4, Capacitor 9 (Android first, iOS later), Node 24, pnpm.
- Vitest (unit, `src/core` coverage gate 90%), Playwright (browser smoke), ESLint, Prettier, husky, commitlint, gitleaks.

## Layout

- `src/core/`: game rules, track geometry, ride simulation, scoring. Pure and deterministic; co-located `*.test.ts`.
- `src/render/`: Phaser scenes and drawing. No game rules here.
- `src/platform/` (when needed): adapters for Capacitor plugins (storage, haptics, app lifecycle).
- `src/content/`: world and level data (`worlds/*.json`) and its loader; verified by `src/content/*.test.ts`.
- `e2e/`: Playwright specs. The app exposes `window.slideBuilder` in dev and `--mode e2e` builds only.
- `scripts/`: repo tooling (`check-agents.mjs`, `version.mjs`, `sim-report.ts`, `levels-report.ts`, `levels-shard.ts`, `w1-three-star-tracks.ts`, `w2-three-star-tracks.ts`, `w3-three-star-tracks.ts`, `measure-crash.ts`, `e2e-port.ts`, `e2e-preflight.ts`, `non-debuggable.gradle`).
- `.claude/`: agents, `settings.json`, hooks.

## Conventions

- `src/core` must not import Phaser, `@capacitor/*` or `src/render`, and must not use `Math.random`, `Date.now` or `performance.now` (ESLint + `tsconfig.core.json` enforce it). Inject RNG and clock.
- Ride physics runs on a fixed timestep, so the same track always gives the same result.
- Shared helpers live in `src/core/utils` or `src/render/utils`; reuse before adding.
- Tests are named by behaviour; no snapshot tests.
- Sound and vibration ship on by default in every build; the Sounds and Vibration switches are in Settings. An e2e build (`--mode e2e`) plays only with `?audio=1` and creates no haptics port.
- No network calls, ads, analytics or third-party SDKs in v1 (Google Play Families policy).
  Exceptions: Google Play Billing via `@capgo/native-purchases` (purchases only; still no ads or analytics); two fixed links (contact, privacy policy) handed to the system browser from the grown-ups area, behind the age gate (`src/platform/externalLinks.ts`).
