// Pure module (no Deno/URL imports) so vitest can import it directly.

// The foods kept out of the plan while someone is pregnant, one rule each. A
// household can switch a rule off (households.pregnancy_allowed holds the keys
// it has switched off); the defaults follow common public-health guidance.
// `rule` is what the planner's model is told; `terms` are the words the code
// itself refuses, whatever the model says.
export interface PregnancyCategory {
  key: string;
  label: string;
  rule: string;
  terms: string[];
}

export const PREGNANCY_CATEGORIES: PregnancyCategory[] = [
  {
    key: "deli",
    label: "Deli meats and cold cured meats",
    rule: "deli meats or cold cured meats (salami, prosciutto, cold cuts) unless the recipe heats them until steaming hot",
    terms: [],
  },
  {
    key: "raw",
    label: "Raw or undercooked meat, eggs, fish and shellfish",
    rule: "raw or undercooked meat, eggs, fish or shellfish, including sushi, sashimi, tartare and ceviche",
    terms: ["sushi", "sashimi", "tartare", "ceviche", "carpaccio", "gravlax", "crudo"],
  },
  {
    key: "mercury",
    label: "High-mercury fish",
    rule: "high-mercury fish (shark, swordfish, king mackerel, tilefish, bigeye tuna, marlin)",
    terms: ["shark", "swordfish", "king mackerel", "tilefish", "bigeye tuna", "marlin"],
  },
  {
    key: "dairy",
    label: "Unpasteurized dairy and soft or blue cheeses",
    rule: "unpasteurized milk or dairy, and soft mould-ripened or blue-veined cheeses (brie, camembert, gorgonzola, roquefort) unless they are pasteurized",
    terms: [],
  },
  {
    key: "sprouts",
    label: "Raw sprouts",
    rule: "raw sprouts (alfalfa, bean, clover, radish)",
    terms: [],
  },
  {
    key: "liver",
    label: "Liver and pâté",
    rule: "liver and pâté",
    terms: ["liver", "pâté", "pate", "liverwurst", "foie gras"],
  },
  {
    key: "alcohol",
    label: "Alcohol, including in sauces",
    rule: "alcohol in any form (wine, beer, spirits, liqueur), including in sauces",
    terms: [
      "wine", "beer", "liqueur", "rum", "vodka", "whisky", "whiskey", "bourbon", "brandy", "sake",
      "sherry", "tequila", "vermouth", "champagne", "prosecco", "cognac", "marsala", "gin", "mirin",
    ],
  },
];

// The instruction for the planner's model, leaving out the rules the household
// has switched off. Empty when every rule is off.
export function pregnancyAvoidRule(allowed: string[] = []): string {
  const rules = PREGNANCY_CATEGORIES.filter((category) => !allowed.includes(category.key)).map((category) => category.rule);
  if (rules.length === 0) return "";
  return `A household member is pregnant. NEVER include recipes containing: ${rules.join("; ")}.`;
}

export const PREGNANCY_AVOID_RULE = pregnancyAvoidRule();

export const PREGNANCY_BANNED_TERMS: string[] = [
  "wine", "beer", "liqueur", "rum", "vodka", "whisky", "whiskey", "bourbon", "brandy", "sake",
  "liver", "pâté", "pate", "shark", "swordfish", "king mackerel", "tilefish",
  "bigeye tuna", "marlin", "sushi", "sashimi", "tartare", "ceviche",
  "liverwurst", "foie gras", "carpaccio", "gravlax", "crudo", "sherry", "tequila", "vermouth",
  "champagne", "prosecco", "cognac", "marsala", "gin", "mirin",
];

const MS_PER_DAY = 86400000;
const OVERDUE_GRACE_DAYS = 28;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// "pate" takes no plural suffix so "pates" stays safe ("pâtés" still matches via "pâté").
const NO_PLURAL_TERMS = new Set(["pate"]);

function termPattern(term: string): RegExp {
  const normalized = escapeRegex(term.normalize("NFC").toLowerCase());
  let body: string;
  if (NO_PLURAL_TERMS.has(term)) body = normalized;
  else if (normalized.endsWith("y")) body = `${normalized.slice(0, -1)}(y|ys|ies)`;
  else body = `${normalized}(s|es)?`;
  return new RegExp(`(^|[^a-z0-9])${body}([^a-z0-9]|$)`);
}

const PATTERNS_BY_CATEGORY: { key: string; label: string; patterns: { term: string; pattern: RegExp }[] }[] =
  PREGNANCY_CATEGORIES.map((category) => ({
    key: category.key,
    label: category.label,
    patterns: category.terms.map((term) => ({ term, pattern: termPattern(term) })),
  }));

// Non-alcoholic phrases that contain a banned term; removed before matching.
const SAFE_PHRASE_PATTERN =
  /(^|[^a-z0-9])(wine vinegars?|ginger beers?|root beers?|pate (brisee|brisée|sucree|sucrée))(?=[^a-z0-9]|$)/g;

// `allowed` holds the keys of the rules the household has switched off.
export function isPregnancyUnsafe(recipeName: string, ingredientNames: string[], allowed: string[] = []): boolean {
  const texts = [recipeName, ...ingredientNames].map((t) =>
    (t ?? "").normalize("NFC").toLowerCase().replace(SAFE_PHRASE_PATTERN, "$1 ")
  );
  const patterns = PATTERNS_BY_CATEGORY.filter((category) => !allowed.includes(category.key)).flatMap((category) => category.patterns);
  return texts.some((text) => patterns.some(({ pattern }) => pattern.test(text)));
}

// Drinks and liqueurs known by a name of their own, for telling whether a
// beverage has alcohol in it. Not part of the pregnancy rules above, which the
// planner applies to every recipe: "port" and "martini" would trip on food.
const ALCOHOLIC_DRINK_TERMS = [
  "baileys", "irish cream", "kahlua", "amaretto", "schnapps", "cointreau", "triple sec", "grand marnier",
  "aperol", "campari", "limoncello", "mezcal", "scotch", "port", "sangria", "mimosa", "margarita", "mojito",
  "martini", "daiquiri", "negroni", "hot toddy", "irish coffee", "hard cider", "spiked", "boozy", "cocktail",
];
const ALCOHOL_PATTERNS = [
  ...(PREGNANCY_CATEGORIES.find((category) => category.key === "alcohol")?.terms ?? []),
  ...ALCOHOLIC_DRINK_TERMS,
].map(termPattern);

// A drink named as having none: "non-alcoholic wine", "alcohol-free beer", "virgin mojito".
const NO_ALCOHOL_PATTERN = /(^|[^a-z0-9])(non[- ]?alcoholic|alcohol[- ]free|de-?alcoholi[sz]ed|zero[- ]proof|virgin)\s+[a-z]+(\s+[a-z]+)?/g;

// Whether a drink has alcohol in it, from its name and its ingredients' names.
// Used for beverages only (who is given a share of one); food cooked with wine
// is the pregnancy rules' business, not this.
export function containsAlcohol(recipeName: string, ingredientNames: string[]): boolean {
  // A drink named as having none has none, whatever stands in for the wine in it
  const name = (recipeName ?? "").normalize("NFC").toLowerCase();
  if (/(^|[^a-z0-9])(non[- ]?alcoholic|alcohol[- ]free|virgin|mocktails?)([^a-z0-9]|$)/.test(name)) return false;
  const texts = [recipeName, ...ingredientNames].map((t) =>
    (t ?? "").normalize("NFC").toLowerCase().replace(SAFE_PHRASE_PATTERN, "$1 ").replace(NO_ALCOHOL_PATTERN, "$1 ")
  );
  return texts.some((text) => ALCOHOL_PATTERNS.some((pattern) => pattern.test(text)));
}

// Which rule a recipe trips, and on which word: for telling the household why.
// Only the rules that can be recognised by a word are found this way; deli
// meats, soft cheeses and raw sprouts are not.
export function pregnancyUnsafeMatch(
  recipeName: string,
  ingredientNames: string[],
  allowed: string[] = [],
): { key: string; label: string; term: string } | null {
  const texts = [recipeName, ...ingredientNames].map((t) =>
    (t ?? "").normalize("NFC").toLowerCase().replace(SAFE_PHRASE_PATTERN, "$1 ")
  );
  for (const category of PATTERNS_BY_CATEGORY) {
    if (allowed.includes(category.key)) continue;
    for (const { term, pattern } of category.patterns) {
      if (texts.some((text) => pattern.test(text))) return { key: category.key, label: category.label, term };
    }
  }
  return null;
}

// The rules switched off for the household as a whole: only those that every
// currently pregnant person has switched off for themselves. One person keeping
// a rule keeps it for the shared plan.
export function pregnancyAllowedFor(
  rows: { is_pregnant: boolean; due_date: string | null; pregnancy_allowed?: string[] | null }[],
  today: Date,
): string[] {
  const pregnant = rows.filter((row) => isCurrentlyPregnant(row, today));
  if (pregnant.length === 0) return [];
  return PREGNANCY_CATEGORIES.map((category) => category.key).filter((key) =>
    pregnant.every((row) => (row.pregnancy_allowed ?? []).includes(key))
  );
}

function utcDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / MS_PER_DAY);
}

// Fails safe: a pregnant row counts as currently pregnant with no due date, a
// due date more than 300 days out (likely a typo), or up to 28 days overdue.
export function isCurrentlyPregnant(
  row: { is_pregnant: boolean; due_date: string | null },
  today: Date,
): boolean {
  if (!row.is_pregnant) return false;
  if (!row.due_date) return true;
  const daysUntilDue = utcDayNumber(new Date(`${row.due_date}T00:00:00Z`)) - utcDayNumber(today);
  return daysUntilDue >= -OVERDUE_GRACE_DAYS;
}
