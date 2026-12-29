const VERSION_PATH = "package.json";
const LOCK_PATH = "package-lock.json";
const CHANGELOG_PATH = "CHANGELOG.md";

function parseCanonical(source, path) {
  const data = JSON.parse(source);
  if (JSON.stringify(data, null, 2) + "\n" !== source) {
    throw new Error(`${path} is not in canonical JSON format, so it will not be stamped`);
  }
  return data;
}

function dump(data) {
  return JSON.stringify(data, null, 2) + "\n";
}

/** Repo-specific: the files a release stamps and how. */
export const Stamp = Object.freeze({
  VERSION_PATH,
  LOCK_PATH,
  CHANGELOG_PATH,
  PATHS: Object.freeze([VERSION_PATH, LOCK_PATH, CHANGELOG_PATH]),

  /**
   * @param {string} source
   * @returns {string}
   */
  versionIn(source) {
    return String(JSON.parse(source).version ?? "");
  },

  /**
   * @param {string} source
   * @param {import("./version.js").Version} version
   * @returns {string}
   */
  versionSource(source, version) {
    const data = parseCanonical(source, VERSION_PATH);
    data.version = version.toString();
    return dump(data);
  },

  /**
   * @param {string} source
   * @param {import("./version.js").Version} version
   * @returns {string}
   */
  lockSource(source, version) {
    const data = parseCanonical(source, LOCK_PATH);
    data.version = version.toString();
    if (data.packages?.[""]) data.packages[""].version = version.toString();
    return dump(data);
  },

  /**
   * @param {string} text
   * @param {import("./release.js").Release} release
   * @returns {string}
   */
  changelogText(text, release) {
    const notes = release.notes();
    const prefix = `## ${release.version} `;
    if (text.split("\n").some((line) => line === prefix.trimEnd() || line.startsWith(prefix))) {
      throw new Error(`## ${release.version} exists`);
    }
    const first = text.search(/^## \d/m);
    if (first === -1) throw new Error("no release heading in the changelog");
    return text.slice(0, first) + notes + "\n" + text.slice(first);
  },
});
