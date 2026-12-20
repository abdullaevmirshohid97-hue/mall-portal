// One search key for Uzbek Latin, Uzbek Cyrillic and Russian (PRD F3, Stage 2D).
// Text and query go through the same function, so "Шарқ", "Sharq" and "sharq"
// all become "sharq", and "Ўзбек" matches "O'zbek". Pure: unit-tested.

const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
  // Uzbek-only letters.
  ў: "o", қ: "q", ғ: "g", ҳ: "h",
};

/** Apostrophe-like marks used in o', g' and the tutuq belgisi. */
const APOSTROPHES = /[ʻʼ'`’‘]/g;

/**
 * Lowercase ASCII words separated by single spaces.
 * - Cyrillic letters are written in Uzbek Latin (қ -> q, ў -> o, ш -> sh).
 * - o' / g' lose the apostrophe, so they equal ў / ғ.
 * - "ye" becomes "e": Latin writes "Yer" where Cyrillic writes "Ер".
 * - Accents and every other sign become a space.
 */
export function searchKey(text: string): string {
  // NFC first: й, ў, ё must stay one letter. NFKD would split them into a base
  // letter + a mark, and the mark is what the accent strip below removes.
  let out = "";
  for (const ch of text.normalize("NFC").toLowerCase()) out += CYRILLIC[ch] ?? ch;
  return out
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(APOSTROPHES, "")
    .replace(/ye/g, "e")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Longest query we look at; the rest is ignored (keeps the work per request small). */
export const MAX_QUERY = 80;

/** The query's words, each already a search key; empty array = no filter. */
export function queryWords(query: string | undefined): string[] {
  if (!query) return [];
  const key = searchKey(query.slice(0, MAX_QUERY));
  return key ? [...new Set(key.split(" "))].slice(0, 8) : [];
}

/** True when every query word appears somewhere in the text key (order free, partial words ok). */
export function matchesWords(textKey: string, words: readonly string[]): boolean {
  return words.every((w) => textKey.includes(w));
}

/** Search key built from every language of a name plus extra strings (unit number, ...). */
export function searchKeyOf(name: Partial<Record<string, string>> | null | undefined, ...extra: (string | null | undefined)[]): string {
  const parts = [...Object.values(name ?? {}), ...extra].filter((s): s is string => typeof s === "string" && s !== "");
  return searchKey(parts.join(" "));
}
