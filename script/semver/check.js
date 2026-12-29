import { Fragment } from "./fragment.js";
import { Level } from "./level.js";
import { Rules } from "./rules.js";
import { Snapshot, SurfaceChange } from "./surface_change.js";
import { Shell } from "./shell.js";

const DIR = "changelog.d";

const highest = (levels) => levels.reduce((top, each) => (each.compare(top) > 0 ? each : top), Level.PATCH);

// The top-level `.md` files other than the README: the ones fragmentProblems and the release read.
const isFragment = (path) => path.endsWith(".md") && path !== `${DIR}/README.md` && path.split("/").length === 2;

/** The pull request check: the level the pull request's own fragments declare, against the floor its diff sets. */
export class Check {
  static DIR = DIR;

  #surface;
  #head;
  #rules;
  #runner;
  #fragments = null;

  /**
   * @param {{base: string, head: string, rules?: import("./rule.js").Rule[], root?: string, runner?: {call: function(string[]): string}}} refs
   * @returns {Check}
   */
  static between({ base, head, rules = Rules.ALL, root, runner }) {
    const shell = runner ?? new Shell(root);
    return new Check({ surface: SurfaceChange.between({ base, head, rules, runner: shell }), head, rules, runner: shell });
  }

  /** @param {{surface: SurfaceChange, head: string, rules: import("./rule.js").Rule[], runner: object}} parts */
  constructor({ surface, head, rules, runner }) {
    this.#surface = surface;
    this.#head = head;
    this.#rules = rules;
    this.#runner = runner;
  }

  /** @returns {import("./surface_change.js").Verdict} */
  verdict() {
    const overrides = this.fragments().reduce((all, fragment) => ({ ...all, ...fragment.overrides }), {});
    return this.#surface.check(this.declared(), { overrides });
  }

  /** @returns {Level} the highest added fragment level, at least patch */
  declared() {
    return highest(this.fragments().map((fragment) => fragment.level));
  }

  /** @returns {Fragment[]} the fragments the diff adds, read at head and validated against the rule ids; memoized */
  fragments() {
    this.#fragments ??= this.#addedPaths().flatMap((path) => {
      const text = this.#snapshot().read(path);
      return text === null ? [] : [Fragment.validated(text, { path, knownRules: this.#ruleIds() })];
    });
    return this.#fragments;
  }

  /**
   * One line per pending fragment the diff deletes, lowers or makes invalid.
   * @returns {string[]}
   */
  fragmentProblems() {
    return this.#surface
      .edited(DIR)
      .filter(([path]) => isFragment(path))
      .flatMap(([path, before, after]) => {
        const problem = this.#invalid(path, after) ?? this.#lowered(path, Fragment.parse(before, { path }).level, after);
        return problem ? [problem] : [];
      });
  }

  #addedPaths() {
    const paths = this.#surface.addedPaths(DIR).filter((path) => path !== `${DIR}/README.md`);
    paths.forEach((path) => Fragment.refuseMisplaced(path, DIR));
    return paths;
  }

  #ruleIds() {
    return this.#rules.map((rule) => rule.id);
  }

  #snapshot() {
    return Snapshot.at(this.#head, { runner: this.#runner });
  }

  // An edited fragment must stay valid, or the release run rejects it and nothing is published.
  #invalid(path, text) {
    if (text === null) return null;
    try {
      Fragment.validated(text, { path, knownRules: this.#ruleIds() });
      return null;
    } catch (error) {
      if (error instanceof Fragment.Invalid) return error.message;
      throw error;
    }
  }

  #lowered(path, was, after) {
    if (after === null) return `${path}: a fragment already pending on the base branch is deleted`;
    const now = Fragment.parse(after, { path }).level;
    return now.compare(was) < 0 ? `${path}: the level of a pending fragment is lowered from ${was} to ${now}` : null;
  }
}
