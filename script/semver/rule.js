import { Finding } from "./finding.js";
import { Level } from "./level.js";

const SEGMENT = "[^/]";

// A glob to a RegExp: `*` and `?` stay in one segment, `**/` spans zero or more directories, `{a,b}` picks one,
// and no wildcard matches a segment that starts with a dot.
function globToRegExp(glob) {
  let source = "";
  let braces = 0;
  for (let at = 0; at < glob.length; at += 1) {
    const char = glob[at];
    const start = at === 0 || glob[at - 1] === "/";
    const guard = start ? "(?!\\.)" : "";
    if (glob.startsWith("**/", at)) {
      source += "(?:(?!\\.)[^/]+/)*";
      at += 2;
    } else if (char === "*") source += `${guard}${SEGMENT}*`;
    else if (char === "?") source += `${guard}${SEGMENT}`;
    else if (char === "{") {
      braces += 1;
      source += "(?:";
    } else if (char === "}" && braces > 0) {
      braces -= 1;
      source += ")";
    } else if (char === "," && braces > 0) source += "|";
    else source += char.replace(/[.+^$()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${source}$`);
}

/**
 * One surface rule: a glob, a parser and a level per kind of change.
 * A level is a Level, null (not detected) or a function (key, value) => Level | null.
 */
export class Rule {
  #id;
  #pattern;
  #parser;
  #levels;

  /**
   * @param {{id: string, glob: string, parser: function(string): Object<string, string>, added: *, removed: *, changed: *}} spec
   */
  constructor({ id, glob, parser, added, removed, changed }) {
    this.#id = id;
    this.#pattern = globToRegExp(glob);
    this.#parser = parser;
    this.#levels = { added, removed, changed };
  }

  /** @returns {string} */
  get id() {
    return this.#id;
  }

  /**
   * @param {string} path
   * @returns {boolean}
   */
  isMatch(path) {
    return this.#pattern.test(path);
  }

  /**
   * @param {{path: string, before: string | null, after: string | null}} change
   * @returns {Finding[]}
   */
  findings({ path, before, after }) {
    const old = this.#facts(before);
    const current = this.#facts(after);
    const added = Object.keys(current).filter((key) => !(key in old));
    const removed = Object.keys(old).filter((key) => !(key in current));
    const changed = Object.keys(current).filter((key) => key in old && old[key] !== current[key]);
    return [
      ...added.map((key) => this.#finding("added", path, key, current[key])),
      ...removed.map((key) => this.#finding("removed", path, key, old[key])),
      ...changed.map((key) => this.#finding("changed", path, key, current[key])),
    ].filter(Boolean);
  }

  #facts(text) {
    return text === null ? {} : this.#parser(text);
  }

  #finding(kind, path, key, value) {
    const level = key.includes("unparsed:") ? Level.MAJOR : this.#levelFor(kind, key, value);
    return level ? new Finding({ rule: this.#id, path, level, reason: `${kind} ${key}` }) : null;
  }

  #levelFor(kind, key, value) {
    const spec = this.#levels[kind];
    return typeof spec === "function" ? spec(key, value) : spec;
  }
}
