# Plan: Run CI and production on the current Node LTS

Author: Etienne van Delden de la Haije. Status: accepted (2026-12-29). Type: chore. Delivery: autonomous. Codex: no.

## Problem

PR CI (`.github/workflows/ci.yml`) runs lint and tests on Node 20. Node 20 reached end of life on 2026-04-30, and `package.json` `engines` asks for `node >=22`. CI therefore tests on a Node the project does not support. The coming release workflow (`release-on-merge`) gates releases on `lts/*`, so PR CI and the release gate test on different Node versions. Production (`Dockerfile`, `config/deploy.yml`) runs Node 22, so a green CI run on a newer Node does not prove the production image works either.

The CI actions are referenced by movable tags (`actions/checkout@v4`, `actions/setup-node@v6`), unlike the herdr-space-finder reference repository, and Dependabot does not watch GitHub Actions at all.

## Proposed outcome

- Both CI jobs run on `lts/*`, the Node the release `check` job uses. Today `lts/*` resolves to Node 26.
- Production builds and runs on Node 26, the same major CI tests on today.
- CI actions are pinned to commit SHAs with version comments, the same pins as herdr-space-finder.
- Dependabot proposes updates for those pins weekly.

## Affected users and systems

- GitHub Actions CI for every push and pull request.
- Dependabot for this repository.
- The production image built by Kamal (`bin/kamal deploy`) and its runtime on the deploy host. Players of City of Brass reach that server; its behaviour must not change.

## Constraints

- Playbook rule 13: `.github/workflows/ci.yml`, `Dockerfile` and `config/deploy.yml` are deployment configuration. Etienne approved changing all three for this change on 2026-12-29. No other permission (rules 8, 9, 11, 12) is needed.
- No deploy. Autonomous delivery ends at a draft PR; the next `bin/kamal deploy` is Etienne's and ships Node 26.
- Configuration has no tests. The proof is checks: a green CI run on `lts/*`, a Node 26 image that builds, and a server in that image that boots.
- The `release-on-merge` plan (step 9) rebases on `main` after this PR merges, and its PR waits for this one.
- Each commit holds one logical change (rule 18).

## In scope

- `ci.yml`: `node-version: lts/*` in both jobs (`lint_js`, `test`).
- `ci.yml`: `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1` and `actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0` in both jobs. Both are the latest releases; both tag refs point at these commits (checked with `gh api`).
- `.github/dependabot.yml`: a `github-actions` entry, directory `/`, weekly, `cooldown: default-days: 7`, in the existing file's quoting style.
- `Dockerfile`: `ARG NODE_VERSION=26`.
- `config/deploy.yml`: `builder.args.NODE_VERSION: "26"`.

## Out of scope

- Running a deploy, or any change on the deploy host.
- `package.json` `engines` (stays `>=22`): no criterion needs it to move.
- `docker-compose.yml`: it builds the `Dockerfile` and inherits the new default.
- Pinning `node-version` to a major in CI, or `lts` in the Docker image.
- Any other workflow (the `release-on-merge` workflows belong to that change).
- Dependency upgrades, including the unused hoisted packages and native newrelic modules.

## Acceptance criteria

- A pull request's CI run shows both "Lint JavaScript" and "Test" green, with `setup-node` reporting Node 26.x from `lts/*`.
- Every `uses:` line in `ci.yml` names a 40-character commit SHA followed by `# v<version>`.
- Dependabot lists `github-actions` as a watched ecosystem, so a newer checkout or setup-node release produces a PR that bumps the SHA and its comment.
- `docker build --platform linux/amd64 .` (the architecture Kamal builds) with no build args produces an image whose `node --version` prints `v26.x`, and the `config/deploy.yml` build arg says the same major as the `Dockerfile` default: `26`.
- A container from that image, with `NODE_ENV=production`, a Redis and a placeholder `ACTIVEPLAY_SECRET`, logs "Server listening at port 5050" and answers `GET /favicon.ico` (the Kamal healthcheck path) with HTTP 200. The New Relic agent loads and logs a missing-license error; that error is expected and does not stop the boot.

## Flagged concerns

- Scope: the Node version, the action pins, the Dependabot entry and the production Node are separable changes. Etienne chose one PR on 2026-12-29. Each lands as its own commit, so a revert stays narrow.
- Version skips: checkout jumps v4 → v7 and setup-node v6 → v7. GitHub Actions majors carry no app code, and CI proves the jump. Side chosen: take the latest, as herdr-space-finder does.
- Drift: CI follows `lts/*` and moves on its own when Node 28 becomes LTS (October 2028); the Docker image stays on 26 until someone edits it. Side chosen: accept the drift. Risks names it.

## Decisions

- Move `ci.yml` from `node-version: 20` to `lts/*` in a separate PR, delivered before `release-on-merge` — so PR CI tests on the Node the release `check` job uses.
- Also pin `actions/checkout` and `actions/setup-node` to SHAs — match herdr-space-finder (same pins and versions as the reference).
- Add a `github-actions` entry to Dependabot — otherwise the SHA pins never get bumps.
- Move the `Dockerfile` (and its `config/deploy.yml` build arg) to Node 26 too — so production runs the Node major CI tests on, instead of 22.
- Deliver autonomously, without Codex — fewer touchpoints for a small config change; a fresh Claude critiques the plan and the Claude reviewer reviews the diff.

## Open questions

None.

## Design

### Domain terms

Not affected: no domain object or term changes; "Node LTS" and "pin" are tooling words, not domain terms.

### Diagrams

Not affected: no objects change.

### Signatures

Not affected: no code changes.

Not checked: ActivePlay is a Node project with no Ruby application code; Steep and rbs_rails do not apply.

### Complexity

Not affected: no request path changes.

### Invariants

- The production Node major equals the major `lts/*` resolves to on the day this merges (26). Enforced by the `Dockerfile` default and the `deploy.yml` build arg, which must agree.
- CI action references are immutable SHAs. Enforced by `ci.yml`; Dependabot keeps them current.

### Alternatives

- Add a Node 22 job to the CI matrix and leave production on 22: rejected by Etienne; it diverges from the release check and keeps production on an older major.
- Change only `node-version`: rejected by Etienne in favour of matching the herdr-space-finder pins.
- Use `node:lts-alpine` in the Dockerfile: rejected (default) because a deploy would then change Node major without a commit.

## Design decisions

- The Docker image pins major 26 explicitly, not `lts`, so a Node major change in production is always a reviewed commit.
- No `architect` agents ran: the change is four YAML/Dockerfile values with no object design to compare.
- `ci.yml` keeps its two jobs, its triggers (`pull_request`, `push`) and `cache: npm`; only the `uses:` refs and `node-version` change.

## Integration points

- GitHub Actions runners and the `actions/checkout` and `actions/setup-node` repositories.
- Dependabot.
- Docker Hub image `node:26-alpine` (exists, checked with `docker manifest inspect`).
- Kamal's remote builder (`ssh://root@192.168.1.102`), which reads `builder.args.NODE_VERSION` at the next deploy. Not exercised by this change.
- The `release-on-merge` branch, which rebases on `main` after this merges.

## Files that change

- `.github/workflows/ci.yml` — `node-version: lts/*` and SHA-pinned actions in both jobs.
- `.github/dependabot.yml` — new `github-actions` entry.
- `Dockerfile` — `ARG NODE_VERSION=26`.
- `config/deploy.yml` — `NODE_VERSION: "26"` under `builder.args`.

## Order of work

No criterion needs a test (configuration only), so the work starts with the change and the checks follow.

1. `ci.yml`: replace `node-version: 20` with `lts/*` in both jobs. Commit: "Run CI on the current Node LTS".
2. `ci.yml`: pin checkout and setup-node to the SHAs above with `# v7.0.1` / `# v7.2.0` comments, in both jobs. Commit: "Pin CI actions to commit SHAs".
3. `dependabot.yml`: add the `github-actions` entry. Commit: "Let Dependabot update GitHub Actions".
4. `Dockerfile` and `config/deploy.yml`: Node 22 → 26. Commit: "Build the production image on Node 26".
5. Local checks on Node 26: `npm ci && npm run lint && npm test`.
6. Docker checks: build the amd64 image, check `node --version` and the native New Relic modules, boot it against Redis and request `/favicon.ico` (see Proof).
7. Lint the YAML: `ruby -ryaml -e 'YAML.load_file(ARGV[0])'` on both `.github` files (or `actionlint` if installed — do not install it).
8. Push, open the draft PR through `deliver`, and confirm both CI jobs pass with Node 26.x in the `setup-node` log.

## Risks

- A Node 26 behaviour change breaks the server in production. Mitigated by the image boot check; residual risk stays until the next deploy, which Etienne runs and watches.
- `@newrelic/native-metrics` and `@newrelic/fn-inspect` are optional native dependencies of `newrelic`. The final stage runs its own `npm ci --omit=dev` without `python3`/`make`/`g++`, and the modules ship only glibc prebuilds while Alpine uses musl. They are therefore probably absent in production today on Node 22 as well; this is an existing condition, not one this change creates. Step 6 checks it on both a Node 22 and a Node 26 image and the PR reports the difference (expected: none).
- setup-node v7 or checkout v7 changes defaults (for example caching or credential persistence). CI's green run in step 8 is the check.
- CI drifts ahead of production when the next Node becomes LTS (see Flagged concerns).
- `release-on-merge` waits on this PR; a stalled review here stalls it.

## Proof

- Both CI jobs green on Node 26 from `lts/*` → check: the PR's CI run; both jobs green and the `setup-node` step log shows `lts/*` resolving to `v26.x`.
- Lint and tests pass on Node 26 locally → check: `node --version` prints `v26.x`, then `npm ci && npm run lint && npm test` exits 0.
- Every `uses:` line is SHA-pinned with a version comment → check: `grep -n 'uses:' .github/workflows/ci.yml` shows only `@<40 hex> # v…` refs, and `gh api repos/actions/checkout/git/ref/tags/v7.0.1 --jq .object.sha` and the setup-node equivalent return the same SHAs.
- Dependabot watches GitHub Actions → check: `.github/dependabot.yml` parses as YAML and holds `package-ecosystem: "github-actions"`; after merge, GitHub's Dependabot page lists the ecosystem.
- Image runs Node 26 on the shipped architecture → check: `docker build --platform linux/amd64 -t activeplay:node26 .` succeeds and `docker run --rm --platform linux/amd64 activeplay:node26 node --version` prints `v26.x`. If amd64 emulation is too slow to finish, build arm64 instead and record the arm64-only limit in the PR.
- Invariant: the `Dockerfile` default and the `deploy.yml` build arg agree, enforced by both files → check: `grep -n 'ARG NODE_VERSION' Dockerfile` and `grep -n 'NODE_VERSION' config/deploy.yml` both show `26`.
- Native New Relic modules unchanged by the upgrade → check: `docker run --rm --platform linux/amd64 activeplay:node26 node -e "require('@newrelic/native-metrics')"`, and the same on an image built with `--build-arg NODE_VERSION=22` (`activeplay:node22`); the PR reports both results.
- Server boots in the image → check: `docker network create ap-node26`, `docker run -d --name ap-redis --network ap-node26 redis:alpine`, `docker run -d --platform linux/amd64 --name ap-node26 --network ap-node26 -p 5050:5050 -e REDISCLOUD_URL=redis://ap-redis:6379/0 -e ACTIVEPLAY_SECRET=placeholder activeplay:node26`; the image sets `NODE_ENV=production`, so the New Relic agent loads; `docker logs ap-node26` shows "Server listening at port 5050" (a New Relic missing-license error is expected); `curl -s -o /dev/null -w '%{http_code}' localhost:5050/favicon.ico` prints `200` (`/ap` exists only with `ENV=development`); then remove both containers, the network and both images. Record it with the `delivery-evidence` script.

Per changed file, the unit tests expected: none. All four files are configuration.

Test setup: Node 26 locally (v26.15.1 is installed), Docker (Rancher Desktop, running), a throwaway `redis:alpine` container, and a placeholder secret. Nothing touches the deploy host.

---
Domain skills applied: dependencies (version skips, Dependabot), rails-ops (deploy safety, by analogy).

## Critique

### Round 1 (claude -p --model opus)

- The `/ap` check cannot pass: `routes/index.js` defines `/ap` only when `ENV=development`, and the image runs production → fixed (boot check and acceptance criterion now request `/favicon.ico`, the Kamal healthcheck path)
- The native-module risk names the wrong stage: the final stage runs its own `npm ci --omit=dev` without a toolchain, and the modules ship glibc-only prebuilds on musl Alpine → fixed (risk rewritten as an existing condition; Proof loads `@newrelic/native-metrics` on Node 22 and Node 26 images)
- The local image is arm64 while Kamal builds amd64 → fixed (proof builds and runs with `--platform linux/amd64`, with an arm64 fallback recorded as a limit)
- The second build with `--build-arg NODE_VERSION=26` proves nothing and does not enforce that the two files agree → fixed (replaced by an `Invariant:` Proof line that greps both files for `26`; dropping the `deploy.yml` arg was not taken, as it changes the agreed scope)
- The boot check does not say what New Relic logs without a license key → fixed (criterion and Proof state the missing-license error is expected and must not stop the boot)

