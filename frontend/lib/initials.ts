// Avatar initials for the profile menu.

// Myanmar names usually start with an honorific ("Daw Thandar Win"), which
// would otherwise take the first initial. Latin forms are compared lowercase
// and without a trailing dot ("Dr." == "dr").
const HONORIFICS = new Set([
  "u",
  "daw",
  "ko",
  "ma",
  "maung",
  "saw",
  "naw",
  "sayar",
  "saya",
  "sayama",
  "dr",
  "ဦး",
  "ဒေါ်",
  "ကို",
  "မ",
  "မောင်",
  "စော",
  "နော်",
  "ဆရာ",
  "ဆရာမ",
]);

function isHonorific(word: string): boolean {
  return HONORIFICS.has(word.toLowerCase().replace(/\.$/, ""));
}

/**
 * Uppercase initials: the first character of the first and last words
 * ("Aye Aye Mon" -> "AM"), one for a single word, "?" for a blank name.
 * Leading Myanmar honorifics are skipped ("Daw Thandar Win" -> "TW") unless
 * the name is nothing but honorifics. Takes whole code points, so Myanmar
 * script works too.
 */
export function initials(fullName: string): string {
  const all = fullName.trim().split(/\s+/).filter(Boolean);
  if (all.length === 0) {
    return "?";
  }
  const firstName = all.findIndex((word) => !isHonorific(word));
  const words = firstName === -1 ? all : all.slice(firstName);
  const first = Array.from(words[0])[0];
  const last = words.length > 1 ? Array.from(words[words.length - 1])[0] : "";
  return (first + last).toUpperCase();
}
