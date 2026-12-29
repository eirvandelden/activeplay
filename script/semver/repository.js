import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Fragment } from "./fragment.js";
import { Release } from "./release.js";
import { Shell } from "./shell.js";
import { Stamp } from "./stamp.js";
import { Version } from "./version.js";

const ATTEMPTS = 3;
const TAGS = "[0-9]*.[0-9]*.[0-9]*";
const RELEASE_SUBJECT = /^Release (\d+\.\d+\.\d+)$/;
const FRAGMENTS = "changelog.d";
const NO_HOOKS = "core.hooksPath=/dev/null";
const UNQUOTED = "core.quotepath=false";

function lines(text) {
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

function parse(text) {
  try {
    return Version.parse(text);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

function highest(versions) {
  return versions.reduce((top, each) => (each.compare(top) > 0 ? each : top));
}

/** The checkout the run works in. Owns every git and gh call. */
export class Repository {
  static ATTEMPTS = ATTEMPTS;

  #root;
  #branch;
  #runner;
  #clock;
  #lastRefusal = "";

  /**
   * @param {{root?: string, branch?: string, runner?: {call: function(string[]): string}, clock?: function(): Date}} [options]
   */
  constructor({ root = process.cwd(), branch = "main", runner = new Shell(root), clock = () => new Date() } = {}) {
    this.#root = root;
    this.#branch = branch;
    this.#runner = runner;
    this.#clock = clock;
  }

  /** @returns {boolean} */
  isUnreleased() {
    return this.#unreleasedSince(this.#lastPoint());
  }

  /** @returns {Version} */
  latestVersion() {
    const current = Stamp.versionIn(readFileSync(join(this.#root, Stamp.VERSION_PATH), "utf8"));
    return highest([current, ...this.#mergedTags()].map(parse).filter(Boolean));
  }

  /**
   * Every commit subject after a release point, newest first.
   * @param {string | null} point a release point sha, or null for the whole history
   * @returns {string[]}
   */
  subjectsSince(point) {
    const range = point ? [`${point}..HEAD`] : [];
    return lines(this.#git("log", "--format=%s", ...range));
  }

  /** @returns {Fragment[]} */
  fragments() {
    return this.#fragmentPaths().map((path) => Fragment.read(join(this.#root, path)));
  }

  /**
   * The released version, or null when nothing needed a release.
   * @returns {Version | null}
   */
  publish() {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      this.#refresh();
      this.reconcile();
      const point = this.#lastPoint();
      if (!this.#unreleasedSince(point)) return null;
      const version = this.#attempt(this.subjectsSince(point));
      if (version) return this.#released(version);
    }
    throw new Shell.Failed(`the release push was rejected ${ATTEMPTS} times; the last refusal: ${this.#lastRefusal}`);
  }

  /** @returns {void} */
  reconcile() {
    const points = this.#releasePoints();
    const released = this.#published();
    const newest = points.findLastIndex(([, version]) => released.includes(version.toString()));
    points.slice(newest + 1).forEach(([sha, version]) => this.#repair(sha, version));
    this.#moveMajorTags();
  }

  #git(...args) {
    return this.#runner.call(["git", "-c", NO_HOOKS, "-c", UNQUOTED, ...args]);
  }

  #lastPoint() {
    return this.#releasePoints().at(-1)?.[0] ?? null;
  }

  #unreleasedSince(point) {
    return point ? Number(this.#git("rev-list", "--count", `${point}..HEAD`)) > 0 : true;
  }

  // The versions on this branch: a tag on another branch never counts.
  #mergedTags() {
    return lines(this.#git("tag", "--merged", "HEAD", "--list", TAGS));
  }

  // Each major's bare tag follows the newest release of that major.
  #moveMajorTags() {
    const newest = new Map();
    for (const version of this.#mergedTags().map(parse).filter(Boolean)) {
      const top = newest.get(version.majorTag());
      if (!top || version.compare(top) > 0) newest.set(version.majorTag(), version);
    }
    newest.forEach((version) => this.#moveMajorTag(version, true));
  }

  #moveMajorTag(version, onlyWhenStale) {
    const major = version.majorTag();
    const commit = this.#git("rev-parse", `refs/tags/${version}^{commit}`).trim();
    if (onlyWhenStale && this.#remoteCommit(major) === commit) return;
    this.#git("tag", "-f", major, version.toString());
    this.#git("push", "--force", "origin", `refs/tags/${major}`);
  }

  // Oldest first: [sha, Version] of every release point, one per version. A release commit wins.
  #releasePoints() {
    const byVersion = new Map();
    [...this.#backfillCommits(), ...this.#releaseCommits()].forEach((point) => byVersion.set(point[1].toString(), point));
    return [...byVersion.values()].sort((left, right) => left[1].compare(right[1]));
  }

  #releaseCommits() {
    return this.#git("log", "--reverse", "--format=%H%x09%s")
      .split("\n")
      .flatMap((line) => {
        const [sha, subject] = line.split("\t");
        const match = RELEASE_SUBJECT.exec(subject ?? "");
        return match ? [[sha, Version.parse(match[1])]] : [];
      });
  }

  #backfillCommits() {
    const tagged = this.#mergedTags().map(parse).filter(Boolean);
    const newest = tagged.length ? highest(tagged) : null;
    const known = new Set(tagged.map(String));
    const wanted = this.#changelogVersions().filter(
      (version) => !known.has(version.toString()) && (!newest || version.compare(newest) > 0),
    );
    const boundary = newest ? [[this.#git("rev-list", "-n1", `refs/tags/${newest}`).trim(), newest]] : [];
    return [...boundary, ...this.#firstHolders(newest, wanted)];
  }

  #changelogVersions() {
    const text = readFileSync(join(this.#root, Stamp.CHANGELOG_PATH), "utf8");
    return [...text.matchAll(/^## (\d+\.\d+\.\d+) - /gm)].map((match) => Version.parse(match[1]));
  }

  #firstHolders(newest, wanted) {
    if (wanted.length === 0) return [];
    const range = newest ? [`refs/tags/${newest}..HEAD`] : [];
    const log = this.#git("log", "--first-parent", "--reverse", "--format=%H", ...range, "--", Stamp.VERSION_PATH);
    const found = new Map();
    for (const sha of lines(log)) {
      if (found.size === wanted.length) break;
      const held = parse(Stamp.versionIn(this.#git("show", `${sha}:${Stamp.VERSION_PATH}`)));
      const version = held && wanted.find((each) => each.compare(held) === 0);
      if (version && !found.has(version.toString())) found.set(version.toString(), [sha, version]);
    }
    const missing = wanted.find((version) => !found.has(version.toString()));
    if (missing) throw new Shell.Failed(`no commit on ${this.#branch} holds version ${missing} in ${Stamp.VERSION_PATH}`);
    return [...found.values()];
  }

  #fragmentPaths() {
    const listed = lines(this.#git("ls-files", FRAGMENTS)).filter((path) => path !== `${FRAGMENTS}/README.md`);
    listed.forEach((path) => Fragment.refuseMisplaced(path, FRAGMENTS));
    return listed
      .map((path) => [this.#addedAt(path), path])
      .sort((left, right) => left[0] - right[0] || (left[1] < right[1] ? -1 : 1))
      .map(([, path]) => path);
  }

  #addedAt(path) {
    return Number(lines(this.#git("log", "--diff-filter=A", "--format=%ct", "--", path)).at(0) ?? 0);
  }

  #refresh() {
    this.#git("fetch", "--force", "origin", this.#branch, "--tags");
    this.#git("reset", "--hard", `origin/${this.#branch}`);
    this.#git("clean", "-fdq");
  }

  #published() {
    const output = this.#runner.call(["gh", "release", "list", "--limit", "1000", "--json", "tagName", "--jq", ".[].tagName"]);
    return lines(output);
  }

  #remoteCommit(tag) {
    const output = this.#git("ls-remote", "--tags", "origin", `refs/tags/${tag}`, `refs/tags/${tag}^{}`);
    return lines(output).at(-1)?.split(/\s+/)[0] ?? null;
  }

  #repair(sha, version) {
    const tag = version.toString();
    const remote = this.#remoteCommit(tag);
    if (remote && remote !== sha) throw new Shell.Failed(`tag ${tag} points at ${remote}, not ${sha}`);
    if (!remote) {
      this.#git("update-ref", `refs/tags/${tag}`, sha);
      this.#git("push", "origin", `refs/tags/${tag}`);
    }
    this.#createRelease(tag, sha);
  }

  #createRelease(tag, sha) {
    const notes = this.#section(this.#git("show", `${sha}:${Stamp.CHANGELOG_PATH}`), tag);
    this.#runner.call(["gh", "release", "create", tag, "--verify-tag", "--title", tag, "--notes", notes]);
  }

  // The CHANGELOG section without its heading line; the release title is the tag.
  #section(changelog, version) {
    const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp("^## " + escaped + " - [^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))", "m");
    const body = (pattern.exec(changelog)?.[1] ?? "").trim();
    return body === "" ? `Release ${version}` : body;
  }

  #attempt(subjects) {
    try {
      const release = Release.plan({ latest: this.latestVersion(), fragments: this.fragments(), date: this.#clock(), subjects });
      this.#commit(release);
      return this.#isPushed(release.version) ? release.version : this.#rollback();
    } catch (error) {
      this.#rollback();
      throw error;
    }
  }

  #commit(release) {
    const tag = release.version.toString();
    if (this.#git("tag", "--list", tag).trim() !== "") throw new Shell.Failed(`tag ${tag} already exists`);
    if (release.consumed().length) this.#git("rm", "-q", "--", ...release.consumed());
    this.#write(Stamp.VERSION_PATH, (source) => Stamp.versionSource(source, release.version));
    this.#write(Stamp.LOCK_PATH, (source) => Stamp.lockSource(source, release.version));
    this.#write(Stamp.CHANGELOG_PATH, (text) => Stamp.changelogText(text, release));
    this.#git("add", ...Stamp.PATHS);
    this.#git("commit", "-q", "-m", `Release ${tag}`, "-m", "[skip ci]");
    this.#verifyCommit();
  }

  #write(path, change) {
    const full = join(this.#root, path);
    writeFileSync(full, change(readFileSync(full, "utf8")));
  }

  #verifyCommit() {
    const changed = lines(this.#git("diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD"));
    const stray = changed.filter((path) => !Stamp.PATHS.includes(path) && !path.startsWith(`${FRAGMENTS}/`));
    if (stray.length) throw new Shell.Failed(`the release commit would hold ${stray.join(", ")}`);
  }

  // False only when origin refuses the branch as "fetch first" or "non-fast-forward": a lost race, retried.
  // Any other failure is thrown, so the run stops on the first attempt.
  #isPushed(version) {
    this.#git("update-ref", `refs/tags/${version}`, "HEAD");
    try {
      this.#git("push", "--atomic", "origin", `HEAD:refs/heads/${this.#branch}`, `refs/tags/${version}`);
      return true;
    } catch (error) {
      if (!(error instanceof Shell.Failed) || !this.#isLostRace(error.message)) throw error;
      this.#lastRefusal = error.message;
      return false;
    }
  }

  #isLostRace(message) {
    const branch = this.#branch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^\\s*!\\s+\\[rejected\\]\\s+\\S+ -> ${branch} \\((fetch first|non-fast-forward)\\)\\s*$`, "m").test(message);
  }

  #rollback() {
    lines(this.#git("tag", "--list", TAGS)).forEach((tag) => {
      if (this.#git("ls-remote", "--tags", "origin", `refs/tags/${tag}`).trim() === "") this.#git("tag", "-d", tag);
    });
    this.#git("reset", "--hard", `origin/${this.#branch}`);
    return null;
  }

  // After the atomic push and outside every catch: a refused major tag push fails the run, and the next reconcile repairs it.
  #released(version) {
    this.#moveMajorTag(version, false);
    this.#createRelease(version.toString(), this.#git("rev-parse", "HEAD").trim());
    return version;
  }
}
