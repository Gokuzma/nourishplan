// The recipe helper's stored conversation, turned into what is sent to the
// model with the next request.

import type { ProposedRecipe } from "./recipeProposals.ts";

export interface RecipeChatRow {
  role: string;
  content: string;
  recipes: ProposedRecipe[] | null;
}

export interface RecipeChatTurn {
  role: "user" | "assistant";
  content: string;
}

// A stored draft in the shape the model writes drafts in: "meal_types", not "slot"
function asModelDraft(draft: ProposedRecipe) {
  const { slot, ...rest } = draft;
  return { ...rest, meal_types: [slot] };
}

// A note an earlier version of this helper put after a reply's words; the model
// copied it back in place of writing drafts, so it is taken off stored replies.
const DRAFTS_NOTE = /\n*\(Drafts shown with this reply:[^)]*\)\s*$/;

// Alternating turns that start with the person, from rows given oldest first.
// A past assistant turn is shown in the JSON shape the model must answer in,
// with each draft it carried cut down to its name (marked omitted), so the
// model keeps answering in that shape. The most recent drafts are returned in
// full, so "change the second one" has something to work on.
export function recipeChatHistory(rows: RecipeChatRow[]): { turns: RecipeChatTurn[]; latestDrafts: unknown[] } {
  const turns: RecipeChatTurn[] = [];
  let latestDrafts: unknown[] = [];
  for (const row of rows) {
    const role = row.role === "assistant" ? "assistant" : "user";
    const drafts = role === "assistant" && Array.isArray(row.recipes) ? row.recipes : [];
    if (drafts.length > 0) latestDrafts = drafts.map(asModelDraft);
    if (turns.length === 0 && role === "assistant") continue;
    const words = row.content.replace(DRAFTS_NOTE, "");
    const content = role === "assistant"
      ? JSON.stringify({ reply: words, recipes: drafts.map((draft) => ({ name: draft.name, omitted: true })) })
      : words;
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += `\n${content}`;
    else turns.push({ role, content });
  }
  return { turns, latestDrafts };
}

const NAME_STOPWORDS = new Set([
  "the", "and", "for", "with", "but", "that", "this", "have", "has", "had", "you", "your", "our", "see", "does", "can",
  "could", "would", "please", "from", "into", "some", "more", "less", "too", "also", "like", "want", "need", "give",
  "make", "made", "show", "find", "get", "use", "using", "instead", "without", "version", "recipe", "recipes", "saved",
  "one", "new", "what", "which", "how", "not", "side", "add", "change", "swap",
]);

function nameWords(text: string): string[] {
  return (text.toLowerCase().normalize("NFKD").match(/[a-z]{3,}/g) ?? [])
    .filter((word) => !NAME_STOPWORDS.has(word))
    .map((word) => (word.length > 4 ? word.replace(/(es|s)$/, "") : word));
}

/**
 * The saved recipes a message seems to be about, best match first: "the
 * chicken shawarma but with breast" finds "Chicken Thigh Shawarma Rice Bowls".
 * A recipe matches on two words of its name, on its whole name when that is
 * one word, or on one word that only a few recipes have ("shawarma").
 */
export function savedRecipesNamedIn<T extends { name: string }>(message: string, recipes: T[], limit = 3): T[] {
  const asked = new Set(nameWords(message));
  if (asked.size === 0) return [];
  const scored = recipes.map((recipe) => {
    const words = [...new Set(nameWords(recipe.name))];
    const hits = words.filter((word) => asked.has(word));
    return { recipe, words, hits };
  });
  const recipesWithWord = new Map<string, number>();
  for (const { hits } of scored) for (const word of hits) recipesWithWord.set(word, (recipesWithWord.get(word) ?? 0) + 1);
  return scored
    .filter(({ words, hits }) =>
      hits.length >= 2 ||
      (hits.length === 1 && (words.length === 1 || (recipesWithWord.get(hits[0]) ?? 0) <= limit)))
    .sort((a, b) => b.hits.length - a.hits.length || b.hits.length / b.words.length - a.hits.length / a.words.length)
    .slice(0, limit)
    .map(({ recipe }) => recipe);
}
