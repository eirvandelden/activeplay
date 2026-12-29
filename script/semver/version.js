/** A semantic version that knows how to bump itself. */
export class Version {
  static PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

  /**
   * @param {string} text
   * @returns {Version}
   */
  static parse(text) {
    const match = Version.PATTERN.exec(String(text));
    if (!match) throw new RangeError(`not a version: ${JSON.stringify(text)}`);
    return new Version(...match.slice(1).map(Number));
  }

  #parts;

  /**
   * @param {number} major
   * @param {number} minor
   * @param {number} patch
   */
  constructor(major, minor, patch) {
    this.#parts = [major, minor, patch];
  }

  /**
   * @param {import("./level.js").Level} level
   * @returns {Version}
   */
  bump(level) {
    const [major, minor, patch] = this.#parts;
    if (level.isMajor()) return new Version(major + 1, 0, 0);
    if (level.isMinor()) return new Version(major, minor + 1, 0);
    return new Version(major, minor, patch + 1);
  }

  /**
   * @param {Version} other
   * @returns {number}
   */
  compare(other) {
    const index = this.#parts.findIndex((part, at) => part !== other.#parts[at]);
    return index === -1 ? 0 : this.#parts[index] - other.#parts[index];
  }

  /** @returns {string} the major as text, the name of the major tag */
  majorTag() {
    return String(this.#parts[0]);
  }

  /** @returns {string} */
  toString() {
    return this.#parts.join(".");
  }
}
