import { Findings } from "./findings.js";
import { Rules } from "./rules.js";
import { Shell } from "./shell.js";

/** A read-only view of the repository at one ref. The only detection code that runs git. */
export class Snapshot {
  #ref;
  #runner;

  /**
   * @param {string} ref
   * @param {{root?: string, runner?: {call: function(string[]): string}}} [options]
   * @returns {Snapshot}
   */
  static at(ref, { root, runner } = {}) {
    return new Snapshot(ref, runner ?? new Shell(root));
  }

  /**
   * @param {string} ref
   * @param {{call: function(string[]): string}} runner
   */
  constructor(ref, runner) {
    this.#ref = ref;
    this.#runner = runner;
  }

  /** @returns {string[]} */
  paths() {
    return this.git("ls-tree", "-r", "--name-only", this.#ref).split("\n").filter(Boolean);
  }

  /**
   * @param {string} path
   * @returns {string | null} null when the file is absent at this ref
   */
  read(path) {
    try {
      return this.#runner.call(["git", "show", `${this.#ref}:${path}`]);
    } catch (error) {
      if (error instanceof Shell.Failed) return null;
      throw error;
    }
  }

  /**
   * @param {...string} args
   * @returns {string}
   */
  git(...args) {
    return this.#runner.call(["git", "-c", "core.quotepath=false", ...args]);
  }
}

/** The outcome of a check: whether the declared level is enough, and one line per finding. */
export class Verdict {
  #findings;
  #declared;
  #overrides;

  /**
   * @param {Findings} findings
   * @param {{declared: Level, overrides?: Object<string, string>}} options
   */
  constructor(findings, { declared, overrides = {} }) {
    this.#findings = findings;
    this.#declared = declared;
    this.#overrides = overrides;
  }

  /** @returns {boolean} */
  isPassed() {
    return this.#findings.unmet({ declared: this.#declared, overrides: this.#overrides }).length === 0;
  }

  /** @returns {string[]} */
  lines() {
    return [...this.#findings].map((finding) => this.#line(finding));
  }

  #line(finding) {
    if (Object.hasOwn(this.#overrides, finding.rule)) {
      return `overridden: ${this.#overrides[finding.rule]} (${finding.rule}, ${finding.path}: ${finding.reason})`;
    }
    const status = finding.level.compare(this.#declared) > 0 ? "FAIL" : "ok";
    return `${status} ${finding.path}: ${finding.reason} needs at least ${finding.level}, declared ${this.#declared} (${finding.rule})`;
  }
}

const lines = (text) => text.split("\n").filter(Boolean);

/** What a diff changes in the surface: the rules applied to two snapshots, the base taken at the fork point. */
export class SurfaceChange {
  #before;
  #after;
  #fork;
  #head;
  #rules;

  /**
   * @param {{base: string, head: string, rules?: import("./rule.js").Rule[], root?: string, runner?: {call: function(string[]): string}}} refs
   * @returns {SurfaceChange}
   */
  static between({ base, head, rules = Rules.ALL, root, runner }) {
    const shell = runner ?? new Shell(root);
    const fork = Snapshot.at(base, { runner: shell }).git("merge-base", base, head).trim();
    return new SurfaceChange({
      before: Snapshot.at(fork, { runner: shell }),
      after: Snapshot.at(head, { runner: shell }),
      fork,
      head,
      rules,
    });
  }

  /** @param {{before: Snapshot, after: Snapshot, fork: string, head: string, rules: import("./rule.js").Rule[]}} parts */
  constructor({ before, after, fork, head, rules }) {
    this.#before = before;
    this.#after = after;
    this.#fork = fork;
    this.#head = head;
    this.#rules = rules;
  }

  /** @returns {Findings} */
  findings() {
    return new Findings(this.#changedPaths().flatMap((path) => this.#pathFindings(path)));
  }

  /**
   * @param {import("./level.js").Level} declared
   * @param {{overrides?: Object<string, string>}} [options]
   * @returns {Verdict}
   */
  check(declared, { overrides } = {}) {
    return new Verdict(this.findings(), { declared, overrides });
  }

  /**
   * @param {string} prefix
   * @returns {string[]} files under prefix the diff adds
   */
  addedPaths(prefix) {
    return lines(this.#after.git("diff", "--diff-filter=A", "--name-only", "--no-renames", this.#fork, this.#head, "--", prefix));
  }

  /**
   * @param {string} prefix
   * @returns {Array<[string, string, string | null]>} path, text at the fork point, text at head (null when deleted)
   */
  edited(prefix) {
    const out = this.#after.git("diff", "--diff-filter=MD", "--name-only", "--no-renames", this.#fork, this.#head, "--", prefix);
    return lines(out).map((path) => [path, this.#before.read(path) ?? "", this.#after.read(path)]);
  }

  #changedPaths() {
    return lines(this.#after.git("diff", "--name-only", "--no-renames", this.#fork, this.#head));
  }

  #pathFindings(path) {
    return this.#rules
      .filter((rule) => rule.isMatch(path))
      .flatMap((rule) => rule.findings({ path, before: this.#before.read(path), after: this.#after.read(path) }));
  }
}
