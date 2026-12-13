// Test support for the no-leak checks of the rewards page (docs/PROGRESS.md section 8): does a text carry a secret?

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * True when `text` carries `secret`. A Latin word or spelling counts only as a whole word, in any case: "car" is found in
 * "Car" or `"word":"car"` but not in the colour token "card" or in "scarf". Anything else (Thai, which has no word
 * boundaries, or a source path) counts as a plain substring. (JavaScript's \b only knows ASCII letters, so `\bแมว\b` would
 * never match: Thai must not go through a word-boundary pattern.)
 */
export function carriesSecret(text: string, secret: string): boolean {
  if (/^[A-Za-z][A-Za-z' -]*$/.test(secret)) return new RegExp(`(?<![A-Za-z])${escape(secret)}(?![A-Za-z])`, "i").test(text);
  return text.includes(secret);
}
