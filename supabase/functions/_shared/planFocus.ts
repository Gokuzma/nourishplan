// What the household asks for before a plan or a batch of suggestions is made:
// a "new recipes ↔ what we have" choice, and free-text ideas for the week.

// 0 = new recipes, 1 = balanced (the stored settings, unchanged), 2 = use what
// we have, 3 = only what we have (no recipe that needs anything bought).
export type InventoryFocus = 0 | 1 | 2 | 3;

export function parseInventoryFocus(raw: unknown): InventoryFocus {
  return raw === 0 || raw === 2 || raw === 3 ? raw : 1;
}

export interface RecipeMix {
  favorites: number;
  liked: number;
  novel: number;
}

const NEW_RECIPES_NOVEL_SHARE = 50;

// Maps the choice onto the planner's existing levers, so no extra prompt rule
// is needed: where Inventory sits in the priority order, the share of
// never-cooked recipes, and whether the pantry lists are sent to the model at
// all. Every other priority (Budget included) keeps its place.
export function applyInventoryFocus(
  focus: InventoryFocus,
  priorityOrder: string[],
  recipeMix: RecipeMix,
): { priorityOrder: string[]; recipeMix: RecipeMix; sendPantry: boolean } {
  if (focus === 1) return { priorityOrder, recipeMix, sendPantry: true };

  const others = priorityOrder.filter((p) => p.toLowerCase() !== "inventory");
  // "Only what we have" leans the same way; the planner also keeps to the stock (generate-plan)
  if (focus === 2 || focus === 3) {
    return { priorityOrder: ["Inventory", ...others], recipeMix, sendPantry: true };
  }

  const novel = Math.max(recipeMix.novel, NEW_RECIPES_NOVEL_SHARE);
  const rest = 100 - novel;
  const known = recipeMix.favorites + recipeMix.liked;
  const favorites = known > 0 ? Math.round((rest * recipeMix.favorites) / known) : rest;
  return {
    priorityOrder: others.length > 0 ? [...others, "Inventory"] : [],
    recipeMix: { favorites, liked: rest - favorites, novel },
    sendPantry: false,
  };
}

const MAX_IDEAS_CHARS = 300;

// Free text from the family ("tacos one night, something with salmon").
export function sanitizeWeekIdeas(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\x00-\x1F\x7F]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_IDEAS_CHARS);
}

// True when any ingredient names a banned food as a whole word, singular or
// plural: "mushrooms" bans "cremini mushroom", "egg" does not ban "eggplant".
export function containsBannedIngredient(ingredientNames: string[], bannedNames: string[]): boolean {
  const patterns = bannedNames
    .map((name) => name.trim().toLowerCase().replace(/(es|s)$/, ""))
    .filter((stem) => stem.length >= 2)
    .map((stem) => new RegExp(`\\b${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(s|es)?\\b`));
  return ingredientNames.some((ingredient) => patterns.some((pattern) => pattern.test(ingredient.toLowerCase())));
}

const IDEA_STOPWORDS = new Set([
  "with", "some", "something", "night", "nights", "week", "this", "that", "more", "less", "like", "want",
  "would", "love", "please", "maybe", "have", "from", "once", "twice", "dinner", "dinners", "lunch", "lunches",
  "breakfast", "breakfasts", "snack", "snacks", "meal", "meals", "food", "dish", "dishes", "recipe", "recipes",
  "nice", "good", "easy", "quick", "least", "also", "and", "the", "for",
]);

// Recipes whose name contains a word from the ideas, so the planner's candidate
// list always includes what the family asked for when the cookbook has it.
export function recipesMatchingIdeas(
  ideas: string,
  recipes: { id: string; name: string }[],
  limit = 8,
): string[] {
  const words = [...new Set(
    (ideas.toLowerCase().match(/[a-z]{4,}/g) ?? [])
      .filter((word) => !IDEA_STOPWORDS.has(word))
      .map((word) => word.replace(/(es|s)$/, "")),
  )].filter((word) => word.length >= 3);
  if (words.length === 0) return [];
  return recipes
    .filter((recipe) => words.some((word) => recipe.name.toLowerCase().includes(word)))
    .slice(0, limit)
    .map((recipe) => recipe.id);
}
