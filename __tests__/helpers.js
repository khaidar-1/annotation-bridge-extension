import { readFileSync } from "fs";
import { join } from "path";
import { runInThisContext } from "vm";

const EXT_DIR = join(import.meta.dirname, "..");

/**
 * Load a plain JS file from the extension directory and execute it in
 * the current global scope, just like a browser <script> tag would.
 * Functions declared with `function` keyword become globals.
 */
export function loadScript(filename) {
  const code = readFileSync(join(EXT_DIR, filename), "utf-8");
  runInThisContext(code, { filename });
}

/**
 * Load shared.js first, then the target script — mimics the manifest
 * content_scripts array ordering ["shared.js", "content.js"].
 */
export function loadWithShared(filename) {
  loadScript("shared.js");
  loadScript(filename);
}
