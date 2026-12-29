import { test } from "node:test";
import assert from "node:assert/strict";
import { Fragment } from "../script/semver/fragment.js";
import { Shell } from "../script/semver/shell.js";
import { Rules } from "../script/semver/rules.js";

const root = new URL("..", import.meta.url).pathname;
const ids = Rules.ALL.map((rule) => rule.id);
// The set the release reads: the files git tracks under changelog.d.
const tracked = () =>
  new Shell(root).call(["git", "ls-files", "-z", "changelog.d"]).split("\0").filter(Boolean);

test("every fragment in changelog.d parses with the ids of Rules.ALL", () => {
  tracked()
    .filter((path) => path !== "changelog.d/README.md" && path.endsWith(".md") && !path.slice(12).includes("/"))
    .forEach((path) => assert.doesNotThrow(() => Fragment.read(`${root}${path}`, { knownRules: ids }), path));
});

test("a fragment with an override for an unknown rule fails against the ids of Rules.ALL", () => {
  const text = "---\nlevel: patch\noverrides:\n  routes: x\n---\n\n### Fixed\n\n- x\n";
  assert.throws(() => Fragment.validated(text, { path: "x.md", knownRules: ids }), /unknown override rule routes/);
});

test("no fragment sits below the top level of changelog.d", () => {
  tracked().forEach((path) => assert.ok(!path.slice("changelog.d/".length).includes("/"), `${path} is nested`));
});

test("changelog.d holds only README.md and top-level fragments", () => {
  tracked().forEach((path) => assert.doesNotThrow(() => path === "changelog.d/README.md" || Fragment.refuseMisplaced(path, "changelog.d"), path));
});
