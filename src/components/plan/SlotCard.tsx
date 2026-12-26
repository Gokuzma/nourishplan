import { useState, useCallback } from 'react'
import type { MemberPortion } from '../../hooks/useNutritionGaps'
import { HouseFoodNutritionCard } from './HouseFoodNutrition'
import { SideName } from './SideAmount'
import { GuestTag } from './GuestTag'
import { familyServings } from '../../utils/portionShares'
import { slotFillLabels } from '../../utils/slotFill'
import { useDraggable } from '@dnd-kit/core'
import { calcIngredientNutrition, calcMealNutrition } from '../../utils/nutrition'
import { ProgressRing } from './ProgressRing'
import { EaterDots } from './EaterDots'
import { PortionSuggestionRow } from './PortionSuggestionRow'
import { DragHandle } from './DragHandle'
import { LockBadge } from './LockBadge'
import { AIRationaleTooltip } from './AIRationaleTooltip'
import { FreezerBadge } from './FreezerBadge'
import type { MealPlanSlot, Meal, MealItem, NutritionTarget } from '../../types/database'
import type { SlotSide } from '../../hooks/useSlotSides'
import type { PortionResult } from '../../utils/portionSuggestions'
import { isOpenSlot, leftoverLink, type SlotDisplay, type SlotTarget } from '../../utils/slotStates'

export type SlotWithMeal = MealPlanSlot & SlotDisplay & {
  meals: (Meal & { meal_items: MealItem[] }) | null
}

interface SlotCardProps {
  slotName: string
  /** The day of the plan week, for what is set on an empty meal (its guests). */
  dayIndex?: number
  /** Who is down to have the meal and how many servings each (a food from the house shows and changes them). */
  eaters?: MemberPortion[]
  slot: SlotWithMeal | null
  onAssign: () => void
  onClear: () => void
  onSwap: () => void
  onLog?: () => void
  onSuggestAlternative?: () => void
  /** Shown when the chosen person is not eating this meal, e.g. "You're away for this meal". */
  absentLabel?: string
  suggestions?: PortionResult | null
  currentUserId?: string
  memberTarget?: NutritionTarget | null
  isLocked?: boolean
  onToggleLock?: () => void
  violationCount?: number
  hasAllergyViolation?: boolean
  scheduleStatus?: 'prep' | 'batch' | 'consume' | 'quick' | 'packed' | 'away'
  scheduleTooltip?: string
  isFreezerFriendly?: boolean
  onCook?: () => void
  /** Opens the recipe this meal was planned from (its ingredients and steps). */
  onView?: () => void
  /** What was added to go with this meal (a side, a protein shake). */
  sides?: SlotSide[]
  /** Opens a course's recipe, for one made from a recipe. */
  onViewCourse?: (side: SlotSide) => void
  /** Starts moving this meal: the next meal or empty slot tapped is where it goes (phones cannot drag). */
  onMove?: () => void
}

function calcSlotNutrition(meal: (Meal & { meal_items: MealItem[] }) | null) {
  if (!meal || !meal.meal_items.length) return { calories: 0, protein: 0, fat: 0, carbs: 0 }
  const items = meal.meal_items.map(item => ({
    nutrition: calcIngredientNutrition(
      {
        calories: item.calories_per_100g,
        protein: item.protein_per_100g,
        fat: item.fat_per_100g,
        carbs: item.carbs_per_100g,
      },
      item.quantity_grams,
    ),
  }))
  return calcMealNutrition(items)
}

function OccupiedSlotCard({ slotName, slot, onAssign, onClear, onSwap, onLog, onSuggestAlternative, absentLabel, suggestions, currentUserId, memberTarget, isLocked, onToggleLock, violationCount, hasAllergyViolation, scheduleStatus, scheduleTooltip, isFreezerFriendly, onCook, onView, sides, onViewCourse, onMove, eaters }: SlotCardProps & { slot: SlotWithMeal }) {
  const [expanded, setExpanded] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [nutritionOpen, setNutritionOpen] = useState(false)
  const [tooltipOpen, setTooltipOpen] = useState(false)
  const tooltipId = `rationale-${slot.id}`
  const generation_rationale = slot.generation_rationale ?? null
  const handleCloseTooltip = useCallback(() => setTooltipOpen(false), [])
  const meal = slot.meals ?? null
  const houseFoodItem = meal?.meal_items.find(item => item.item_id?.startsWith('ready:'))
  const nutrition = calcSlotNutrition(meal)
  const calories = nutrition.calories

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `slot-${slot.id}`,
    data: { slot },
  })

  const isDeletedMeal = slot?.meal_id != null && !meal

  if (isDeletedMeal) {
    return (
      <div className="flex items-center justify-between py-2 px-3 rounded-lg border border-dashed border-secondary/50 bg-background/30">
        <div>
          <span className="text-sm text-text/40 font-sans italic">{slotName}</span>
          <span className="text-xs text-text/30 ml-2">(Deleted)</span>
        </div>
        <div className="flex gap-1">
          <button onClick={onAssign} className="w-7 h-7 rounded-full bg-primary/10 text-primary text-sm flex items-center justify-center hover:bg-primary/20 transition-colors" aria-label={`Replace deleted meal in ${slotName}`}>+</button>
          <button onClick={onClear} className="w-7 h-7 rounded-full bg-accent/10 text-text/40 text-sm flex items-center justify-center hover:bg-accent/20 transition-colors" aria-label={`Clear ${slotName}`}>×</button>
        </div>
      </div>
    )
  }

  const currentUserSuggestion = suggestions?.suggestions.find(s => s.memberId === currentUserId) ?? null
  const hasExpandableSuggestions = suggestions && suggestions.suggestions.length > 0
  // The chosen person's share of this meal, for the rings: their servings, or
  // none when they are not eating it; one serving while no portions are known.
  const portion = currentUserSuggestion ? currentUserSuggestion.servings : suggestions ? 0 : 1

  return (
    <div
      ref={setNodeRef}
      className={`relative rounded-lg border bg-surface shadow-sm ${isDragging ? 'opacity-50 border-dashed border-accent/30' : 'border-accent/30'} ${isLocked ? 'border-l-[3px] border-l-primary' : ''}`}
    >
      {/* Main row */}
      <div
        className="flex items-center justify-between py-2 px-3"
        onMouseEnter={generation_rationale ? () => setTooltipOpen(true) : undefined}
        onMouseLeave={generation_rationale ? () => setTooltipOpen(false) : undefined}
        onClick={generation_rationale ? () => setTooltipOpen(o => !o) : undefined}
        aria-describedby={generation_rationale ? tooltipId : undefined}
      >
        <DragHandle
          listeners={listeners as Record<string, (...args: never[]) => void>}
          attributes={attributes as unknown as Record<string, unknown>}
          ariaLabel={`Drag to reorder ${slotName}`}
        />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-text line-clamp-2 font-sans">
            {meal!.name}
            {scheduleStatus && scheduleStatus !== 'prep' && (
              <span
                className={`ml-1 inline-block w-3 h-3 rounded-full align-middle ${
                  scheduleStatus === 'batch' ? 'bg-violet-500' :
                  scheduleStatus === 'consume' ? 'bg-accent' :
                  scheduleStatus === 'quick' ? 'bg-amber-500' :
                  scheduleStatus === 'packed' ? 'bg-teal-500' :
                  'bg-red-500'
                }`}
                aria-label={`Schedule: ${scheduleStatus}`}
                title={scheduleTooltip ?? (
                  scheduleStatus === 'batch' ? 'Batch cooking — extra for later meals' :
                  scheduleStatus === 'consume' ? 'Eat — leftovers or already-made food, no cooking' :
                  scheduleStatus === 'quick' ? 'Quick meal only' :
                  scheduleStatus === 'packed' ? 'Packed — eating away, taking a meal from home' :
                  'Away — no food needed from home'
                )}
              />
            )}
            {violationCount && violationCount > 0 ? (
              <span className={`ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full text-white text-[9px] font-bold leading-none align-middle ${hasAllergyViolation ? 'bg-red-500' : 'bg-amber-500'}`}>
                {violationCount}
              </span>
            ) : null}
          </p>
          <GuestTag dayIndex={slot.day_index} slotName={slotName} className="block text-xs font-semibold text-text/70 font-sans" />
          {slotFillLabels(slot).length > 0 && (
            <p className="text-xs text-text/70 font-sans" data-testid="slot-fill-labels">
              {slotFillLabels(slot).map(l => (
                <span key={l.text} title={l.tooltip} className="mr-2">{l.text}</span>
              ))}
            </p>
          )}
          {/* What goes with the meal, and who has it */}
          {sides && sides.map(side => (
            <p key={side.id} className="text-xs text-text/70 font-sans flex items-center gap-1.5 flex-wrap" data-testid="slot-card-side">
              <span>+ {side.recipe_id && onViewCourse
                ? <button type="button" onClick={e => { e.stopPropagation(); onViewCourse(side) }} className="underline text-left" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer' }} aria-label={`View recipe for ${side.description}`}>{side.description}</button>
                : <SideName side={side} eaterIds={(suggestions?.suggestions ?? []).map(s => s.memberId)} />}</span>
              {suggestions && (
                <EaterDots eaters={suggestions.suggestions
                  .filter(s => !(side.not_for ?? []).includes(s.memberId))
                  .map(s => ({ id: s.memberId, name: s.fullName ?? s.memberName }))} />
              )}
            </p>
          ))}
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs text-text/50 font-sans">{Math.round(calories)} kcal a serving</p>
            {currentUserSuggestion && (
              <span className="text-xs text-primary/80 font-sans" data-testid="focus-portion">
                {currentUserSuggestion.memberName}: {currentUserSuggestion.percentage !== null
                  ? `${Math.round(currentUserSuggestion.percentage)}% (${familyServings(currentUserSuggestion.servings, currentUserSuggestion.familyServing)} serv)`
                  : `${familyServings(currentUserSuggestion.servings, currentUserSuggestion.familyServing)} serv = ${Math.round(calories * currentUserSuggestion.servings)} kcal`}
                {currentUserSuggestion.hasMacroWarning && (
                  <span className="ml-1 inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-amber-400 text-white text-[8px] font-bold leading-none align-middle">!</span>
                )}
              </span>
            )}
            {suggestions && (
              <EaterDots eaters={suggestions.suggestions.map(s => ({ id: s.memberId, name: s.fullName ?? s.memberName }))} />
            )}
            {!currentUserSuggestion && suggestions && absentLabel && (
              <span className="text-xs text-amber-700 dark:text-amber-400 font-sans" data-testid="focus-absent">{absentLabel}</span>
            )}
          </div>
          {memberTarget && (
            <div className="flex items-center gap-1.5 mt-1">
              <ProgressRing value={nutrition.calories * portion} target={memberTarget.calories ?? 0} size={20} strokeWidth={2} color="#A8C5A0" label="E" />
              <ProgressRing value={nutrition.protein * portion} target={memberTarget.protein_g ?? 0} size={20} strokeWidth={2} color="#93C5FD" label="P" />
              <ProgressRing value={nutrition.carbs * portion} target={memberTarget.carbs_g ?? 0} size={20} strokeWidth={2} color="#FCD34D" label="C" />
              <ProgressRing value={nutrition.fat * portion} target={memberTarget.fat_g ?? 0} size={20} strokeWidth={2} color="#F9A8D4" label="F" />
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 ml-2 shrink-0">
          {isFreezerFriendly && (
            <FreezerBadge variant="icon-only" className="mr-1" />
          )}
          {hasExpandableSuggestions && (
            <button
              onClick={e => { e.stopPropagation(); setExpanded(e2 => !e2) }}
              className="p-1 rounded text-text/40 hover:text-primary hover:bg-primary/10 transition-colors"
              aria-label={expanded ? 'Collapse suggestions' : 'Expand suggestions'}
              title="Portion suggestions"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className={`transition-transform ${expanded ? 'rotate-180' : ''}`}
              >
                <path d="M2 4l4 4 4-4" />
              </svg>
            </button>
          )}
          {onToggleLock && (
            <LockBadge isLocked={!!isLocked} onToggle={onToggleLock} />
          )}
          {onCook && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onCook() }}
              className="p-1 rounded text-text/40 hover:text-primary hover:bg-primary/10 transition-colors"
              aria-label="Cook this meal"
              title="Cook this meal"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z" />
                <line x1="6" y1="17" x2="18" y2="17" />
              </svg>
            </button>
          )}
          {/* Overflow — secondary actions live here so the title keeps its room */}
          <div className="relative">
            <button
              onClick={e => { e.stopPropagation(); setMenuOpen(o => !o) }}
              className="p-1 rounded text-text/40 hover:text-primary hover:bg-primary/10 transition-colors"
              aria-label={`More actions for ${slotName}`}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title="More actions"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                <circle cx="3" cy="8" r="1.3" />
                <circle cx="8" cy="8" r="1.3" />
                <circle cx="13" cy="8" r="1.3" />
              </svg>
            </button>
            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={e => { e.stopPropagation(); setMenuOpen(false) }}
                  aria-hidden="true"
                />
                <div className="menu-pop" role="menu">
                  {onView && (
                    <button role="menuitem" onClick={e => { e.stopPropagation(); setMenuOpen(false); onView() }}>
                      View recipe
                    </button>
                  )}
                  {!onView && houseFoodItem && (
                    <button role="menuitem" onClick={e => { e.stopPropagation(); setMenuOpen(false); setNutritionOpen(!nutritionOpen) }}>
                      {nutritionOpen ? 'Hide nutrition' : 'View nutrition'}
                    </button>
                  )}
                  {onLog && (
                    <button role="menuitem" onClick={e => { e.stopPropagation(); setMenuOpen(false); onLog() }}>
                      Log meal
                    </button>
                  )}
                  {onSuggestAlternative && (
                    <button role="menuitem" onClick={e => { e.stopPropagation(); setMenuOpen(false); onSuggestAlternative() }}>
                      Suggest alternative
                    </button>
                  )}
                  <button role="menuitem" onClick={e => { e.stopPropagation(); setMenuOpen(false); onSwap() }}>
                    Change meal
                  </button>
                  {onMove && (
                    <button role="menuitem" onClick={e => { e.stopPropagation(); setMenuOpen(false); onMove() }}>
                      Move or swap
                    </button>
                  )}
                  <button role="menuitem" className="danger" onClick={e => { e.stopPropagation(); setMenuOpen(false); onClear() }}>
                    Remove meal
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      {generation_rationale && (
        <AIRationaleTooltip
          id={tooltipId}
          text={generation_rationale}
          isOpen={tooltipOpen}
          onClose={handleCloseTooltip}
        />
      )}

      {/* Expandable suggestions section */}
      {nutritionOpen && houseFoodItem && meal && (
        <div className="px-3 pb-2"><HouseFoodNutritionCard item={houseFoodItem} name={meal.name} slot={slot} plannedServings={suggestions?.suggestions.length} eaters={eaters} /></div>
      )}
      {expanded && suggestions && (
        <div className="px-3 pb-2 pt-0 border-t border-accent/10">
          <div className="mt-1.5 flex flex-col gap-0.5">
            {suggestions.suggestions.map(s => (
              <PortionSuggestionRow
                key={s.memberId}
                suggestion={s}
                isCurrentUser={s.memberId === currentUserId}
              />
            ))}
            {suggestions.leftoverPercentage > 1 && (
              <div className="flex items-center justify-between text-xs pt-0.5 text-text/40">
                <span>Leftover</span>
                <span>{Math.round(suggestions.leftoverPercentage)}%</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function targetText(target: SlotTarget): string {
  const parts = [`${Math.round(target.calories ?? 0)} kcal`]
  if (target.protein !== null) parts.push(`${Math.round(target.protein)} g protein`)
  if (target.carbs !== null) parts.push(`${Math.round(target.carbs)} g carbs`)
  if (target.fat !== null) parts.push(`${Math.round(target.fat)} g fat`)
  return parts.join(' · ')
}

/**
 * A slot held by hand with no meal in it: left open to decide on the day, or
 * leftovers of a meal that is not planned yet. Generate Plan keeps it.
 */
function HeldSlotCard({ slotName, slot, onAssign, onClear, currentUserId }: Pick<SlotCardProps, 'slotName' | 'onAssign' | 'onClear' | 'currentUserId'> & { slot: SlotWithMeal }) {
  const [showEveryone, setShowEveryone] = useState(false)
  const open = isOpenSlot(slot)
  const targets = slot.open_targets ?? []
  const mine = targets.find(t => t.memberId === currentUserId) ?? null
  const others = targets.filter(t => t !== mine)
  const from = (slot.fill_note ?? '').replace(/^from\s+/i, '')

  return (
    <div
      className="py-2 px-3 rounded-lg border border-dashed border-primary/40 border-l-[3px] border-l-primary bg-background/50"
      data-testid={open ? 'open-slot' : 'leftover-slot'}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-text font-sans">
            <span className="text-text/50">{slotName} · </span>
            {open ? 'Decide on the day' : `Leftovers${from ? ` · ${from}` : ''}`}
          </p>
          <GuestTag dayIndex={slot.day_index} slotName={slotName} className="block text-xs font-semibold text-text/70 font-sans" />
          {open ? (
            <>
              <p className="text-xs text-text/60 font-sans">
                {mine
                  ? `Aim for about ${targetText(mine)} (you)`
                  : 'Nothing is planned or bought for this meal.'}
              </p>
              {showEveryone && others.map(target => (
                <p key={target.memberId} className="text-xs text-text/60 font-sans">
                  {target.memberName}: {targetText(target)}
                </p>
              ))}
              {others.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowEveryone(s => !s)}
                  className="text-xs text-primary underline font-sans"
                  aria-expanded={showEveryone}
                >
                  {showEveryone ? 'Hide the others' : mine ? 'Show everyone' : 'Show what it should provide'}
                </button>
              )}
            </>
          ) : (
            <p className="text-xs text-text/60 font-sans">
              Nothing is planned there yet. This meal will follow it.
            </p>
          )}
        </div>
        <div className="flex gap-1 shrink-0">
          <button
            onClick={onAssign}
            className="w-7 h-7 rounded-full bg-primary/10 text-primary text-lg font-semibold flex items-center justify-center hover:bg-primary/20 transition-colors"
            aria-label={`Choose a meal for ${slotName}`}
          >
            +
          </button>
          <button
            onClick={onClear}
            className="w-7 h-7 rounded-full bg-accent/10 text-text/50 text-sm flex items-center justify-center hover:bg-accent/20 transition-colors"
            aria-label={`Clear ${slotName}`}
          >
            ×
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Single meal slot card showing assigned meal name + calories, or an empty state.
 * When suggestions are provided, shows the current user's portion inline with an
 * expandable section to see all household members' suggestions.
 */
export function SlotCard(props: SlotCardProps) {
  const { slotName, slot, onAssign, scheduleStatus, scheduleTooltip, dayIndex } = props

  if (slot && !slot.meal_id && !slot.meals && (isOpenSlot(slot) || leftoverLink(slot))) {
    return <HeldSlotCard slotName={slotName} slot={slot} onAssign={onAssign} onClear={props.onClear} currentUserId={props.currentUserId} />
  }

  if (!slot?.meal_id && !slot?.meals) {
    return (
      <div className="flex items-center justify-between py-2 px-3 rounded-lg border border-dashed border-accent/30 bg-background/50">
        <span className="text-sm text-text/50 font-sans">
          {slotName}
          {scheduleStatus && scheduleStatus !== 'prep' && (
            <span
              className={`ml-1 inline-block w-2.5 h-2.5 rounded-full align-middle ${
                scheduleStatus === 'batch' ? 'bg-violet-500' :
                scheduleStatus === 'consume' ? 'bg-accent' :
                scheduleStatus === 'quick' ? 'bg-amber-500' :
                scheduleStatus === 'packed' ? 'bg-teal-500' :
                'bg-red-500'
              }`}
              aria-label={`Schedule: ${scheduleStatus}`}
              title={scheduleTooltip ?? (
                scheduleStatus === 'batch' ? 'Batch cooking — extra for later meals' :
                scheduleStatus === 'consume' ? 'Eat — leftovers or already-made food, no cooking' :
                scheduleStatus === 'quick' ? 'Quick meal only' :
                scheduleStatus === 'packed' ? 'Packed — eating away, taking a meal from home' :
                'Away — no food needed from home'
              )}
            />
          )}
          {dayIndex != null && <GuestTag dayIndex={dayIndex} slotName={slotName} className="ml-2 text-xs font-semibold text-text/70" />}
        </span>
        <button
          onClick={onAssign}
          className="w-7 h-7 rounded-full bg-primary/10 text-primary text-lg font-semibold flex items-center justify-center hover:bg-primary/20 transition-colors"
          aria-label={`Add meal to ${slotName}`}
        >
          +
        </button>
      </div>
    )
  }

  return <OccupiedSlotCard {...props} slot={slot} />
}
