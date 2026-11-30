// The Claude models the functions call, in one place, so a retired model is
// replaced once. claude-sonnet-4-5 was retired on 2026-11-30 and every call to
// it began failing with a 404 (lesson L-079).

export const SMALL_MODEL = "claude-haiku-4-5";
export const LARGE_MODEL = "claude-sonnet-5-5";

// Extra request fields a model needs. The large model thinks before it answers
// unless told otherwise, and that thinking counts towards max_tokens and the
// functions' time limits, which were sized for answers alone. "between_tools"
// is its setting for no extended thinking; only that model accepts the field.
export function modelParams(model: string): Record<string, unknown> {
  return model === LARGE_MODEL ? { thinking: { type: "between_tools" } } : {};
}

// The text of a reply. A reply can begin with a thinking block, so the text is
// found by block type, never by position.
export function replyText(data: { content?: { type?: string; text?: string }[] } | null | undefined): string {
  return (data?.content ?? []).find((block) => block.type === "text")?.text ?? "";
}
