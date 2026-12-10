// How full the plan progress bar is: at least where the planner's checks have
// got to, and otherwise the share of the usual time gone by (never past 95%).
const PASS_FILL: Record<number, number> = { 0: 8, 1: 25, 2: 50, 3: 70, 4: 80, 5: 90 }

export function estimateFill(passCount: number, elapsedS: number, typicalS: number): number {
  return Math.max(PASS_FILL[passCount] ?? 90, Math.min(95, Math.round((elapsedS / typicalS) * 95)))
}
