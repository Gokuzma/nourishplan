/** A member the planned week leaves short of calories or protein (see useNutritionGaps). */
export interface WeeklyGap {
  memberId: string
  memberName: string
  nutrient: string
  weeklyTarget: number
  weeklyActual: number
  percentOfTarget: number
}
