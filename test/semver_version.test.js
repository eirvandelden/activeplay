import { test } from "node:test";
import assert from "node:assert/strict";
import { Level } from "../script/semver/level.js";
import { Version } from "../script/semver/version.js";

test("Version.parse refuses text that is not X.Y.Z", () => {
  assert.throws(() => Version.parse("1.2"), RangeError);
  assert.throws(() => Version.parse("v1.2.3"), RangeError);
});

test("Version.parse reads X.Y.Z", () => {
  assert.equal(Version.parse("1.2.3").toString(), "1.2.3");
});

test("bump resets lower parts", () => {
  const version = Version.parse("1.2.3");
  assert.equal(version.bump(Level.parse("patch")).toString(), "1.2.4");
  assert.equal(version.bump(Level.parse("minor")).toString(), "1.3.0");
  assert.equal(version.bump(Level.parse("major")).toString(), "2.0.0");
});

test("compare orders by major, minor, patch", () => {
  const compare = (left, right) => Math.sign(Version.parse(left).compare(Version.parse(right)));
  assert.equal(compare("1.0.0", "0.9.9"), 1);
  assert.equal(compare("1.2.0", "1.10.0"), -1);
  assert.equal(compare("1.2.3", "1.2.4"), -1);
  assert.equal(compare("1.2.3", "1.2.3"), 0);
});

test("majorTag is the major", () => {
  assert.equal(Version.parse("0.8.1").majorTag(), "0");
  assert.equal(Version.parse("12.0.0").majorTag(), "12");
});
