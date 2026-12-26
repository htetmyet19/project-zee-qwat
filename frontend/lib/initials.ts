// Avatar initials for the profile menu.

/**
 * Uppercase initials: the first character of the first and last words
 * ("Aye Aye Mon" -> "AM"), one for a single word, "?" for a blank name.
 * Takes whole code points, so Myanmar script works too.
 */
export function initials(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return "?";
  }
  const first = Array.from(words[0])[0];
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : "";
  return (first + last).toUpperCase();
}
