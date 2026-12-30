@AGENTS.md

# Working rules

## Orchestration

The main session is the orchestrator and delegates by agent role.

1. Read the current milestone and task in the project plan (path in `CLAUDE.local.md`) before starting.
2. Break the task into small, independently verifiable steps with acceptance criteria (AC).
3. Delegate implementation to `implementer`, tests and gate runs to `qa-engineer`, review to `reviewer`.
4. Loop implement, test, `pnpm verify`, review until every AC is met, the gate is green and the reviewer approves.
5. Stop and ask only when a human check is required (game feel, device test), an AC is ambiguous, docs are unreachable, or a decision is irreversible.

## Definition of done

- Every AC has a test; new `src/core` code is covered by unit tests.
- `pnpm verify` and `pnpm test:e2e` pass.
- `reviewer` returned APPROVE on the final diff.
- Plan and status updated outside the repo (see `CLAUDE.local.md`).

## Workflow

- Never commit to `main`. Work on a branch and open a PR.
- Never push or merge without asking.
- Update the README when setup or commands change.

## Repo policy

- Code and tooling only. Plans, specs, concept notes and progress logs never go into this repo.
- Do not commit personal overrides (`CLAUDE.local.md`, `.claude/settings.local.json`).
- No narrative comments. Comment only a non-obvious "why".
- DRY, KISS, YAGNI. Smallest change that meets the AC.
- Justify every new dependency in the commit body.
- Never invent APIs or payloads. Verify against official docs (Phaser, Capacitor, Vite); if unreachable, ask.
- Never read `.env`, keystores or signing properties. Never log or print secrets.
- e2e only ever tests its own worktree's build: never reuse an existing server, never hardcode a shared port; override the port with `E2E_PORT`.

## Commits

- Conventional Commits per `commitlint.config.mts`: `type(scope): subject`.
- No AI attribution, `Co-Authored-By`, session links, or "Generated with" footers.
- Use the local git identity. Never change git config.

## Quality gate

`pnpm verify` must pass before every commit; husky runs it on pre-push.
