/**
 * Every whole JSON object in a model's reply, in order: it may be wrapped in a
 * code fence, followed by an explanation, or given twice. One that cannot be
 * read is left out.
 */
export function jsonObjectsIn(text: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    // Quotes only matter inside an object: the words around it have their own
    if (c === '"' && depth > 0) inString = true;
    else if (c === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (c === "}" && depth > 0) {
      depth--;
      if (depth > 0) continue;
      try {
        found.push(JSON.parse(text.slice(start, i + 1)) as Record<string, unknown>);
      } catch {
        // Not JSON: a bracketed remark
      }
    }
  }
  return found;
}
