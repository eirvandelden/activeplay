# Delivery account: dependabot-auto-merge

## Delivered

`.github/workflows/dependabot-auto-merge.yml` enables squash auto-merge on a Dependabot PR that is a patch or minor update of one dependency outside the `github_actions` ecosystem. It runs on `pull_request` with no checkout and pins `dependabot/fetch-metadata` v2.5.0 by SHA. Repository settings are not changed.

## Evidence

- `yamllint`, `npm run lint` and `npm test` (29 passing) are green on the final head.
- Preflight, read-only: `allow_auto_merge` false, `allow_squash_merge` false, no branch protection or ruleset on `main`. CI jobs `Lint JavaScript` and `Test` exist.

## Review

Round 1: two settings findings dismissed (Etienne chose protection plus squash, applied after this PR merges), one dead clause fixed, two nits dismissed. Round 2: one nit dismissed as a limitation. No open finding.

## Limitations

- Auto-merge does nothing until Etienne approves the settings payload after this PR merges.
- CI does not boot the server. A merge enabled by `GITHUB_TOKEN` starts no push CI run; consider `strict: true` on the required checks.
- The `fetch-metadata` pin has no update path. `actionlint` is not installed.
