import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { Fixture } from "./semver_fixture.js";

const bin = new URL("../script/semver/bin/surface.js", import.meta.url).pathname;
const surface = (fixture, args) => spawnSync(process.execPath, [bin, ...args], { cwd: fixture.root, env: fixture.env, encoding: "utf8" });

test("a branch with no surface change passes and prints the declared level", () => {
  const fixture = new Fixture();
  fixture.branch("topic");
  fixture.commit("Work", { "other.txt": "x\n" });
  const result = surface(fixture, ["--base", "main", "--head", "HEAD"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "Declared level: patch\n");
});

test("a missing --head fails with a message", () => {
  const fixture = new Fixture();
  const result = surface(fixture, ["--base", "main"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^semver check failed: /);
});
