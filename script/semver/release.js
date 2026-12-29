import { Level } from "./level.js";

const ORDER = ["Added", "Changed", "Fixed"];

/** The next version and its notes. Pure: no git, no clock. */
export class Release {
  /**
   * @param {{latest: import("./version.js").Version, fragments: import("./fragment.js").Fragment[], date: Date, subjects?: string[]}} facts
   * @returns {Release}
   */
  static plan({ latest, fragments, date, subjects = [] }) {
    const lowest = Level.parse("patch");
    const level = fragments.map((fragment) => fragment.level).reduce((top, each) => (each.compare(top) > 0 ? each : top), lowest);
    return new Release(latest.bump(level), fragments, date, subjects);
  }

  #version;
  #fragments;
  #date;
  #subjects;

  constructor(version, fragments, date, subjects = []) {
    this.#version = version;
    this.#fragments = fragments;
    this.#date = date;
    this.#subjects = subjects;
  }

  /** @returns {import("./version.js").Version} */
  get version() {
    return this.#version;
  }

  /** @returns {string} */
  notes() {
    const parts = [`## ${this.#version} - ${this.#day()}`, ...this.#bulleted(), this.#upgrading()];
    return parts.filter(Boolean).join("\n\n") + "\n";
  }

  /** @returns {string[]} */
  consumed() {
    return this.#fragments.map((fragment) => fragment.path);
  }

  #day() {
    const pad = (number) => String(number).padStart(2, "0");
    const date = this.#date;
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  #bulleted() {
    if (this.#fragments.length === 0) return this.#changed();
    return ORDER.flatMap((heading) => {
      const texts = this.#fragments.map((fragment) => fragment.sections[heading]).filter(Boolean);
      return texts.length ? [`### ${heading}\n\n${texts.join("\n")}`] : [];
    });
  }

  // With no fragment, the commit subjects since the last release say what changed.
  #changed() {
    if (this.#subjects.length === 0) return [];
    return [`### Changed\n\n${this.#subjects.map((subject) => `- ${subject}`).join("\n")}`];
  }

  #upgrading() {
    const steps = this.#fragments.flatMap((fragment) => fragment.upgradingSteps);
    if (steps.length === 0) return null;
    return "### Upgrading\n\n" + steps.map((step, index) => `${index + 1}. ${step}`).join("\n");
  }
}
