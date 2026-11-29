// Reads a JSON array of objects out of a model reply. A reply that hit the
// output limit stops part-way through the array; in that case the objects that
// were completed before the cut are returned instead of failing the whole reply.
// Returns null when the reply contains no array at all.
export function parseJsonObjects(text: string): unknown[] | null {
  const start = text.indexOf("[");
  if (start === -1) return null;

  const end = text.lastIndexOf("]");
  if (end > start) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1));
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // Cut off or malformed: recover the complete objects below.
    }
  }

  const items: unknown[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let itemStart = -1;
  for (let i = start + 1; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{" || ch === "[") {
      if (depth === 0 && ch === "{") itemStart = i;
      depth++;
    } else if (ch === "}" || ch === "]") {
      if (depth === 0) break;
      depth--;
      if (depth === 0 && itemStart !== -1) {
        try {
          items.push(JSON.parse(text.slice(itemStart, i + 1)));
        } catch {
          // Skip an object that is not valid JSON on its own.
        }
        itemStart = -1;
      }
    }
  }
  return items;
}
