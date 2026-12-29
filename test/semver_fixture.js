import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Shell } from "../script/semver/shell.js";

const made = [];

process.on("exit", () => made.forEach((path) => rmSync(path, { recursive: true, force: true })));

export function tempDir() {
  const path = mkdtempSync(join(tmpdir(), "semver-"));
  made.push(path);
  return path;
}

/** Writes a fragment (or any text) to a temp file and returns its path. */
export function tempFile(text, name = "fragment.md") {
  const path = join(tempDir(), name);
  writeFileSync(path, text);
  return path;
}

/** The environment every fixture git process runs with: no global config, no inherited GIT_ variable, no GITHUB_ACTIONS. */
export function cleanEnv() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_") && name !== "GITHUB_ACTIONS"));
  env.GIT_CONFIG_NOSYSTEM = "1";
  env.GIT_CONFIG_GLOBAL = join(tempDir(), "gitconfig");
  writeFileSync(env.GIT_CONFIG_GLOBAL, "");
  return env;
}

export function json(data) {
  return JSON.stringify(data, null, 2) + "\n";
}

export const FIXED_CLOCK = () => new Date(2026, 1, 3, 12, 0, 0);

/** A working repository with a bare origin, tag 1.0.0 published, and a fake gh that records its calls. */
export class Fixture {
  constructor({ tagged = true } = {}) {
    const base = tempDir();
    this.origin = join(base, "origin.git");
    this.root = join(base, "work");
    this.env = cleanEnv();
    this.published = tagged ? ["1.0.0"] : [];
    this.created = [];
    this.minute = 0;
    mkdirSync(this.root);
    this.shell = new Shell(base, { env: this.env });
    this.shell.call(["git", "init", "-q", "--bare", "-b", "main", this.origin]);
    this.#setUp(tagged);
  }

  git(...args) {
    this.minute += 1;
    const date = new Date(Date.UTC(2026, 0, 1, 0, this.minute)).toISOString();
    const env = { ...this.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
    return new Shell(this.root, { env }).call(["git", ...args]);
  }

  write(path, text) {
    const full = join(this.root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }

  read(path) {
    return readFileSync(join(this.root, path), "utf8");
  }

  commit(message, files = {}) {
    Object.entries(files).forEach(([path, text]) => this.write(path, text));
    this.git("add", "-A");
    this.git("commit", "-q", "-m", message);
    return this.git("rev-parse", "HEAD").trim();
  }

  /** A merged pull request: a commit on main that is pushed to origin. */
  merge(message, files = {}) {
    const sha = this.commit(message, files);
    this.git("push", "-q", "origin", "main");
    return sha;
  }

  /** A merged pull request that carries a version bump and a CHANGELOG section, as the old flow did. */
  mergeVersion(version, text = "- a change", message = `Add ${version}`) {
    const changelog = this.read("CHANGELOG.md").replace("\n## ", `\n## ${version} - 2026-01-02\n\n### Added\n\n${text}\n\n## `);
    return this.merge(message, {
      "package.json": json({ name: "fixture", version }),
      "package-lock.json": json({ name: "fixture", version, packages: { "": { name: "fixture", version } } }),
      "CHANGELOG.md": changelog,
    });
  }

  mergeFragment(name, level, section = "### Added\n\n- something new") {
    return this.merge(`Add ${name}`, { [`changelog.d/${name}.md`]: `---\nlevel: ${level}\n---\n\n${section}\n` });
  }

  /** A topic branch off the current one, checked out. */
  branch(name) {
    this.git("checkout", "-q", "-b", name);
  }

  /** Deletes a tracked file in the working tree. */
  remove(path) {
    rmSync(join(this.root, path), { force: true });
  }

  /** Another clone pushes a commit to origin's main, so a push from this clone is rejected. */
  advanceOrigin() {
    const other = join(tempDir(), "other");
    const shell = new Shell(tempDir(), { env: this.env });
    shell.call(["git", "clone", "-q", this.origin, other]);
    const git = (...args) => new Shell(other, { env: this.env }).call(["git", ...args]);
    git("config", "user.name", "Other");
    git("config", "user.email", "other@example.test");
    git("config", "commit.gpgsign", "false");
    writeFileSync(join(other, "other.txt"), `${Math.random()}\n`);
    git("add", "-A");
    git("commit", "-q", "-m", "another merge");
    git("push", "-q", "origin", "main");
  }

  originGit(...args) {
    return new Shell(this.origin, { env: this.env }).call(["git", ...args]).trim();
  }

  /** The runner a Repository uses: real git here, a recording fake for gh. `before` sees each git command first. */
  runner({ before = () => {} } = {}) {
    const real = new Shell(this.root, { env: this.env });
    return {
      call: (command) => {
        if (command[0] === "gh") return this.#gh(command);
        before(command);
        return real.call(command);
      },
    };
  }

  #gh(command) {
    if (command[2] === "list") return this.published.join("\n");
    const tag = command[3];
    this.created.push({ tag, notes: command[command.indexOf("--notes") + 1] });
    this.published.push(tag);
    return "";
  }

  #setUp(tagged) {
    this.git("init", "-q", "-b", "main");
    this.git("config", "user.name", "Fixture");
    this.git("config", "user.email", "fixture@example.test");
    this.git("config", "commit.gpgsign", "false");
    this.git("config", "tag.gpgsign", "false");
    this.git("config", "core.hooksPath", "/dev/null");
    this.git("remote", "add", "origin", this.origin);
    this.commit("Initial commit", {
      "package.json": json({ name: "fixture", version: "1.0.0" }),
      "package-lock.json": json({ name: "fixture", version: "1.0.0", packages: { "": { name: "fixture", version: "1.0.0" } } }),
      "CHANGELOG.md": "# Changelog\n\n## 1.0.0 - 2026-01-01\n\n### Added\n\n- first\n",
      "changelog.d/README.md": "# Changelog fragments\n",
    });
    this.git("push", "-q", "origin", "main");
    if (!tagged) return;
    this.git("tag", "1.0.0");
    this.git("push", "-q", "origin", "refs/tags/1.0.0");
  }
}
