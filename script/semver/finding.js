/** What one rule saw in one file. Frozen. */
export class Finding {
  /**
   * @param {{rule: string, path: string, level: import("./level.js").Level, reason: string}} fields
   */
  constructor({ rule, path, level, reason }) {
    this.rule = rule;
    this.path = path;
    this.level = level;
    this.reason = reason;
    Object.freeze(this);
  }
}
