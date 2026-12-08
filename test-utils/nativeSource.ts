import { readFileSync } from "node:fs";
import { join } from "node:path";

/** A source file of the repo, by its path from the root. */
export const readSource = (path: string) =>
  readFileSync(join(__dirname, "..", path), "utf8");

/** The number a native declaration holds, its digit separators dropped. */
export const declared = (path: string, pattern: RegExp): number => {
  const match = readSource(path).match(pattern);
  if (!match) throw new Error(`${pattern} not found in ${path}`);
  return Number(match[1].replaceAll("_", ""));
};
