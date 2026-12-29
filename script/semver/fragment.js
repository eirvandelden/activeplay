import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { Invalid, Level } from "./level.js";

const SECTIONS = ["Added", "Changed", "Fixed", "Upgrading"];

/** One pull request's changelog entry: a level, optional overrides and the changelog text. */
export class Fragment {
  static Invalid = Invalid;

  /**
   * Parses only: front matter, level, overrides shape and sections.
   * @param {string} text
   * @param {{path?: string}} [options]
   * @returns {Fragment}
   */
  static parse(text, { path = "fragment" } = {}) {
    const [front, body] = Fragment.#split(text, path);
    if (!("level" in front)) throw new Invalid(`${path}: the front matter needs a level`);
    if (typeof front.level !== "string") throw new Invalid(`${path}: level must be a plain value`);
    Level.parse(front.level);
    const overrides = Fragment.#overridesOf(front.overrides, path);
    return new Fragment(path, front, Fragment.#sectionsOf(body, path), overrides);
  }

  /**
   * Parses, then validates.
   * @param {string} text
   * @param {{path?: string, knownRules?: string[]}} [options]
   * @returns {Fragment}
   */
  static validated(text, { path, knownRules } = {}) {
    const fragment = Fragment.parse(text, { path });
    fragment.validate({ knownRules });
    return fragment;
  }

  /**
   * @param {string} path
   * @param {{knownRules?: string[]}} [options]
   * @returns {Fragment}
   */
  static read(path, { knownRules } = {}) {
    return Fragment.validated(readFileSync(path, "utf8"), { path, knownRules });
  }

  /**
   * A fragment is a top-level `.md` file of the directory: the release reads nothing else.
   * @param {string} path
   * @param {string} dir
   * @returns {void}
   */
  static refuseMisplaced(path, dir) {
    if (dirname(path) !== dir) {
      throw new Invalid(`${path} is nested: a fragment is a top-level file, ${dir}/<slug>.md`);
    }
    if (!path.endsWith(".md")) throw new Invalid(`${path} is not a fragment: a fragment is ${dir}/<slug>.md`);
  }

  static #split(text, path) {
    const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
    if (!match) throw new Invalid(`${path}: no front matter`);
    return [Fragment.#frontOf(match[1], path), match[2]];
  }

  // One nesting level: a key with an empty value, then lines indented by two or more spaces that hold `key: value`.
  static #frontOf(text, path) {
    const front = {};
    let nested = null;
    for (const line of text.split("\n")) {
      if (line.trim() === "") continue;
      const child = /^ {2,}([A-Za-z0-9_.-]+):(.*)$/.exec(line);
      if (child && nested) {
        nested[child[1]] = Fragment.#unquote(child[2]);
        continue;
      }
      const pair = /^([A-Za-z0-9_-]+):(.*)$/.exec(line);
      if (!pair) throw new Invalid(`${path}: the front matter is not a mapping`);
      const value = Fragment.#unquote(pair[2]);
      nested = value === "" ? {} : null;
      front[pair[1]] = nested ?? value;
    }
    return front;
  }

  static #unquote(text) {
    return text.trim().replace(/^(["'])(.*)\1$/, "$2");
  }

  static #overridesOf(value, path) {
    if (value === undefined) return {};
    if (typeof value === "string" || Array.isArray(value)) {
      throw new Invalid(`${path}: overrides must be a mapping of rule id to reason`);
    }
    for (const [rule, reason] of Object.entries(value)) {
      if (reason.trim() === "") throw new Invalid(`${path}: override ${rule} needs a non-blank reason`);
    }
    return { ...value };
  }

  static #sectionsOf(body, path) {
    const [stray, ...rest] = body.split(/^### (.+)$/m);
    if (stray.trim() !== "") throw new Invalid(`${path}: text before the first ### heading`);
    const pairs = [];
    for (let at = 0; at < rest.length; at += 2) {
      const text = rest[at + 1].trim();
      const heading = text.split("\n").find((line) => line.startsWith("## "));
      if (heading) throw new Invalid(`${path}: only ### section headings are allowed: ${JSON.stringify(heading)}`);
      pairs.push([rest[at].trim(), text]);
    }
    Fragment.#checkHeadings(pairs.map(([heading]) => heading), path);
    return Object.fromEntries(pairs);
  }

  static #checkHeadings(headings, path) {
    if (headings.length === 0) throw new Invalid(`${path}: a fragment needs at least one section`);
    const repeated = headings.find((heading, at) => headings.indexOf(heading) !== at);
    if (repeated) throw new Invalid(`${path}: section ${repeated} appears twice`);
    const unknown = headings.find((heading) => !SECTIONS.includes(heading));
    if (unknown) throw new Invalid(`${path}: unknown section ${unknown}`);
  }

  #path;
  #front;
  #sections;
  #overrides;

  /**
   * @param {string} path
   * @param {object} front
   * @param {object} sections
   * @param {Object<string, string>} [overrides]
   */
  constructor(path, front, sections, overrides = {}) {
    this.#path = path;
    this.#front = front;
    this.#sections = sections;
    this.#overrides = overrides;
  }

  /** @returns {Level} */
  get level() {
    return Level.parse(this.#front.level);
  }

  /** @returns {Object<string, string>} */
  get sections() {
    return this.#sections;
  }

  /** @returns {string} */
  get path() {
    return this.#path;
  }

  /** @returns {Object<string, string>} rule id => reason; empty when absent */
  get overrides() {
    return this.#overrides;
  }

  /**
   * Each numbered step of the ### Upgrading section, with its indented continuation lines.
   * @returns {string[]}
   */
  get upgradingSteps() {
    return this.#stepsOf(this.#sections.Upgrading ?? "");
  }

  /**
   * @param {{knownRules?: string[]}} [options]
   * @returns {void}
   */
  validate({ knownRules } = {}) {
    if (this.level.isMajor()) {
      if (this.upgradingSteps.length === 0) {
        throw new Invalid(`${this.#path}: a major fragment needs numbered ### Upgrading steps`);
      }
    } else if ("Upgrading" in this.#sections) {
      throw new Invalid(`${this.#path}: ### Upgrading belongs to a major fragment`);
    }
    if (this.upgradingSteps.some((step) => /\bsteps? \d/i.test(step))) {
      throw new Invalid(`${this.#path}: an Upgrading step may not refer to another step by number`);
    }
    const unknown = Object.keys(this.#overrides).filter((rule) => knownRules && !knownRules.includes(rule));
    if (unknown.length) throw new Invalid(`${this.#path}: unknown override rule ${unknown.join(", ")}`);
  }

  #stepsOf(text) {
    const groups = [];
    for (const line of text.split("\n").filter((each) => each.trim() !== "")) {
      if (/^\d+\. /.test(line) || groups.length === 0) groups.push([line]);
      else groups.at(-1).push(line);
    }
    return groups.map((group) => this.#stepFrom(group));
  }

  #stepFrom(group) {
    const [head, ...continuation] = group;
    if (!/^\d+\. \S/.test(head) || !continuation.every((line) => /^ {2,}\S/.test(line))) {
      throw new Invalid(
        `${this.#path}: ### Upgrading holds a line that is not a numbered step or its indented continuation`,
      );
    }
    return [head.replace(/^\d+\. /, ""), ...continuation].join("\n");
  }
}
