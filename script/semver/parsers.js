import { createHash } from "node:crypto";

const COMMENT = /^\s*(\/\/|\*|\/\*)/;

// A top-level `const NAME = "text"` binds a name that setShared may use.
function constants(text) {
  const found = {};
  for (const match of text.matchAll(/^const\s+(\w+)\s*=\s*(["'])([^"']*)\2\s*;?\s*$/gm)) found[match[1]] = match[3];
  return found;
}

// The first argument of a call: the text after the opening parenthesis up to the first comma or closing parenthesis
// that is not nested.
function firstArgument(rest) {
  let depth = 0;
  for (let at = 0; at < rest.length; at += 1) {
    const char = rest[at];
    if ("([{".includes(char)) depth += 1;
    else if (depth > 0 && ")]}".includes(char)) depth -= 1;
    else if (depth === 0 && (char === "," || char === ")")) return rest.slice(0, at).trim();
  }
  return rest.trim();
}

// A line up to a `//` comment that sits outside a string.
function code(line) {
  let quote = null;
  for (let at = 0; at < line.length; at += 1) {
    const char = line[at];
    if (quote) {
      if (char === "\\") at += 1;
      else if (char === quote) quote = null;
    } else if ("\"'`".includes(char)) quote = char;
    else if (char === "/" && line[at + 1] === "/") return line.slice(0, at);
  }
  return line;
}

function sharedKey(argument, names) {
  const literal = /^(["'])([^"']*)\1$/.exec(argument);
  if (literal) return `shared:${literal[2]}`;
  if (Object.hasOwn(names, argument)) return `shared:${names[argument]}`;
  return `unparsed:setShared(${argument})`;
}

function optionFacts(name, option) {
  const facts = { [`option:${name}`]: String(option?.type ?? option?.kind ?? "") };
  if (option && "default" in option) facts[`default:${name}`] = typeof option.default === "string" ? option.default : JSON.stringify(option.default);
  const choices = option?.choices ?? option?.options ?? [];
  for (const choice of Array.isArray(choices) ? choices : []) {
    const value = typeof choice === "object" && choice !== null ? choice.value : choice;
    facts[`option:${name}=${value}`] = "";
  }
  return facts;
}

/** Pure functions: file text in, an object of fact => detail out. No git, no IO. */
export const Parsers = Object.freeze({
  /**
   * @param {string} text
   * @returns {{content: string}} the sha256 of the text
   */
  content(text) {
    return { content: createHash("sha256").update(text).digest("hex") };
  },

  /**
   * "shared:<key>" for each setShared("<key>", …) call, or setShared(NAME, …) with a top-level `const NAME = "<key>"`;
   * any other first argument is "unparsed:setShared(<arg>)". The key may sit on a later line. Comments are skipped;
   * shared(…) reads are no fact.
   * @param {string} text
   * @returns {Object<string, string>}
   */
  sharedWrites(text) {
    const names = constants(text);
    const source = text.split("\n").filter((line) => !COMMENT.test(line)).map(code).join("\n");
    const facts = {};
    for (const match of source.matchAll(/\bsetShared\(/g)) {
      facts[sharedKey(firstArgument(source.slice(match.index + match[0].length)), names)] = "";
    }
    return facts;
  },

  /**
   * For each entry of a layout's top-level `options`: "option:<name>" => kind, "option:<name>=<choice value>" => "",
   * "default:<name>" => default. Text that is not JSON is {"unparsed:json": ""}.
   * @param {string} text
   * @returns {Object<string, string>}
   */
  layoutOptions(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { "unparsed:json": "" };
    }
    const options = data?.options ?? {};
    return Object.entries(options).reduce((facts, [name, option]) => Object.assign(facts, optionFacts(name, option)), {});
  },
});
