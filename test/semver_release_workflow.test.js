import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8");
const at = (text) => workflow.indexOf(text);

// The text of one job under `jobs:`, up to the next job or the end of the file.
function job(name) {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  assert.ok(start !== -1, `no job ${name}`);
  const next = workflow.slice(start + 1).search(/\n {2}\w[\w-]*:\n/);
  return next === -1 ? workflow.slice(start) : workflow.slice(start, start + 1 + next);
}

test("one release runs at a time", () => {
  assert.match(workflow, /concurrency:\n {2}group: release\n {2}cancel-in-progress: false/);
});

test("runs on a push to main and on demand, with write access to contents", () => {
  assert.match(workflow, /push:\n {4}branches: \[main\]/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /permissions:\n {6}contents: write/);
});

test("the token is used only in the release step, after the checks", () => {
  assert.equal(workflow.split("github.token").length - 1, 1);
  assert.ok(at("npm ci") < at("npm run lint"));
  assert.ok(at("npm test") < at("github.token"));
  assert.ok(at("npm run lint") < at("github.token"));
  assert.match(workflow, /persist-credentials: false/);
});

test("the checks run in their own read-only job", () => {
  const check = job("check");
  assert.match(check, /permissions:\n {6}contents: read/);
  ["npm ci", "npm run lint", "npm test"].forEach((command) => assert.ok(check.includes(command), command));
  assert.ok(!check.includes("secrets."), "the check job holds no secret");
});

test("the job that holds the token runs no dependency code", () => {
  const release = job("release");
  assert.ok(release.includes("github.token"));
  assert.match(release, /needs: check/);
  assert.match(release, /persist-credentials: false/);
  assert.ok(!/\bnpm\b|\bnpx\b/.test(release), "the release job runs no npm command");
  assert.ok(!/cache:/.test(release), "the release job restores no cache");
});

test("every action is pinned to a 40-hex SHA", () => {
  const uses = [...workflow.matchAll(/uses: (\S+)/g)].map((match) => match[1]);
  assert.ok(uses.length > 0);
  uses.forEach((use) => assert.match(use, /@[0-9a-f]{40}$/, use));
});

test("the release pushes through the script, which pushes atomically", () => {
  assert.match(workflow, /node script\/semver\/bin\/release\.js/);
  assert.match(readFileSync(new URL("../script/semver/repository.js", import.meta.url), "utf8"), /"push", "--atomic"/);
});

test("the token reaches git only through a masked extraheader", () => {
  assert.ok(!workflow.includes("git remote set-url"), "no set-url");
  assert.ok(workflow.includes("::add-mask::${auth}"));
  assert.ok(workflow.includes("GIT_CONFIG_VALUE_0"));
  assert.ok(workflow.includes('GIT_CONFIG_KEY_0="http.https://github.com/.extraheader"'));
  assert.ok(at("::add-mask::") < at("GIT_CONFIG_VALUE_0"));
});

test("the semver code needs node: modules only", () => {
  const directory = new URL("../script/semver/", import.meta.url);
  const files = [...readdirSync(directory), ...readdirSync(new URL("bin/", directory)).map((name) => `bin/${name}`)].filter((name) => name.endsWith(".js"));
  files.forEach((name) => {
    const source = readFileSync(new URL(name, directory), "utf8");
    for (const match of source.matchAll(/^(?:import|export)\b[^;]*?from "([^"]+)"/gm)) {
      assert.match(match[1], /^(node:|\.\.?\/)/, `${name} imports ${match[1]}`);
    }
  });
});
