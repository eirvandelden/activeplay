/** The error a fragment, or a level in one, throws when it is not valid. */
export class Invalid extends Error {
  constructor(message) {
    super(message);
    this.name = "Fragment.Invalid";
  }
}

/** One of patch, minor or major. Ranked, so the highest one wins. */
export class Level {
  static NAMES = ["patch", "minor", "major"];

  /**
   * @param {string} name
   * @returns {Level}
   */
  static parse(name) {
    if (!Level.NAMES.includes(name)) throw new Invalid(`unknown level ${JSON.stringify(name)}`);
    return new Level(name);
  }

  #name;

  /** @param {string} name */
  constructor(name) {
    this.#name = name;
  }

  static PATCH = Object.freeze(new Level("patch"));
  static MINOR = Object.freeze(new Level("minor"));
  static MAJOR = Object.freeze(new Level("major"));

  /**
   * @param {Level} other
   * @returns {number}
   */
  compare(other) {
    return this.#rank() - other.#rank();
  }

  /** @returns {boolean} */
  isMinor() {
    return this.#name === "minor";
  }

  /** @returns {boolean} */
  isMajor() {
    return this.#name === "major";
  }

  /** @returns {string} */
  toString() {
    return this.#name;
  }

  #rank() {
    return Level.NAMES.indexOf(this.#name);
  }
}
