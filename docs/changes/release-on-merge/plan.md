# Plan: Release on merge

Author: Etienne van Delden de la Haije. Status: accepted (2026-12-29). Type: chore. Delivery: autonomous. Codex: no.

## Problem

Merging a pull request into `main` does not change activeplay's version. `package.json` says `0.6.3`, but no git tag, no GitHub Release and no `CHANGELOG.md` exist. Nobody can tell which version runs in production, or what changed between two deploys.

## Proposed outcome

Every merge to `main` releases a new semver version, `X.Y.Z` with no `v` prefix. Each pull request declares its level in a changelog fragment; a merge without one releases a patch. The release stamps the version into `package.json` and `package-lock.json`, writes `CHANGELOG.md`, deletes the used fragments, tags `X.Y.Z`, moves the bare major tag `X` to it, and creates a GitHub Release with the same notes. activeplay gets this by copying the JS reference implementation byte for byte: `~/Developer/herdr-space-finder` at tag `0.11.1`, commit `d9e2e6ea7a83a3d7f809d1f5950acdc58e8d0eed` (campaign `release-on-merge`, alignment decided 2026-12-20, re-pinned 2026-12-29).

## Affected users and systems

- Etienne and agents who open pull requests: each PR adds `changelog.d/<branch-slug>.md` and never edits `CHANGELOG.md` or a version field.
- GitHub Actions: a new `Release` workflow checks the tip in a read-only job, then pushes a release commit, its `X.Y.Z` tag and the major tag `X` to `main` with `github.token`.
- GitHub Releases of `eirvandelden/activeplay`.
- Dependabot: its merges carry no fragment, so each releases a patch.
- The Docker build of the Kamal deploy: `Dockerfile` copies `package.json` and `package-lock.json` before each `npm ci`, so every release commit invalidates both `npm ci` layers (see `## Risks`).
- Not affected: City of Brass, the running server, the Kamal deploy configuration.

## Constraints

- Copy the reference files byte for byte: `script/semver/**`, `.github/workflows/release.yml`, `test/semver_*`. Only `script/semver/stamp.js`, the surface rules (`script/semver/rules.js`, which calls itself "The one repository-specific file") and test helper lines that name the version file may differ per repository. Every other difference is a deviation, named under `## Design decisions` with its reason.
- Same paths as the reference: `script/semver/`, `test/semver_*`.
- No surface check: activeplay is an app nobody consumes as a library.
- The workflow passes the token through a masked http extraheader (`GIT_CONFIG_*`), never `git remote set-url`. The reference workflow at `0.11.1` already does this.
- A fix that a copy would hold and the reference lacks is never kept silently: it becomes a "Decision needed" for Etienne (port it to the reference, or drop it).
- No new npm dependency (playbook rule 11). The reference uses only `node:` modules.
- activeplay is CommonJS (no `"type"` in `package.json`) with mocha tests. The reference is ESM with `node:test` tests.
- This PR depends on a separate PR, `ci-node-lts`, that moves `ci.yml` from Node 20 to `lts/*`. This PR opens after that one merges, so its CI runs on the Node the release `check` job uses. Etienne chose this on 2026-12-29.
- `main` has no branch protection and no rulesets (checked 2026-12-20), so a `github.token` push of the release commit works. The repository allows only merge commits (no squash, no rebase).
- Approved now (playbook rule 13): adding `.github/workflows/release.yml`. No other workflow file is added or changed.

## In scope

- `script/semver/**` copied from the reference: `check.js`, `finding.js`, `findings.js`, `fragment.js`, `level.js`, `parsers.js`, `release.js`, `repository.js`, `rule.js`, `semver.js`, `shell.js`, `stamp.js`, `surface_change.js`, `version.js`, `bin/release.js`, `bin/surface.js`; `rules.js` as activeplay's own version with no rule.
- `test/semver_*` copied from the reference: the fixture and 18 test files; `test/semver_rules.test.js` as activeplay's own version.
- `.github/workflows/release.yml` copied from the reference, unchanged.
- `changelog.d/README.md` from the reference, adapted (deviation 1).
- `CHANGELOG.md` with the reference header and a `## 1.0.0` baseline entry.
- `package.json` and `package-lock.json` at version `1.0.0`.
- The `test` and `lint` scripts in `package.json` cover the new files.
- A "Releases" section in `AGENTS.md` (`CLAUDE.md` is a symlink to it).
- `GLOSSARY.md` with the release terms.

## Out of scope

- The Changelog check: `.github/workflows/changelog-check.yml` and `test/semver_changelog_check_workflow.test.js` are not copied. `script/semver/bin/surface.js` comes over with `script/semver/**`, but no workflow runs it.
- Any fix to the reference's gaps inside activeplay; each was decided under `## Decisions`.
- Moving `ci.yml` to `lts/*`: the separate `ci-node-lts` PR does it, before this one.
- Any deploy change; releases do not trigger a deploy.
- Tagging old 0.x commits or rewriting history.
- Changes to herdr-space-finder or appkit.
- A fragment for this PR: its change is the `1.0.0` entry.

## Acceptance criteria

- The merge of this PR tags its merge commit `1.0.0` and `1`, and creates the GitHub Release `1.0.0` with the `## 1.0.0` section of `CHANGELOG.md` as notes; the run then reports "nothing to release".
- A later merge of a PR with a `level: minor` fragment on top of `1.0.0` releases `1.1.0`: a `Release 1.1.0` commit on `main`, tags `1.1.0` and `1` on it, `package.json` and both `package-lock.json` version fields say `1.1.0`, `CHANGELOG.md` holds `## 1.1.0 - <date>` with the fragment's sections above `## 1.0.0`, the fragment is gone, and a GitHub Release `1.1.0` carries the same notes.
- A merge with no fragment, such as a Dependabot bump, releases a patch, `1.1.0` to `1.1.1`; its notes list every commit subject since the last release under `### Changed`, newest first: the merge subject, then the PR's own commits, for example `- Merge pull request #72 from eirvandelden/dependabot/npm_and_yarn/express-5.2.2` then `- Bump express from 5.2.1 to 5.2.2` (Etienne kept the merge line on 2026-12-29, `## Decisions`).
- A `minor` and a `major` fragment pending together release `2.0.0`; the notes hold one `### Upgrading` list numbered from 1 across fragments.
- A PR that adds a fragment with `level: huge`, a `major` fragment without `### Upgrading`, a `patch` fragment with `### Upgrading`, a nested fragment such as `changelog.d/sub/x.md`, or a fragment with an `overrides:` entry fails `npm test`, and so fails CI.
- When another push lands on `main` during a release, the release retries on the new tip; after three rejected pushes it fails and origin holds no new tag or commit from it. A push refused for another reason stops the run on the first attempt.
- Running `node script/semver/bin/release.js` outside GitHub Actions refuses and changes nothing.
- A `CHANGELOG.md` heading newer than `package.json`'s version, or a `package.json` version without a heading, fails `npm test`.
- The release workflow runs one at a time, runs lint and tests in a read-only job first, and gives the token only to the release step, as a masked extraheader, never through `git remote set-url`.
- The existing 29 mocha tests still pass, the 156 copied and activeplay `node:test` tests pass, and `npm run lint` covers every new file.

## Decisions

- One release strategy everywhere: appkit's, copied for JS from herdr-space-finder — Etienne asked on 2026-12-20 to "align all projects so they use the same strategy and copy each others ruby or js code whenever possible".
- Re-pin the JS reference to herdr-space-finder tag `0.11.1` (commit `d9e2e6ea7a83a3d7f809d1f5950acdc58e8d0eed`), replacing `90c1ca30` — Etienne chose this on 2026-12-29 because the alignment PR (#10, merge commit `8ed4ec76`, merged 2026-12-21) landed after the old pin.
- Copy reference files byte for byte; only stamp, rules and test helper lines naming the version file may differ; every other difference is named — the copies stay comparable across repositories.
- No surface check in activeplay — it is an app, not something others consume.
- Token through a masked extraheader, never `git remote set-url` — the token never lands in `.git/config`.
- A fix a copy holds that the reference lacks becomes "Decision needed", never a silent divergence — one place to fix, many places to copy.
- Tags are plain `X.Y.Z`, no `v` prefix — Etienne's explicit requirement.
- activeplay starts at version 1.0.0 — it runs in production, so its API is stable enough for 1.x; Etienne kept this on 2026-12-29 over starting at 0.6.3.
- Stamp both `package.json` and `package-lock.json` — `npm ci` never sees a mismatch; the reference's `stamp.js` already does this. Re-confirmed 2026-12-29.
- A Dependabot merge without a fragment releases a patch — re-confirmed by Etienne on 2026-12-29.
- The copy stays JavaScript with npm tests — re-confirmed by Etienne on 2026-12-29.
- Catch an invalid fragment in `npm test` on the PR — reuses CI as it stands, no new workflow.
- Type: chore — no reason given beyond the choice.
- Approved now: adding `.github/workflows/release.yml` — agreed in substance.
- Autonomous delivery without Codex: a fresh Claude critic reads the plan — a contained tooling change. Re-confirmed 2026-12-29.
- Ship on the `0.11.1` pin; copy again after herdr-space-finder releases `major-tag-only-at-tip` — Etienne chose on 2026-12-29; activeplay has no callers of the major tag.
- No hand-made `1.0.0` tag before the merge; the first release run tags the merge commit — Etienne took the default on 2026-12-29; a hand tag breaks the reference's reconcile.
- Copy the whole-history reads of `#releaseCommits` and `subjectsSince` as is, so patch notes hold the merge subject and the PR's commit subjects — Etienne chose on 2026-12-29; the copy stays byte for byte and a fix belongs in the reference first.
- Accept that the release job may release a tip newer than the one the `check` job tested — Etienne took the default on 2026-12-29; the reference behaves the same.
- Move `ci.yml` to `lts/*` in a separate PR (`ci-node-lts`) before this one — Etienne chose on 2026-12-29 so PR CI tests on the Node the release gate uses.

## Open questions

None.

## Design

### Domain terms

No `GLOSSARY.md` exists. These terms come from herdr-space-finder's `GLOSSARY.md` at `0.11.1`, copied verbatim on acceptance, except that **Fragment** drops "and optional `overrides:`" because activeplay has no surface rule an override could name:

- **Fragment**: one pull request's changelog entry, `changelog.d/<branch-slug>.md`: front matter `level: patch|minor|major`, then `### Added`, `### Changed`, `### Fixed`, and for `major` only `### Upgrading`.
- **Level**: `patch`, `minor` or `major`, ranked in that order; the highest level among a release's fragments sets the bump.
- **Release commit**: a commit on `main` with subject `Release X.Y.Z` and body `[skip ci]`, made by the Release workflow.
- **Release point**: a version and the first-parent commit on `main` its tag belongs on: a release commit, the newest tag's commit, or a backfill point.
- **Backfill point**: for a `CHANGELOG.md` version newer than the newest tag and with no tag: the first first-parent commit on `main` whose `package.json` holds that version.
- **Major tag**: the bare tag `N` that points at the newest release `N.y.z`.

The reference's surface terms (Surface, Surface rule, Finding, Floor, Fact, Override, Changelog check) are not copied: nothing in activeplay uses them.

### Diagrams

```mermaid
classDiagram
  class bin_release { <<script/semver/bin/release.js>> }
  class Repository { +publish() Version|null +reconcile() +isUnreleased() bool +latestVersion() Version +subjectsSince(point) string[] +fragments() Fragment[] }
  class Release { +plan(facts)$ Release +notes() string +consumed() string[] }
  class Fragment { +parse(text)$ +validated(text)$ +read(path)$ Fragment +refuseMisplaced(path, dir)$ +validate() }
  class Level { +parse(name)$ Level +compare(other) number }
  class Version { +parse(text)$ Version +bump(level) Version +compare(other) number +majorTag() string }
  class Stamp { <<per repository>> +versionSource() +lockSource() +changelogText() }
  class Rules { <<per repository, activeplay: ALL = []>> }
  class Shell { +call(command) string }
  bin_release --> Repository : publish
  Repository --> Release : plans
  Repository --> Fragment : reads pending
  Repository --> Stamp : writes files
  Repository --> Shell : every git and gh call
  Release --> Level
  Release --> Version
```

`semver.js` re-exports every module, so the surface modules (`Check`, `Finding`, `Findings`, `Parsers`, `Rule`, `SurfaceChange`) load with `bin/release.js` but no release path calls them. `Rules` is read by `Check.between`, `SurfaceChange.between`, `test/semver_fragments.test.js` (the known override ids, none) and `test/semver_rules.test.js`.

The first run after this PR merges (rehearsed on 2026-12-29, see `## Proof`):

```mermaid
sequenceDiagram
  participant W as release.yml (release job)
  participant R as Repository
  participant G as git / gh
  W->>R: publish()
  R->>G: fetch origin main --tags, reset --hard, clean
  R->>G: tag --merged HEAD (none), log --first-parent -- package.json, show sha:package.json
  R->>G: gh release list (none)
  R->>G: update-ref + push refs/tags/1.0.0 at merge commit M
  R->>G: show M:CHANGELOG.md, gh release create 1.0.0
  R->>G: tag -f 1 1.0.0, push --force refs/tags/1
  R-->>W: null ("nothing to release")
```

### Signatures

No new public method. Every file in `script/semver/**` but `rules.js` comes over unchanged, including `stamp.js`: the reference stamps `package.json`, `package-lock.json` and `CHANGELOG.md` in canonical JSON, which is what activeplay needs (both activeplay files are canonical, checked 2026-12-29). `test/semver_fixture.js` already names `package.json` and `package-lock.json`, so its helper lines stay identical too. Public surface as copied:

- `Repository#publish()`, `#reconcile()`, `#isUnreleased()`, `#latestVersion()`, `#subjectsSince(point)`, `#fragments()`.
- `Release.plan`, `Release#notes()`, `#consumed()`; `Fragment.parse`, `.validated`, `.read`, `.refuseMisplaced`, `#validate()`; `Level.parse`; `Version.parse`, `#bump`, `#compare`, `#majorTag`; `Stamp.*`; `Shell#call`; the surface classes as copied.

activeplay's own `script/semver/rules.js`:

```js
/** The surface of activeplay: none. activeplay is an app nobody consumes as a library. The one repository-specific file. */
export const Rules = Object.freeze({
  ALL: Object.freeze([]),
});
```

The only new interfaces are two `package.json` scripts:

- `"test": "mocha test --recursive --ignore 'test/semver_*' && NODE_OPTIONS=--disable-warning=MODULE_TYPELESS_PACKAGE_JSON node --test test/semver_*.test.js"`. `NODE_OPTIONS` reaches the child processes the tests spawn: without it, `test/semver_surface_bin.test.js` `a missing --head fails with a message` fails, because the child's stderr starts with the module-type warning (seen in the 2026-12-29 trial).
- `"lint"`: the current list plus the quoted globs `'script/**/*.js' 'test/semver_*.js'`. npm runs scripts in `sh`, where the unquoted `test/**/*.js` means `test/*/*.js` and misses top-level `test/semver_*` files; quoted, eslint expands them.

Not checked: activeplay is JavaScript; Steep and RBS do not apply. The reference's JSDoc carries the types.

### Complexity

- First run with no tag: the release points are computed twice per attempt (in `reconcile` and for the last point), each time 1 `git log --first-parent -- package.json` plus up to P `git show` calls, P being the first-parent commits that touched `package.json` (29 with this PR's merge); then 1 tag push, 1 `gh release create`, 1 `ls-remote` and 1 forced push for the major tag. About 65 subprocesses, once.
- Each later due run: 1 `gh release list`, 2 full `git log` and a few `tag --merged HEAD` calls for the release points, 1 `ls-remote` per major for stale major tags, 1 `git log` for the subjects, F `git log --diff-filter=A` calls for F fragments, 1 atomic push, 1 forced major tag push and 1 `gh release create`; at most 3 attempts, and a rejected attempt adds 1 `ls-remote` per local `X.Y.Z` tag. The tag count grows by one per merge, Dependabot merges included; only the rollback cost grows with it.
- `npm test` adds 156 `node:test` tests, most with temp git repositories: 2 min 9 s wall time and 22 s user CPU on a loaded laptop in the 2026-12-29 trial.

### Invariants

- The release commit and its tag reach origin together or not at all; enforced by `push --atomic` and `#rollback` in `repository.js`.
- The release commit holds only the stamped paths and `changelog.d/`; enforced by `#verifyCommit`.
- A stamped package file changes only in its version fields; enforced by `Stamp`'s canonical-JSON check.
- A remote tag on another commit stops the run; enforced by `#repair`.
- A major tag never moves backwards; enforced by `#moveMajorTags`, which picks the newest merged release per major.
- `CHANGELOG.md` never repeats a heading; enforced by `Stamp.changelogText`.
- `package.json`'s version has a `CHANGELOG.md` heading and no heading is newer; enforced by `test/semver_changelog_versions.test.js` on every PR.
- Every fragment in `changelog.d/` parses, sits at the top level and names no override; enforced by `test/semver_fragments.test.js` against the empty `Rules.ALL`.
- The token reaches only the release step, as a masked extraheader; enforced by `test/semver_release_workflow.test.js`.
- Each copied file equals the reference at `d9e2e6ea`; enforced by the byte-for-byte check in `## Proof`.

### Alternatives

Round 1 compared A to D for the copy itself; the 2026-12-29 revision added E to G for the surface modules that `0.11.1` brings.

- A — chosen: copy byte for byte, ESM through module syntax detection, no marker file, `npm test` runs mocha and `node --test` in turn, the `1.0.0` baseline reached through the reference's backfill at the merge commit.
- B — a `script/semver/package.json` marker with `{"type": "module"}`. It would silence the spawned `bin/*.js` children, so `semver_surface_bin` would pass without `NODE_OPTIONS`; the test files under `test/` would still warn, which is noise, not a failure. Rejected: one more file in a reference path that the reference does not hold, so every re-copy must keep it.
- C — `.mjs` names, or `"type": "module"` at the root. Rejected: `.mjs` changes every file name and import specifier; a root `"type"` breaks `app.js`, `eslint.config.js` and the CommonJS mocha tests.
- D — the earlier draft: a JS port of appkit with its own design. Rejected by the alignment decision: copy, don't port.
- E — chosen: copy all of `script/semver/**` byte for byte, make `rules.js` activeplay's own with `ALL: []`, copy every surface test that passes with no rule, replace `test/semver_rules.test.js`, skip the Changelog check workflow and its test. One allowed per-repository file differs and one test file is named.
- F — copy only the release modules and edit the `semver.js` barrel to drop the surface exports. Rejected: `semver.js` becomes a deviation, and `test/semver_release_workflow.test.js` and future re-copies must track which files were left out.
- G — copy the Changelog check workflow too. Rejected by the decision "No surface check in activeplay", and by the constraint that no other workflow file is added.

## Design decisions

Differences from the reference, each with its reason:

- Allowed per-repository file: `script/semver/rules.js` holds no rule (see `### Signatures`). With it, `test/semver_fragments.test.js` refuses any `overrides:` entry, because no rule id exists.
- Not copied: `.github/workflows/changelog-check.yml` and `test/semver_changelog_check_workflow.test.js` (decision "No surface check").

Deviations:

1. `changelog.d/README.md`: from the reference, with three changes. The paragraph and example about `overrides:` and the paragraph about the Changelog check go; one sentence states that activeplay has no surface rule, so a fragment holds no `overrides:`. The front-matter sentence keeps `key: value` lines and drops the nesting rule. The last sentence names activeplay's CI job, `"Test"`, instead of `"Lint and test"`. Reason: the README must describe what activeplay's tests enforce and name the job that fails.
2. `test/semver_rules.test.js`: activeplay's own, two tests: `every rule id is unique` (verbatim from the reference) and `activeplay has no surface rule: it is an app nobody consumes as a library` (`Rules.ALL` is empty). Reason: the reference's file tests herdr's `mods` and `shared` rules; 7 of its 10 tests fail with no rule (trial 2026-12-29). It pairs with the per-repository `rules.js`.
3. `package.json` scripts `test` and `lint` differ from the reference's (`node --import ./test/register.js --test test/*.test.js`, `eslint .`). Reason: activeplay is CommonJS with mocha; its 29 mocha tests stay as they are, the herdr stub hooks do not apply, and `NODE_OPTIONS` silences the module-type warning in spawned children (see `### Signatures`).

Questions closed by the re-pin to `0.11.1`, each checked against the code on 2026-12-29:

- Commit subjects for a merge without a fragment: `Repository#subjectsSince` and `Release.plan({subjects})`; rehearsed.
- The moving bare major tag: `#moveMajorTags` and `#moveMajorTag`; rehearsed.
- The extraheader: the reference `release.yml` uses it with no `set-url`, and `test/semver_release_workflow.test.js` `the token reaches git only through a masked extraheader` asserts both. The old deviation in `release.yml` and the old `test/config/release-workflow.test.js` are gone.
- `bin/release.js` refuses to run outside GitHub Actions; `test/semver_bin.test.js` `bin/release.js refuses outside GitHub Actions`.
- The push retries only on a `fetch first` or `non-fast-forward` rejection of `main` (`#isLostRace`).
- Nested and misplaced fragments are refused (`Fragment.refuseMisplaced`, `test/semver_fragments.test.js`).
- Tags count only when merged into `HEAD` (`tag --merged HEAD`); backfill points use `log --first-parent`.
- `HEAD^` equals the fetched `origin/main` by construction: each attempt resets to it right before the commit. Only version fields change: `Stamp` refuses a non-canonical file and rewrites only `version`.
- What stays open of the old safety list is the whole-history read, accepted under `## Decisions`.

Defaults chosen without asking (Type: chore):

- `CHANGELOG.md` takes the reference's header (title, Keep a Changelog and semver line, release line) with its last sentence reading "The Release workflow cuts one on each merge to `main`." and one entry, `## 1.0.0 - <date the entry is written>`, `### Changed`, `- Every merge to main releases a version from changelog.d fragments. 1.0.0 renumbers the code that ran in production as 0.6.3.` No 0.x headings: backfill would try to tag them.
- This PR adds no fragment: a fragment would stay pending after the `1.0.0` backfill and appear in `1.0.1`.
- `AGENTS.md` gains a "Releases" section after the reference's: a merge to `main` releases a version; the Release workflow stamps `package.json`, `package-lock.json` and `CHANGELOG.md` in a `Release X.Y.Z` commit, tags it `X.Y.Z`, moves the major tag `X` and creates a GitHub Release; a PR adds `changelog.d/<branch-slug>.md`, and a merge without one releases a patch with the commit subjects as notes; each release moves the major tag (`1`) to the newest release of its major, so a clone that holds it fetches tags with `--force`; `script/semver/bin/release.js` refuses to run outside GitHub Actions; adding a ruleset or branch protection on `main` needs GitHub Actions as a bypass actor, or the release push fails. Its "Commands" block notes that `npm test` runs mocha, then `node --test` for `test/semver_*`, and gives the single-file command `NODE_OPTIONS=--disable-warning=MODULE_TYPELESS_PACKAGE_JSON node --test test/semver_<name>.test.js`.
- Keep the merge method at merge commits: a rebase merge would put `1.0.0` on an inner PR commit (rebase and squash are off today).

Conflict with `## Decisions`: the earlier decision to hand-tag `1.0.0` before the merge is replaced by the backfill. The version stays `1.0.0`; the tag moves from the pre-merge tip to the merge commit. Etienne kept no hand tag on 2026-12-29 (`## Decisions`).

## Integration points

- GitHub Actions (`release.yml`), `github.token` with `contents: write` in the release job only.
- `gh release list|create`.
- Git remote `origin` on GitHub: the `main` branch, `X.Y.Z` tags and the forced major tag `X`.
- `ci.yml` runs the new tests through `npm test` and the new files through `npm run lint`, unchanged.

## Files that change

- `script/semver/{check,finding,findings,fragment,level,parsers,release,repository,rule,semver,shell,stamp,surface_change,version}.js`, `script/semver/bin/{release,surface}.js` — new, byte for byte from the reference.
- `script/semver/rules.js` — new, activeplay's own, no rule.
- `test/semver_fixture.js`, `test/semver_{backfill,bin,changelog_versions,check,findings,fragment,fragments,level,parsers,release,release_acceptance,release_workflow,repository,rule,stamp,surface_bin,surface_change,version}.test.js` — new, byte for byte from the reference.
- `test/semver_rules.test.js` — new, deviation 2.
- `.github/workflows/release.yml` — new, byte for byte from the reference.
- `changelog.d/README.md` — new, from the reference with deviation 1.
- `CHANGELOG.md` — new, header and the `1.0.0` entry.
- `package.json` — version `1.0.0`; `test` and `lint` scripts (deviation 3).
- `package-lock.json` — both version fields `1.0.0`.
- `AGENTS.md` — new "Releases" section and the `npm test` note.
- `GLOSSARY.md` — new, the six terms above.

## Order of work

1. Run `npm ci` in the worktree, so tests use the lockfile's mocha 12, not the main checkout's `node_modules`. Copy the reference test files byte for byte (all `test/semver_*` but `semver_rules` and `semver_changelog_check_workflow`); run `node --test test/semver_*.test.js` and watch them fail (no `script/semver/`).
2. Copy `script/semver/**` byte for byte, then write activeplay's `rules.js`. The unit, fixture, stamp and surface tests pass; `semver_changelog_versions` (no `CHANGELOG.md`) and `semver_release_workflow` (no `release.yml`) still fail, and `semver_surface_bin` fails on the warning until step 5. `semver_fragments` passes with nothing to check while `changelog.d/` is untracked, so it proves nothing until step 4.
3. Write `test/semver_rules.test.js` (deviation 2); it passes against the new `rules.js`.
4. Stamp `package.json` and `package-lock.json` to `1.0.0` (canonical JSON, `JSON.stringify(x, null, 2) + "\n"`), add `CHANGELOG.md`, `changelog.d/README.md` and `.github/workflows/release.yml`; `git add` them, and check that `git ls-files changelog.d` prints `changelog.d/README.md`, because the release and `semver_fragments` read only tracked files.
5. Change the `test` and `lint` scripts; run `npm test` and `npm run lint`: 29 mocha and 156 `node:test` tests pass, lint exits 0.
6. Add the `AGENTS.md` section and `GLOSSARY.md`.
7. Verify the byte-for-byte copy (see `## Proof`).
8. Rehearse the first runs by hand, as the plan stage did on 2026-12-29: a scratch bare origin cloned from this repository with `main` as its HEAD; this branch merged into `main` with `--no-ff`; in a second clone with `commit.gpgsign=false`, `tag.gpgsign=false` and a local user name and email, run `GITHUB_ACTIONS=true node script/semver/bin/release.js` (the script refuses without it). `gh` on `PATH` is a stateful shim in the scratchpad: `gh release list` prints the tags it created so far (none at first); `gh release create` appends its arguments to a log file. Expect `nothing to release`, `git ls-remote --tags <scratch origin>` showing `1` and `1.0.0` on the merge commit, and one `create 1.0.0` line in the log with the `## 1.0.0` section as notes. Then merge a `level: minor` fragment: expect `released 1.1.0`. Then merge a commit with no fragment: expect `released 1.1.1`, its notes the commit subjects, and `1` on the `Release 1.1.1` commit. Record the evidence.
9. Before `deliver` opens the pull request: wait until the `ci-node-lts` PR has merged, rebase this branch on `origin/main` (`sync` skill), and run step 5 again.

## Risks

- The release job pushes to `main`. The reference's `--atomic` push, `#verifyCommit`, canonical stamping and rollback guard it; its remaining gap is the whole-history read, accepted under `## Decisions`.
- GitHub refuses a `github.token` tag push to a commit older than the tip of `main` when a workflow file changed between that commit and the tip (seen in herdr-space-finder run 50823963402). activeplay's first run tags its merge commit while it is the tip, so it is safe; it fails only if another merge that changes a workflow file lands before the first release run. Then both the `1.0.0` tag that `#repair` pushes and the major tag `1` point at an older commit. The reference fix in herdr-space-finder's `major-tag-only-at-tip` covers only the major tag; the `X.Y.Z` tag stays a gap in the reference too.
- This PR waits for `ci-node-lts` to merge. If that PR stalls, this one stays undelivered; it does not fall back to Node 20.
- Each detected ESM file is parsed twice, and the release job log shows a `MODULE_TYPELESS_PACKAGE_JSON` warning. Harmless.
- The first release run must find no `X.Y.Z` tag, no `Release X.Y.Z` subject in history, and no earlier first-parent commit whose `package.json` says `1.0.0`: checked 2026-12-29, all 28 first-parent commits that touch `package.json` say `0.6.3`, and no tag or release subject exists. A tag pushed by hand before the merge would break every run (decided under `## Decisions`: no hand tag).
- A forced push of the bare tag `1` rewrites it on each release. Nothing reads it today, but a clone that holds it rejects the moved tag on a plain `git fetch --tags` ("would clobber existing tag"); `AGENTS.md` says to fetch tags with `--force`.
- Every release commit changes the version fields of `package.json` and `package-lock.json`, so the next Docker build misses the cache for both `npm ci` layers (`Dockerfile` lines 11 and 25) and reinstalls every dependency, native builds included. Every merge releases, Dependabot merges included. The `Dockerfile` stays unchanged here (playbook rule 13); a follow-up can copy the package files without their version fields if build time matters.
- Concurrency keeps one pending release run and cancels older pending ones, so quick merges may share one release.
- Adding branch protection or a ruleset on `main` later breaks the `github.token` push, as it did in herdr-space-finder; noted in `AGENTS.md`.
- A tag push from the release job triggers no other workflow (GitHub suppresses `github.token` events). Nothing listens for tags today.
- `npm test` grows by about two minutes on a loaded laptop; CI's `Test` job grows by the same order.
- herdr-space-finder will change the reference again (herdr-space-finder `major-tag-only-at-tip`), so the copy goes stale; the byte-for-byte check makes the next re-copy a mechanical diff.

## Proof

- The merge of this PR tags `1.0.0` and `1` and creates its GitHub Release → check: the rehearsal in Order of work step 8 (no automated test covers 1.0.0 first appearing on a merge commit after older versions with nothing pending); supported by `test/semver_backfill.test.js` `no tag yet backfills every CHANGELOG version` and `a second run after the backfill releases nothing`; after Etienne merges, `gh release view 1.0.0 -R eirvandelden/activeplay` and `git ls-remote --tags origin 1.0.0 1` show the release and both tags on the merge commit.
- A minor fragment releases `1.1.0` with stamped files, changelog, deleted fragment, moved major tag and GitHub Release → `test/semver_repository.test.js` `a minor merge releases the next minor and deletes the fragment`, `a release moves the major tag to its commit`; check: rehearsal step 8.
- A merge with no fragment releases a patch that lists the subjects → `test/semver_repository.test.js` `a merge without a fragment releases a patch that lists the subjects`; `test/semver_release_acceptance.test.js` `a merge with no fragment releases a patch that lists the commit subjects`; `test/semver_release.test.js` `no fragment means patch`, `with no fragment the notes list the subjects under Changed`; check: rehearsal step 8.
- Minor plus major releases `2.0.0` with one numbered Upgrading list → `test/semver_release_acceptance.test.js` `two fragments release one major version`; `test/semver_release.test.js` `Upgrading steps renumber across fragments`.
- An invalid fragment fails `npm test` → `test/semver_fragments.test.js` `every fragment in changelog.d parses with the ids of Rules.ALL`, `no fragment sits below the top level of changelog.d`, `changelog.d holds only README.md and top-level fragments`; `test/semver_fragment.test.js` `front matter needs a level, and an unknown level is refused`, `a major fragment needs numbered Upgrading steps`, `Upgrading belongs to a major fragment`, `refuses an override for an unknown rule`; `test/semver_rules.test.js` `activeplay has no surface rule: it is an app nobody consumes as a library`.
- A racing push retries; three rejections fail and leave origin unchanged; another refusal stops at once → `test/semver_repository.test.js` `a push rejected by a race retries on the new main`, `a push rejected as non-fast-forward retries on the new main`, `three rejected pushes raise`, `a push refused for another reason stops the run on the first attempt`.
- The release script refuses outside GitHub Actions → `test/semver_bin.test.js` `bin/release.js refuses outside GitHub Actions`.
- Changelog headings match `package.json` → `test/semver_changelog_versions.test.js` `no CHANGELOG heading is newer than package.json`, `package.json's version has a CHANGELOG heading`.
- Workflow safety → `test/semver_release_workflow.test.js` (all nine tests, among them `the checks run in their own read-only job` and `the token reaches git only through a masked extraheader`).
- Existing tests and lint stay green → check: `npm ci && npm run lint && npm test` exit 0 on the current LTS (the Node the release `check` job uses), with 29 mocha and 156 `node:test` tests passing; the PR's CI run on `lts/*` is green, after `ci-node-lts` merged.
- Invariant: the release commit holds only stamped paths and fragments, enforced by `Repository#verifyCommit` → `test/semver_repository.test.js` `the release commit holds only the stamped paths`.
- Invariant: a stamped package file changes only in its version fields, enforced by `Stamp` → `test/semver_stamp.test.js` `the real package files change only in their version lines`, `a hand-formatted package file is refused`.
- Invariant: release commit and tag reach origin together, enforced by `push --atomic` and `#rollback` → `test/semver_repository.test.js` `three rejected pushes raise`.
- Invariant: a major tag never moves backwards, enforced by `#moveMajorTags` → `test/semver_repository.test.js` `a stale checkout never moves the major tag backwards`.
- Invariant: copies equal the reference → check, in bash, with `R=d9e2e6ea7a83a3d7f809d1f5950acdc58e8d0eed`, `H=~/Developer/herdr-space-finder` and `EXCL='^(script/semver/rules\.js|test/semver_rules\.test\.js|test/semver_changelog_check_workflow\.test\.js)$'`: `diff <(git -C $H ls-tree -r --name-only $R -- script/semver test | grep -E '^(script/semver/|test/semver_)' | grep -vE "$EXCL") <(git ls-files script/semver 'test/semver_*' | grep -vE "$EXCL")` prints nothing (same file list, no extra or missing file); then `for f in $(git ls-files script/semver 'test/semver_*' | grep -vE "$EXCL"); do git -C $H show "$R:$f" | cmp - "$f"; done` prints nothing on stdout or stderr; `git -C $H show $R:.github/workflows/release.yml | cmp - .github/workflows/release.yml` prints nothing; `git ls-files script/semver/rules.js test/semver_rules.test.js` lists both, and `test/semver_changelog_check_workflow.test.js` and `.github/workflows/changelog-check.yml` do not exist; `diff` of `changelog.d/README.md` against the reference shows only deviation 1. The plan stage ran the first three on a trial copy on 2026-12-29: no output.

Per changed file, the unit tests expected:

- `script/semver/**`: the reference unit tests as copied (`test/semver_{check,findings,fragment,level,parsers,release,repository,rule,stamp,surface_change,version}.test.js`).
- `script/semver/rules.js`: `test/semver_rules.test.js` `every rule id is unique`, `activeplay has no surface rule: it is an app nobody consumes as a library`.
- `.github/workflows/release.yml`: `test/semver_release_workflow.test.js` as copied.

Test setup: the reference's `test/semver_fixture.js` as copied: temp git repos with a bare origin, a clean git environment without `GIT_*` and `GITHUB_ACTIONS`, a fake `gh` that records its calls and a fixed clock. `test/semver_fragments.test.js` reads the real tracked `changelog.d/`.

---
Domain skills applied: software-design, glossary, diagrams, dependencies (no new dependency), object-oriented-design.

## Critique

### Round 1 (Claude opus, fresh session)

- The pinned JS reference is being rewritten by herdr-space-finder's `align-release-on-merge` plan, which ports the subjects, the major tag and the extraheader, so a copy of the old pin is stale on arrival and the plan does not mention it → fixed (new open question 1 recommends delivering after that PR merges and re-pinning; questions 3 to 5 point to it; the agreed pin stays the default because it is a campaign decision)
- The Decisions claim appkit's strategy while criterion 3 targets empty notes for a merge without a fragment → fixed (a note under Decisions says the copy holds the reference's behaviour until a re-copy; criterion 3 names the agreed behaviour and the gap)
- The rehearsal's `semver_bin.test.js` shim lists `1.0.0` as published, so the rehearsal would skip the tag push and the release and prove nothing → fixed (Order of work step 8 uses a stateful `gh` shim that logs creates, checks the tag with `ls-remote`, and sets local git signing and identity)
- `no tag yet backfills every CHANGELOG version` does not cover 1.0.0 first appearing on a merge commit after older versions with nothing pending → fixed (Proof names the rehearsal as the check, cites `a second run after the backfill releases nothing` as support)
- PR CI never runs the suite on the Node the release `check` job uses (`lts/*`), so the first such run is the release run → fixed (Proof adds `npm ci && npm run lint && npm test` on the current LTS; new open question 8 recommends moving `ci.yml` to `lts/*` in a separate PR)
- Order of work step 2 lists the `semver_stamp` real-file test as still failing, but it passes once `script/semver/` exists → fixed (step 2 lists the three tests that stay red, with their cause)
- The byte-for-byte check loops over reference files only, so an extra file passes and a missing file exits 0 → fixed (the check compares both file lists first and requires empty stdout and stderr)
- The worktree has no `node_modules`, so tests would run on the main checkout's mocha 11 instead of the lockfile's mocha 12 → fixed (step 1 runs `npm ci` in the worktree first)
- The `CHANGELOG.md` entry says 1.0.0 ran in production, but 0.6.3 did → fixed (the entry reads "1.0.0 renumbers the code that ran in production as 0.6.3.")
- The hand-tag question says every run would fail, which holds only while no GitHub Release `1.0.0` exists → fixed (open question 2 names both outcomes)
- The Complexity section undercounts: release points are computed twice per attempt and the rollback runs one `ls-remote` per local tag → fixed (Complexity states the real counts and the growth with the tag count)

### Round 2 (Claude opus, fresh session)

- In scope says "the fixture and 17 test files", but 18 reference test files remain after the two exclusions → fixed (In scope says 18)
- Order of work step 2 lists `semver_fragments` as red, but it passes with nothing to check while `changelog.d/` is untracked → fixed (step 2 says it proves nothing until step 4; step 4 checks that `git ls-files changelog.d` prints the README)
- Open question 1 calls herdr's `major-tag-only-at-tip` a draft, but its plan is accepted and has an implementation commit, and it leaves the `#repair` tag refusal open → fixed (open question 1 names the accepted plan, commit `3d1a509` and the `#repair` gap, and offers waiting as the alternative; the Risk names the `#repair` gap)
- The Kamal deploy is called not affected, but `Dockerfile` copies both package files before `npm ci`, so each release commit invalidates both layers → fixed (Affected users names the Docker build; a Risk states the cost; the `Dockerfile` stays unchanged under rule 13)
- The `AGENTS.md` Releases section omits the reference's line that a clone fetches the moving major tag with `--force` → fixed (the default for `AGENTS.md` adds the major tag line and the GitHub Actions guard; a Risk names the clobber error)
- Agents running one semver test file without `NODE_OPTIONS` see `semver_surface_bin` fail, and alternative B's rejection overstates the need for the flag → fixed (`AGENTS.md` gets the single-file command; alternative B's rejection rests only on the extra file in a reference path)
- The diagram note says only `semver_fragments` and `Check` read `Rules`, but `SurfaceChange.between` and `semver_rules` read it too → fixed (the note lists all four readers)
- Criterion 3 implies the notes hold only the PR's commit subjects, but the rehearsal shows the merge subject first → fixed (criterion 3 states both lines, newest first, and points to open question 3)
