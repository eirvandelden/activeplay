import { parseArgs } from "node:util";
import { Check, Fragment, Shell } from "../semver.js";

// Usage: node script/semver/bin/surface.js --base <ref> --head <ref>
function run() {
  const { values } = parseArgs({ options: { base: { type: "string" }, head: { type: "string" } } });
  if (!values.base || !values.head) throw new Fragment.Invalid("both --base and --head are needed");
  const check = Check.between({ base: values.base, head: values.head });
  const verdict = check.verdict();
  const problems = check.fragmentProblems();
  const out = [`Declared level: ${check.declared()}`, ...verdict.lines(), ...problems.map((problem) => `FAIL ${problem}`)];
  if (!verdict.isPassed()) out.push("Declare a higher level in changelog.d/<slug>.md, or add `overrides:` with a reason.");
  process.stdout.write(out.join("\n") + "\n");
  return verdict.isPassed() && problems.length === 0 ? 0 : 1;
}

try {
  process.exitCode = run();
} catch (error) {
  if (!(error instanceof Fragment.Invalid || error instanceof Shell.Failed || error?.code?.startsWith("ERR_PARSE_ARGS"))) throw error;
  process.stderr.write(`semver check failed: ${error.message}\n`);
  process.exitCode = 1;
}
