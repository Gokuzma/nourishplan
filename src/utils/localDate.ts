/**
 * Today's date (YYYY-MM-DD) by the clock of the person using the app.
 * `new Date().toISOString()` gives UTC's date, which in the evening in Canada
 * is already tomorrow: the app then showed tomorrow's meals as today's.
 */
export function localToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
