import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Version } from "../script/semver/version.js";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const current = () => Version.parse(JSON.parse(read("package.json")).version);
const headings = () => [...read("CHANGELOG.md").matchAll(/^## (\d+\.\d+\.\d+) - /gm)].map((match) => Version.parse(match[1]));

test("no CHANGELOG heading is newer than package.json", () => {
  headings().forEach((version) => assert.ok(version.compare(current()) <= 0, `CHANGELOG.md has ${version}, newer than package.json ${current()}`));
});

test("package.json's version has a CHANGELOG heading", () => {
  assert.ok(headings().some((version) => version.compare(current()) === 0), `CHANGELOG.md has no ## ${current()} heading`);
});
