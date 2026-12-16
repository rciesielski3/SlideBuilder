# Security

## Reporting

Report vulnerabilities privately via GitHub Security Advisories on this repository. Do not open a public issue.

## Scope

The game client, its Android build and the CI/release pipeline. Supported version: the latest release on Google Play.

## Baseline

- v1 makes no network requests and ships no ads, analytics or third-party SDKs.
- Signing keys and the Play service account live only in GitHub secrets and an offline backup, never in the repo.
- gitleaks runs on every commit (pre-commit) and over the full history in CI.
