# Changelog fragments

A pull request adds one file here, `changelog.d/<branch-slug>.md`, and never edits `CHANGELOG.md` or the version. The Release workflow reads every fragment on `main`, stamps the next version and deletes the fragments it used.

```markdown
---
level: minor
---

### Added

- What a user gets.
```

The front matter holds `key: value` lines (no comments or lists), and `level` is required. activeplay has no surface rule, so a fragment holds no `overrides:`. `level` is `patch`, `minor` or `major`. A `major` fragment needs a numbered `### Upgrading` section; a lower level must not have one. A step may continue on lines indented by at least two spaces, such as a fenced snippet; blank lines inside the section are dropped, and any other line there is refused. Sections are `### Added`, `### Changed`, `### Fixed` and `### Upgrading`.

The release refuses a fragment that is nested (`changelog.d/sub/x.md`), a file here that is not `README.md` and not `<slug>.md`, a `## ` heading inside a section, and an `### Upgrading` step that refers to another step by number (the release numbers the steps again).

A merge with no fragment releases a patch that lists the commit subjects since the last release under `### Changed`. `npm test` parses every fragment, so a bad one fails "Test".
