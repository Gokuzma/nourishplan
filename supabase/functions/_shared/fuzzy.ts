// Forgiving text matching, shared by every search box on the site and the
// planner's name matching: capitals, accents, punctuation and spacing do not
// matter ("corn starch" finds Cornstarch, "jalapeno" finds Jalapeño), and a
// word may have one letter wrong, missing, extra, or two letters swapped
// ("chiken" finds chicken, "brocoli" finds broccoli).

/** Lower case, accents dropped, anything but letters and digits a space, spaces collapsed. */
export function searchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, " ")
    .trim();
}

/**
 * Whether two words are at most one change apart: one letter wrong, one
 * missing or extra, or two side by side swapped.
 */
export function oneEditApart(a: string, b: string): boolean {
  if (a === b) return true;
  const lengthGap = a.length - b.length;
  if (lengthGap > 1 || lengthGap < -1) return false;
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  if (lengthGap === 0) {
    // One letter wrong, or two side by side swapped
    if (a.slice(start + 1) === b.slice(start + 1)) return true;
    return a[start] === b[start + 1] && a[start + 1] === b[start] && a.slice(start + 2) === b.slice(start + 2);
  }
  // One letter missing from the shorter word
  return lengthGap > 0 ? a.slice(start + 1) === b.slice(start) : a.slice(start) === b.slice(start + 1);
}

// Shorter words must be typed right: "pea" is not "pear"
const TYPO_MIN_LENGTH = 4;

/** Whether a typed word is this word, or the start of it, with at most one slip. */
function typedAs(typed: string, word: string): boolean {
  if (word.startsWith(typed)) return true;
  if (typed.length < TYPO_MIN_LENGTH) return false;
  for (const length of [typed.length - 1, typed.length, typed.length + 1]) {
    if (length >= TYPO_MIN_LENGTH && length <= word.length && oneEditApart(typed, word.slice(0, length))) return true;
  }
  return false;
}

/**
 * How well a text matches what was typed in a search box: 0 when it starts
 * with it, 1 when it holds it, 2 when it matches only with spaces or a slip
 * forgiven, null when it does not match. Every word typed must match.
 * An empty search matches everything (0).
 */
export function searchRank(text: string, query: string): number | null {
  const typed = searchText(query);
  if (!typed) return 0;
  const haystack = searchText(text);
  if (haystack.startsWith(typed)) return 0;
  if (haystack.includes(typed)) return 1;
  const squashed = haystack.replace(/ /g, "");
  if (squashed.includes(typed.replace(/ /g, ""))) return 2;
  const words = haystack.split(" ");
  const everyWord = typed.split(" ").every((typedWord) =>
    haystack.includes(typedWord) || squashed.includes(typedWord) || words.some((word) => typedAs(typedWord, word))
  );
  return everyWord ? 2 : null;
}

/** Whether a text matches what was typed in a search box (see searchRank). */
export function matchesSearch(text: string | null | undefined, query: string): boolean {
  return searchRank(text ?? "", query) !== null;
}

/** Whether any of the texts matches what was typed. */
export function anyMatchesSearch(texts: (string | null | undefined)[], query: string): boolean {
  return matchesSearch(texts.filter(Boolean).join(" "), query);
}

/**
 * The best rank among the texts (see searchRank), null when none matches, for
 * putting the closest matches first.
 */
export function bestSearchRank(texts: (string | null | undefined)[], query: string): number | null {
  let best: number | null = null;
  for (const text of texts) {
    if (!text) continue;
    const rank = searchRank(text, query);
    if (rank !== null && (best === null || rank < best)) best = rank;
  }
  if (best === null && anyMatchesSearch(texts, query)) return 2;
  return best;
}

/**
 * The same word for telling foods apart: spelled the same, or, for words of
 * seven letters or more that start alike, one slip apart ("mozzarela" is
 * mozzarella). Shorter words must match: butter is not batter, and mustard
 * is not custard.
 */
export function sameFoodWord(a: string, b: string): boolean {
  if (a === b) return true;
  return a.length >= 7 && b.length >= 7 && a[0] === b[0] && oneEditApart(a, b);
}
