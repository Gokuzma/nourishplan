// What the database or the network says when a save was only unlucky: it took
// too long (57014), waited on another save (55P03, 40P01), or never got there
const PASSING_CODES = new Set(['57014', '55P03', '40P01'])
const PASSING_MESSAGE = /timeout|timed out|failed to fetch|load failed|network/i

function isPassing(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: string; message?: string }
  return PASSING_CODES.has(code ?? '') || PASSING_MESSAGE.test(message ?? '')
}

/**
 * For a save that can safely be sent twice (it sets a meal's place to a fixed
 * value): tried again up to twice when the first try was only unlucky.
 */
export const RETRY_SAVE = {
  retry: (failures: number, error: unknown) => failures < 2 && isPassing(error),
  retryDelay: (failures: number) => 500 * (failures + 1),
}
