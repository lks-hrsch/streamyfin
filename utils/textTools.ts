/*
 * Truncate a text longer than a certain length
 */
export const tc = (text: string | null | undefined, length = 20) => {
  if (!text) return "";
  return text.length > length ? `${text.substr(0, length)}...` : text;
};

// A comment, or a "<" followed by a tag name. "a < b", "<3" and "<https://...>" are not.
const MARKUP = /<!--[\s\S]*?-->|<(\/?[a-z][a-z0-9-]*)(?:[\s/][^<>]*)?>/gi;
const ENTITY = /&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g;
const NAMED_ENTITIES = new Map(
  Object.entries({
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    ndash: "\u2013",
    mdash: "\u2014",
    hellip: "\u2026",
    lsquo: "\u2018",
    rsquo: "\u2019",
    ldquo: "\u201c",
    rdquo: "\u201d",
  }),
);
// "eacute" is "e" and a combining acute, which NFC joins into one letter.
const ACCENTED = /^([a-zA-Z])(grave|acute|circ|tilde|uml|ring|cedil)$/;
const ACCENTS: Record<string, string> = {
  grave: "\u0300",
  acute: "\u0301",
  circ: "\u0302",
  tilde: "\u0303",
  uml: "\u0308",
  ring: "\u030a",
  cedil: "\u0327",
};

// Tags that end a line, reduced to three kinds; other markup is dropped.
const breakTag = (tag: string): string => {
  const name = tag.replace("/", "").toLowerCase();
  if (name === "br" || name === "p") return `<${name}>`;
  return /^(div|li|h[1-6])$/.test(name) ? "<div>" : "";
};

// A run of those, with the source whitespace behind each.
const BREAK_RUN = /((?:<(?:br|p|div)>\s*)+)/;

// Every br is a line, a paragraph leaves a blank one.
const newlinesFor = (run: string): string =>
  "\n".repeat(
    Math.max(run.split("<br>").length - 1, run.includes("<p>") ? 2 : 1),
  );

const decodeEntity = (entity: string, name: string): string => {
  if (name[0] !== "#") {
    const accented = ACCENTED.exec(name);
    if (!accented) return NAMED_ENTITIES.get(name) ?? entity;
    const joined = (accented[1] + ACCENTS[accented[2]]).normalize("NFC");
    return joined.length === 1 ? joined : entity;
  }
  // "#x41" reads as "0x41" once the "#" is a "0".
  const code = Number(
    name[1] === "x" || name[1] === "X" ? `0${name.slice(1)}` : name.slice(1),
  );
  // fromCodePoint throws past the last code point.
  return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
};

/*
 * The readable plain text of a string that may hold HTML
 */
export const htmlToText = (html: string): string => {
  // A plain text keeps its own lines and blank lines.
  if (html.search(MARKUP) < 0) {
    return html.replace(ENTITY, decodeEntity).trim();
  }
  const text = html
    .replace(MARKUP, (_, tag = "") => breakTag(tag))
    .split(BREAK_RUN)
    // Odd parts are the runs: whitespace next to one is the source's own.
    .map((part, i) => (i % 2 ? newlinesFor(part) : part.trim()))
    .join("");
  // Decoded once and last, so "&amp;lt;" reads "&lt;" and "&lt;p&gt;" stays.
  return text
    .replace(ENTITY, decodeEntity)
    .replace(/(?:\n[^\S\n]*){3,}/g, "\n\n")
    .trim();
};
