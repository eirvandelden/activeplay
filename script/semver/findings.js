import { Level } from "./level.js";

/** The findings of one diff. Iterable. */
export class Findings {
  #list;

  /** @param {import("./finding.js").Finding[]} list */
  constructor(list) {
    this.#list = list;
  }

  /** @returns {Iterator<import("./finding.js").Finding>} */
  [Symbol.iterator]() {
    return this.#list[Symbol.iterator]();
  }

  /** @returns {Level} the highest finding level, patch when empty */
  floor() {
    return this.#list.map((finding) => finding.level).reduce((top, each) => (each.compare(top) > 0 ? each : top), Level.PATCH);
  }

  /**
   * @param {{declared: Level, overrides?: Object<string, string>}} options
   * @returns {import("./finding.js").Finding[]} findings above declared whose rule no override names
   */
  unmet({ declared, overrides = {} }) {
    return this.#list.filter((finding) => !Object.hasOwn(overrides, finding.rule) && finding.level.compare(declared) > 0);
  }
}
