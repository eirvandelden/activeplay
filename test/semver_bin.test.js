import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Shell } from "../script/semver/shell.js";
import { Fixture, tempDir } from "./semver_fixture.js";

test("bin/release.js prints nothing to release on a released checkout", () => {
  const fixture = new Fixture();
  const shim = tempDir();
  writeFileSync(join(shim, "gh"), '#!/bin/sh\nif [ "$2" = list ]; then echo 1.0.0; fi\n');
  chmodSync(join(shim, "gh"), 0o755);
  const env = { ...fixture.env, GITHUB_ACTIONS: "true", PATH: `${shim}:${process.env.PATH}` };
  const bin = new URL("../script/semver/bin/release.js", import.meta.url).pathname;
  const output = new Shell(fixture.root, { env }).call([process.execPath, bin]);
  assert.equal(output, "nothing to release\n");
});

test("bin/release.js refuses outside GitHub Actions", () => {
  const fixture = new Fixture();
  const shim = tempDir();
  const marker = join(shim, "ran");
  ["git", "gh"].forEach((name) => {
    writeFileSync(join(shim, name), `#!/bin/sh\ntouch "${marker}"\n`);
    chmodSync(join(shim, name), 0o755);
  });
  fixture.write("untracked.txt", "keep\n");
  const env = { ...fixture.env, PATH: `${shim}:${process.env.PATH}` };
  const bin = new URL("../script/semver/bin/release.js", import.meta.url).pathname;
  const result = spawnSync(process.execPath, [bin], { cwd: fixture.root, env, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /semver release runs only in GitHub Actions: it resets and cleans the checkout/);
  assert.equal(existsSync(marker), false);
  assert.equal(fixture.read("untracked.txt"), "keep\n");
});
