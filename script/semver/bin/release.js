import { Repository } from "../semver.js";

if (process.env.GITHUB_ACTIONS !== "true") {
  process.stderr.write("semver release runs only in GitHub Actions: it resets and cleans the checkout\n");
  process.exit(1);
}

const released = new Repository().publish();
process.stdout.write(released ? `released ${released}\n` : "nothing to release\n");
