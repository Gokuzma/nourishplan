export const queryKeys = {
  profile: {
    root: (userId: string | undefined) => ['profile', userId] as const,
  },
  household: {
    root: (userId: string | undefined) => ['household', userId] as const,
    members: (userId: string | undefined, householdId: string | undefined) =>
      ['household', userId, 'members', householdId] as const,
    memberProfiles: (userId: string | undefined, householdId: string | undefined) =>
      ['household', userId, 'member_profiles', householdId] as const,
  },
  recipes: {
    list: (householdId: string | undefined) => ['recipes', householdId] as const,
    detail: (id: string) => ['recipe', id] as const,
    ingredients: (recipeId: string) => ['recipe-ingredients', recipeId] as const,
    macros: (householdId: string | undefined) => ['recipes', householdId, 'macros'] as const,
    /** Each recipe's ingredient names and weights, for suggesting which meals need a side */
    ingredientLists: (householdId: string | undefined) => ['recipes', householdId, 'ingredient-lists'] as const,
    /** Meal ideas from plan runs not yet added or dismissed */
    ideas: (householdId: string | undefined) => ['recipes', householdId, 'ideas'] as const,
    /** The steps of a few recipes (the cookbook list leaves steps out) */
    instructions: (householdId: string | undefined, recipeIds: string[]) =>
      ['recipes', householdId, 'instructions', recipeIds.join(',')] as const,
  },
  meals: {
    list: (householdId: string | undefined) => ['meals', householdId] as const,
    detail: (id: string) => ['meal', id] as const,
  },
  mealPlan: {
    root: (householdId: string | undefined, weekStart: string) =>
      ['meal-plan', householdId, weekStart] as const,
    slots: (planId: string | undefined) => ['meal-plan-slots', planId] as const,
    templates: (householdId: string | undefined) =>
      ['meal-plan-templates', householdId] as const,
  },
  customFoods: {
    list: (householdId: string | undefined) => ['custom-foods', householdId] as const,
  },
  foodSearch: {
    usda: (query: string) => ['food-search', 'usda', query] as const,
    cnf: (query: string) => ['food-search', 'cnf', query] as const,
  },
  nutritionTargets: {
    list: (householdId: string | undefined) => ['nutrition-targets', householdId] as const,
    detail: (householdId: string | undefined, memberId: string | undefined) =>
      ['nutrition-target', householdId, memberId] as const,
  },
  foodLogs: {
    byDate: (householdId: string | undefined, date: string | undefined, memberId?: string | undefined) =>
      ['food-logs', householdId, date, memberId] as const,
    byHouseholdDate: (householdId: string | undefined, date: string | undefined) =>
      ['food-logs', householdId, date] as const,
  },
  foodPrices: {
    list: (householdId: string | undefined) => ['food-prices', householdId] as const,
  },
  referencePrices: {
    list: (region: string) => ['reference-prices', region] as const,
  },
  weeklySpend: {
    root: (householdId: string | undefined, weekStart: string) =>
      ['weekly-spend', householdId, weekStart] as const,
  },
  spendLogs: {
    byWeek: (householdId: string | undefined, weekStart: string) =>
      ['spend-logs', householdId, weekStart] as const,
  },
  inventory: {
    list: (householdId: string | undefined) =>
      ['inventory', householdId] as const,
    byLocation: (householdId: string | undefined, location: string) =>
      ['inventory', householdId, location] as const,
    expiringSoon: (householdId: string | undefined) =>
      ['inventory', householdId, 'expiring-soon'] as const,
    /** The labels stock items have carried, used up or not, newest first, by name */
    pastLabels: (householdId: string | undefined) =>
      ['inventory', householdId, 'past-labels'] as const,
    /** The basics always in the house (salt, the spice jars), with whether each is assumed */
    alwaysOnHand: (householdId: string | undefined) =>
      ['inventory', householdId, 'always-on-hand'] as const,
    /** What was said to be gone during the stock check */
    goneInCheck: (householdId: string | undefined) =>
      ['inventory', householdId, 'gone-in-check'] as const,
    /** Swaps the household always makes (Greek yogurt for sour cream) */
    swapRules: (householdId: string | undefined) =>
      ['inventory', householdId, 'swap-rules'] as const,
    /** A week's recipes made as written despite an always-swap */
    swapRuleSkips: (householdId: string | undefined, planId: string | undefined) =>
      ['inventory', householdId, 'swap-rule-skips', planId] as const,
  },
  grocery: {
    list: (householdId: string | undefined, weekStart: string) =>
      ['grocery', householdId, weekStart] as const,
    items: (listId: string | undefined) =>
      ['grocery-items', listId] as const,
  },
  ratings: {
    list: (householdId: string | undefined) => ['ratings', householdId] as const,
    forMember: (householdId: string | undefined, memberId: string | undefined) =>
      ['ratings', householdId, memberId] as const,
  },
  childReactions: {
    /** Prefix of every key below, for invalidating them together. */
    all: (householdId: string | undefined) => ['child-reactions', householdId] as const,
    due: (householdId: string | undefined, today: string | undefined) =>
      ['child-reactions', householdId, 'due', today] as const,
    list: (householdId: string | undefined, recipeId?: string) =>
      ['child-reactions', householdId, 'list', recipeId ?? 'all'] as const,
  },
  restrictions: {
    forMember: (householdId: string | undefined, memberId: string | undefined) =>
      ['restrictions', householdId, memberId] as const,
  },
  wontEat: {
    forMember: (householdId: string | undefined, memberId: string | undefined) =>
      ['wont-eat', householdId, memberId] as const,
  },
  schedule: {
    forMember: (householdId: string | undefined, memberId: string | undefined) =>
      ['schedule', householdId, memberId] as const,
    forHousehold: (householdId: string | undefined) =>
      ['schedule', householdId] as const,
    exceptionsForMember: (householdId: string | undefined, memberId: string | undefined) =>
      ['schedule-exceptions', householdId, memberId] as const,
    exceptionsForWeek: (householdId: string | undefined, weekStart: string) =>
      ['schedule-exceptions', householdId, 'week', weekStart] as const,
  },
  mealGuests: {
    all: (householdId: string | undefined) => ['meal-guests', householdId] as const,
    forWeek: (householdId: string | undefined, weekStart: string) =>
      ['meal-guests', householdId, weekStart] as const,
  },
  aiTags: {
    forRecipe: (recipeId: string | undefined) => ['ai-tags', recipeId] as const,
  },
  insights: {
    household: (householdId: string | undefined) => ['insights', householdId] as const,
    trends: (householdId: string | undefined, weekStart: string) =>
      ['insights', householdId, 'trends', weekStart] as const,
  },
  planGeneration: {
    job: (jobId: string | null, householdId: string | undefined) =>
      ['plan-generation', householdId, jobId] as const,
    latest: (householdId: string | undefined, weekStart: string) =>
      ['plan-generation', householdId, weekStart, 'latest'] as const,
    typical: (householdId: string | undefined) =>
      ['plan-generation', householdId, 'typical'] as const,
  },
  cookSession: {
    detail: (sessionId: string | undefined) =>
      ['cook-session', sessionId] as const,
    list: (householdId: string | undefined) =>
      ['cook-session', householdId, 'list'] as const,
    active: (householdId: string | undefined) =>
      ['cook-session', householdId, 'active'] as const,
    latestForMeal: (householdId: string | undefined, mealId: string | undefined) =>
      ['cook-session', householdId, 'meal', mealId, 'latest'] as const,
  },
  recipeSides: {
    list: (householdId: string | undefined, recipeId: string | undefined) => ['recipe-sides', householdId, recipeId] as const,
  },
  slotSides: {
    list: (householdId: string | undefined, planId: string | undefined) =>
      ['slot-sides', householdId, planId] as const,
  },
  planExtras: {
    list: (householdId: string | undefined, planId: string | undefined) =>
      ['plan-extras', householdId, planId] as const,
  },
  awayMeals: {
    list: (householdId: string | undefined, planId: string | undefined) =>
      ['away-meals', householdId, planId] as const,
  },
  planChat: {
    list: (householdId: string | undefined, planId: string | undefined) =>
      ['plan-chat', householdId, planId] as const,
  },
  recipeChat: {
    list: (householdId: string | undefined, userId: string | undefined) =>
      ['recipe-chat', householdId, userId] as const,
  },
  memberNotices: {
    unread: (userId: string | undefined) =>
      ['member-notices', userId, 'unread'] as const,
  },
  batchPrep: {
    summary: (householdId: string | undefined, planId: string | undefined) =>
      ['batch-prep', householdId, planId] as const,
  },
  recipeSteps: {
    detail: (recipeId: string | undefined) =>
      ['recipe-steps', recipeId] as const,
  },
} as const
