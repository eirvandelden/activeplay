import { spawnSync } from "node:child_process";

/** Runs a command in a directory and returns its stdout; throws when it fails. */
export class Shell {
  /** The error a failed command throws. */
  static Failed = class Failed extends Error {
    constructor(message) {
      super(message);
      this.name = "Shell.Failed";
    }
  };

  #root;
  #env;

  /**
   * @param {string} [root]
   * @param {{env?: object}} [options]
   */
  constructor(root = process.cwd(), { env = process.env } = {}) {
    this.#root = root;
    this.#env = env;
  }

  /**
   * @param {string[]} command
   * @returns {string}
   */
  call(command) {
    const [program, ...args] = command;
    const result = spawnSync(program, args, { cwd: this.#root, env: this.#env, encoding: "utf8" });
    if (result.error) throw new Shell.Failed(`${command.join(" ")} failed: ${result.error.message}`);
    if (result.status !== 0) throw new Shell.Failed(`${command.join(" ")} failed: ${result.stderr}`);
    return result.stdout;
  }
}
