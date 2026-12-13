// Search boxes across the site use the same forgiving match as the planner:
// spacing, capitals, accents and one slipped letter in a word do not matter.
export { anyMatchesSearch, bestSearchRank, matchesSearch, searchRank } from '../../supabase/functions/_shared/fuzzy'
