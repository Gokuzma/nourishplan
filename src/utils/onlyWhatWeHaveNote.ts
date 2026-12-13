// The note under a plan made with "Only what we have": how much of the
// cookbook the house covers, the meals swapped so the week fits, and the meals
// left empty with what each was short of.

interface Emptied {
  day_index: number
  slot_name: string
  recipe: string
  short: string[]
}

function dayName(weekStart: string, dayIndex: number): string {
  const date = new Date(weekStart + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + dayIndex)
  return date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
}

// A meal emptied for the stock may since hold something else (a ready meal from
// the freezer, or one placed by hand): only meals still empty are listed.
export function onlyWhatWeHaveNote(
  report: unknown,
  weekStart: string,
  isFilled: (dayIndex: number, slotName: string) => boolean = () => false,
): { text: string; emptied: string[] } | null {
  if (!report || typeof report !== 'object') return null
  const { covered, of, swaps, emptied } = report as { covered?: number; of?: number; swaps?: number; emptied?: Emptied[] }
  if (typeof covered !== 'number') return null
  const parts = [`Only what we have: the house covers ${covered} of your ${of ?? covered} recipes.`]
  if (swaps) parts.push(`${swaps} meal${swaps === 1 ? ' was' : 's were'} swapped so the week fits what you have.`)
  const lines = (emptied ?? []).filter(e => !isFilled(e.day_index, e.slot_name)).map(e =>
    `${dayName(weekStart, e.day_index)} ${e.slot_name.toLowerCase()}${e.recipe ? ` (${e.recipe}` : ''}${e.short.length ? `${e.recipe ? ': ' : ' ('}short of ${e.short.join(', ')})` : e.recipe ? ')' : ''}`)
  if (lines.length > 0) parts.push(`Left empty, nothing else fit: ${lines.length}.`)
  return { text: parts.join(' '), emptied: lines }
}
