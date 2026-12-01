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

// Alternating turns that start with the person, from rows given oldest first.
// A past assistant turn is its words plus only the names of the drafts it
// carried. The most recent drafts are returned in full, so "change the second
// one" has something to work on.
export function recipeChatHistory(rows: RecipeChatRow[]): { turns: RecipeChatTurn[]; latestDrafts: unknown[] } {
  const turns: RecipeChatTurn[] = [];
  let latestDrafts: unknown[] = [];
  for (const row of rows) {
    const role = row.role === "assistant" ? "assistant" : "user";
    const drafts = role === "assistant" && Array.isArray(row.recipes) ? row.recipes : [];
    if (drafts.length > 0) latestDrafts = drafts.map(asModelDraft);
    if (turns.length === 0 && role === "assistant") continue;
    const content = drafts.length > 0
      ? `${row.content}\n(Drafts shown with this reply: ${drafts.map((draft) => draft.name).join("; ")})`
      : row.content;
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += `\n${content}`;
    else turns.push({ role, content });
  }
  return { turns, latestDrafts };
}
