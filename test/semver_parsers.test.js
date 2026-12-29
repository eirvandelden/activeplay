import { test } from "node:test";
import assert from "node:assert/strict";
import { Parsers } from "../script/semver/parsers.js";

test("content changes with the text", () => {
  assert.notDeepEqual(Parsers.content("a"), Parsers.content("b"));
  assert.deepEqual(Parsers.content("a"), Parsers.content("a"));
});

test("sharedWrites reads literal keys", () => {
  assert.deepEqual(Parsers.sharedWrites('setShared("space.colors", kept);\nsetShared(\'x\', 1)'), { "shared:space.colors": "", "shared:x": "" });
});

test("sharedWrites resolves a top-level string constant", () => {
  assert.deepEqual(Parsers.sharedWrites('const CACHE = "space-finder.git";\nsetShared(CACHE, { a: 1 });'), { "shared:space-finder.git": "" });
});

test("sharedWrites marks any other argument unparsed", () => {
  assert.deepEqual(Parsers.sharedWrites("setShared(key(), 1);"), { "unparsed:setShared(key())": "" });
  assert.deepEqual(Parsers.sharedWrites("setShared(OTHER, 1);"), { "unparsed:setShared(OTHER)": "" });
});

test("sharedWrites skips reads and comments", () => {
  const text = 'import { shared, setShared } from "herdr";\nconst v = shared("space-folders");\n// setShared("gone", 1)\n * setShared("doc", 1)';
  assert.deepEqual(Parsers.sharedWrites(text), {});
});

test("sharedWrites reads a key on the line after setShared(", () => {
  const text = 'setShared(\n  "space.colors",\n  kept,\n);\nsetShared(\n  CACHE,\n  value,\n);\nconst CACHE = "space-finder.git";';
  assert.deepEqual(Parsers.sharedWrites(text), { "shared:space.colors": "", "shared:space-finder.git": "" });
});

test("sharedWrites skips a comment after code on the line", () => {
  const text = 'save(); // setShared("old", 1)\nsetShared("url", "http://x"); // setShared("gone", 1)';
  assert.deepEqual(Parsers.sharedWrites(text), { "shared:url": "" });
});

test("sharedWrites resolves only constants the text defines", () => {
  assert.deepEqual(Parsers.sharedWrites("setShared(toString, 1);"), { "unparsed:setShared(toString)": "" });
});

test("layoutOptions reads options, choices and defaults", () => {
  const text = JSON.stringify({ options: { gaps: { kind: "choice", default: "off", choices: [{ value: "off" }, { value: "4" }] } } });
  assert.deepEqual(Parsers.layoutOptions(text), { "option:gaps": "choice", "default:gaps": "off", "option:gaps=off": "", "option:gaps=4": "" });
});

test("layoutOptions marks text that is not JSON unparsed", () => {
  assert.deepEqual(Parsers.layoutOptions("{nope"), { "unparsed:json": "" });
});
