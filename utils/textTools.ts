/*
 * Truncate a text longer than a certain length
 */
export const tc = (text: string | null | undefined, length = 20) => {
  if (!text) return "";
  return text.length > length ? `${text.substr(0, length)}...` : text;
};

// A comment, or a "<" followed by a tag name. "a < b", "<3" and "<https://...>" are not.
const MARKUP = /<!--[\s\S]*?-->|<(\/?[a-z][a-z0-9-]*)(?:[\s/][^<>]*)?>/gi;
const ENTITY = /&(#[xX][0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g;
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const lineBreakFor = (tag: string): string => {
  if (tag === "/p") return "\n\n";
  return /^(br|\/div|\/li|\/h[1-6])$/.test(tag) ? "\n" : "";
};

const decodeEntity = (entity: string, name: string): string => {
  if (name[0] !== "#") return NAMED_ENTITIES[name];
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
  const stripped = html.replace(MARKUP, (_, tag = "") =>
    lineBreakFor(tag.toLowerCase()),
  );
  // One pass, so "&amp;lt;" reads "&lt;" and is not decoded again.
  const text = stripped.replace(ENTITY, decodeEntity);
  // Only markup leaves gaps behind: a plain text keeps its own blank lines.
  return (
    stripped === html ? text : text.replace(/(?:\n[^\S\n]*){3,}/g, "\n\n")
  ).trim();
};
