# Glossary

- **Backfill point** — for a `CHANGELOG.md` version newer than the newest tag and with no tag: the first first-parent commit on `main` whose `package.json` holds that version.
- **Fragment** — one pull request's changelog entry, `changelog.d/<branch-slug>.md`: front matter `level: patch|minor|major`, then `### Added`, `### Changed`, `### Fixed`, and for `major` only `### Upgrading`.
- **Level** — `patch`, `minor` or `major`, ranked in that order; the highest level among a release's fragments sets the bump.
- **Major tag** — the bare tag `N` that points at the newest release `N.y.z`.
- **Release commit** — a commit on `main` with subject `Release X.Y.Z` and body `[skip ci]`, made by the Release workflow.
- **Release point** — a version and the first-parent commit on `main` its tag belongs on: a release commit, the newest tag's commit, or a backfill point.
