export interface Profile {
  id: string
  display_name: string | null
  avatar_url: string | null
  created_at: string
}

export interface Household {
  id: string
  name: string
  week_start_day: number
  weekly_budget: number | null
  /** Extra servings cooked for the freezer on every Batch meal; null is one for each person, 0 is off. */
  batch_freezer_portions: number | null
  /** The hour (0-23) after which Generate leaves each of today's meals alone; null for the defaults. */
  meal_cutoff_hours?: Record<string, number> | null
  auto_draft_enabled: boolean
  /** Snacks on the meal plan (migration 161); off hides the Snacks row and Generate leaves it empty. */
  plan_snacks?: boolean
  created_at: string
}

export interface HouseholdMember {
  id: string
  household_id: string
  user_id: string
  role: 'admin' | 'member'
  joined_at: string
}

export interface HouseholdInvite {
  id: string
  household_id: string
  token: string
  created_by: string
  expires_at: string
  used_at: string | null
  role: 'admin' | 'member'
  created_at: string
}

export interface MemberProfile {
  id: string
  household_id: string
  managed_by: string
  name: string
  is_child: boolean
  birth_year: number | null
  created_at: string
}

export interface CustomFood {
  id: string
  household_id: string
  created_by: string
  name: string
  /** Who makes it, when it is a bought thing ("Starbucks"). */
  brand?: string | null
  /** A liquid: its serving and its "per 100" figures are in millilitres. */
  is_liquid?: boolean
  serving_description: string | null
  serving_grams: number
  calories_per_100g: number
  protein_per_100g: number
  fat_per_100g: number
  carbs_per_100g: number
  fiber_per_100g: number | null
  sugar_per_100g: number | null
  sodium_per_100g: number | null
  micronutrients: Record<string, number>
  portions: { description: string; grams: number }[]
  /** The household's own, saved by the app with a recipe, or on a chain's menu. */
  kind?: 'own' | 'ingredient' | 'menu'
  /** No weight or volume given: serving_grams is a stand-in of 100, never shown, and it is logged by the serving or the size. */
  by_serving?: boolean
  /** serving_grams and the sizes' grams are estimates; the nutrition of one is not. */
  weight_estimated?: boolean
  /** Its other sizes, beside the usual serving above. */
  sizes?: FoodSize[]
  /** A chain's drink: the milk its standard recipe uses, and about how much. */
  milk?: DrinkMilk | null
  deleted_at: string | null
  created_at: string
  updated_at: string
}

export type MilkName = '2%' | 'skim' | 'whole' | 'lactose-free' | 'oat' | 'almond' | 'soy' | 'coconut'

export interface DrinkMilk {
  base: MilkName
  /** Estimated millilitres by the name of the size; under '' for a drink in one size. */
  ml: Record<string, number>
}

/** One size of a food (Tall, Large), with the nutrition of one of it. */
export interface FoodSize {
  description: string
  /** Grams in it; millilitres for a liquid. */
  grams: number
  calories: number
  protein: number
  fat: number
  carbs: number
  fiber?: number | null
  sugar?: number | null
  sodium?: number | null
}

export interface RecipeStep {
  id: string                                     // stable UUID — survives recipe edits (R-02)
  text: string                                   // instruction text
  duration_minutes: number                       // whole minutes, 0 for instantaneous
  is_active: boolean                             // hands-on vs passive waiting (D-06)
  ingredients_used: string[]                     // free-text ingredient names from recipe_ingredients.ingredient_name
  equipment: string[]                            // AI-detected equipment names
}

export type SideNeed = 'none' | 'carb' | 'veggie' | 'both'
export type SideKind = 'carb' | 'veggie'
export type Diet = 'vegan' | 'vegetarian' | 'neither'

export interface Recipe {
  id: string
  household_id: string
  created_by: string
  name: string
  servings: number
  notes: string | null
  /** One line on what the recipe is; set when it was saved from a draft. */
  description?: string | null
  source_url: string | null
  meal_types: string[]                            // Phase 32 — slots this recipe fits; [] = unrestricted
  instructions: RecipeStep[] | null              // Phase 23 D-01 — null until AI generates
  freezer_friendly: boolean | null               // Phase 23 D-02, D-09 — null until classified
  freezer_shelf_life_weeks: number | null        // Phase 23 D-02
  /** Has to be prepped the night before it is eaten (overnight oats). */
  prep_ahead?: boolean
  /** 'make': made the evening before; 'start': something started the evening before. */
  prep_ahead_kind?: 'make' | 'start' | null
  /** Grams in one serving once cooked, when a batch has been weighed. */
  cooked_grams_per_serving?: number | null
  /** The yield the recipe was written with, once its servings are sized by the meal; for a recipe made as pieces, how many pieces. */
  written_servings?: number | null
  /** What a main needs alongside it; null = not decided yet (migration 135). */
  needs_side?: SideNeed | null
  /** What a side recipe is, for the planner to pick one; null = not picked automatically. */
  side_kind?: SideKind | null
  /** The household's own tags, for finding recipes (migration 136). */
  tags?: string[]
  /** A correction to the vegetarian/vegan worked out from the ingredients; null = as worked out. */
  diet_override?: Diet | null
  deleted_at: string | null
  created_at: string
  updated_at: string
}

/**
 * A recipe as the cookbook list carries it: everything but its steps, which are
 * most of a recipe's size and are read one recipe at a time (useRecipe,
 * useRecipeSteps) or for a few recipes (useRecipeInstructions).
 */
export type RecipeSummary = Omit<Recipe, 'instructions'>

export interface CookSessionStepState {
  completed_at: string | null
  completed_by: string | null                    // auth.users.id
  timer_started_at: string | null
  owner_member_id: string | null                 // household_members.user_id or member_profiles.id
  recipe_id: string                              // which recipe the step belongs to (multi-meal support)
}

export interface CookSession {
  id: string
  household_id: string
  started_by: string                             // auth.users.id
  meal_id: string | null
  recipe_id: string | null
  batch_prep_session_key: string | null
  recipe_ids: string[]
  step_state: {
    steps: Record<string, CookSessionStepState>  // keyed by stable step id (R-02)
    order: string[]                              // stable step ids in sequence order
  }
  status: 'in_progress' | 'completed' | 'abandoned'
  mode: 'combined' | 'per-recipe' | null
  started_at: string
  updated_at: string
  completed_at: string | null
}

export interface RecipeIngredient {
  id: string
  recipe_id: string
  ingredient_type: 'food' | 'recipe'
  ingredient_id: string
  quantity_grams: number
  weight_state: 'raw' | 'cooked'
  sort_order: number
  ingredient_name?: string | null
  calories_per_100g?: number | null
  protein_per_100g?: number | null
  fat_per_100g?: number | null
  carbs_per_100g?: number | null
  micronutrients?: Record<string, number> | null
  display_amount?: number | null
  display_unit?: string | null
  created_at: string
}

export interface Meal {
  id: string
  household_id: string
  created_by: string
  name: string
  deleted_at: string | null
  created_at: string
  updated_at: string
}

export interface MealItem {
  id: string
  meal_id: string
  item_type: 'food' | 'recipe'
  item_id: string
  item_name: string
  quantity_grams: number
  calories_per_100g: number
  protein_per_100g: number
  fat_per_100g: number
  carbs_per_100g: number
  sort_order: number
  created_at: string
}

export interface MealPlan {
  id: string
  household_id: string
  week_start: string
  created_by: string
  created_at: string
  /** Day of the week (0 = first) from which Today reminds to make next week's plan; absent before migration 118. */
  reminder_day?: number | null
}

export interface MealPlanSlot {
  id: string
  plan_id: string
  day_index: number
  slot_name: string
  slot_order: number
  meal_id: string | null
  is_override: boolean
  is_locked: boolean
  generation_rationale: string | null
  fill_source: string | null
  fill_note: string | null
  extra_portions: number
  /** Extra servings this meal makes for the freezer, on top of extra_portions. */
  freezer_portions: number
  packed_source: string | null
  packed_for: string | null
  packed_note: string | null
  /** "Decide on the day": holds the meal's place with no recipe; also locked. */
  is_placeholder: boolean
  /** Made the day before it is eaten: the evening before offers to make it, and that is its cook. */
  make_day_before?: boolean
  /** The plan's day it is made on, chosen earlier in the week (Monday for Wednesday's); null: make_day_before says. */
  make_on_day?: number | null
  /** Set when this slot eats the leftovers of another slot of the same plan. */
  leftover_of_day: number | null
  leftover_of_slot: string | null
  /** Leftovers of a meal cooked before this plan's week: the date it was cooked. Nothing is cooked or bought for it here. */
  cooked_on?: string | null
  created_at: string
}

/** "Also making": a recipe cooked on a day of the plan that is not a meal. */
export interface PlanExtra {
  id: string
  plan_id: string
  household_id: string
  day_index: number
  /** Null for a plain thing to make, which has a title in its place. */
  recipe_id: string | null
  title?: string | null
  /** Times the recipe is made; 1 is the recipe as written. */
  batches: number
  note: string | null
  made_at: string | null
  created_by: string | null
  created_at: string
}

export interface PlanGeneration {
  id: string
  household_id: string
  plan_id: string
  triggered_by: string
  status: 'running' | 'done' | 'timeout' | 'partial' | 'error'
  constraint_snapshot: Record<string, unknown>
  priority_order: string[]
  pass_count: number
  error_message: string | null
  created_at: string
  completed_at: string | null
}

export interface MealPlanTemplate {
  id: string
  household_id: string
  name: string
  created_by: string
  created_at: string
}

export interface MealPlanTemplateSlot {
  id: string
  template_id: string
  day_index: number
  slot_name: string
  slot_order: number
  meal_id: string | null
}

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active'

export interface NutritionTarget {
  id: string
  /** Served the same portions as this other member (a user id or a profile id), when set. */
  portion_same_as?: string | null
  /** A fixed fraction of the household's full portion (Alex: ⅔). */
  portion_fraction?: number | null
  household_id: string
  user_id: string | null
  member_profile_id: string | null
  calories: number | null
  protein_g: number | null
  carbs_g: number | null
  fat_g: number | null
  micronutrients: Record<string, number>
  custom_goals: Record<string, number>
  macro_mode: 'grams' | 'percent'
  birth_date: string | null
  sex: 'female' | 'male' | null
  height_cm: number | null
  weight_kg: number | null
  target_weight_kg: number | null
  pre_pregnancy_weight_kg: number | null
  activity_level: ActivityLevel | null
  is_pregnant: boolean
  /** Keys of the pregnancy food rules this person has switched off for themselves. */
  pregnancy_allowed?: string[]
  due_date: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface FoodLog {
  id: string
  household_id: string
  logged_by: string
  member_user_id: string | null
  member_profile_id: string | null
  log_date: string
  slot_name: string | null
  meal_id: string | null
  item_type: string | null
  item_id: string | null
  item_name: string
  servings_logged: number
  calories_per_serving: number
  protein_per_serving: number
  fat_per_serving: number
  carbs_per_serving: number
  micronutrients: Record<string, number>
  serving_unit: string | null
  /** Grams in one logged serving (millilitres for a liquid); null on older entries and planned meals. */
  serving_grams?: number | null
  serving_is_liquid?: boolean | null
  item_brand?: string | null
  /** Grams eaten of the recipe ingredients changed by hand, by ingredient name. */
  ingredient_grams?: Record<string, number> | null
  is_private: boolean
  /** Eaten away from the house: Close the day takes nothing out of the inventory for it. */
  ate_out?: boolean
  cost: number | null
  created_at: string
  updated_at: string
}

export interface FoodPrice {
  id: string
  household_id: string
  food_id: string
  food_name: string
  store: string
  cost_per_100g: number
  cost_per_unit: number | null
  grams_per_unit: number | null
  /** The product's brand, when known. */
  brand?: string | null
  /** Whether grams_per_unit is a weight ('g', the default) or a volume ('ml'). */
  unit_size_unit?: string | null
  /** The pack the price came from: "30 ct", "454 g", "per kg". */
  pack_size?: string | null
  pack_price?: number | null
  pack_count?: number | null
  /** The product and pack the price was read from; null when entered by hand. */
  source_note?: string | null
  source_date?: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface ReferenceFoodPrice {
  id: string
  region: string
  ingredient_name: string
  cost_per_100g: number
  quantity_label: string | null
  statcan_product_id: number | null
  source: string
  ref_period: string | null
  updated_at: string
}

export interface SpendLog {
  id: string
  household_id: string
  logged_by: string
  log_date: string
  week_start: string
  source: 'cook' | 'food_log' | 'grocery'
  recipe_id: string | null
  amount: number
  is_partial: boolean
  created_at: string
}

export interface RecipeRating {
  id: string
  household_id: string
  recipe_id: string
  recipe_name: string
  rated_by_user_id: string | null
  rated_by_member_profile_id: string | null
  rating: number
  rated_at: string
  created_at: string
}

/** How a child took to a meal (migration 153); 'skipped' = didn't have it that day. */
export type ChildReaction = 'loved' | 'some' | 'refused' | 'skipped'

/** One child's reaction to one recipe on one day. Kept apart from the star ratings: the planner never reads it. */
export interface ChildMealReaction {
  id: string
  household_id: string
  member_profile_id: string
  recipe_id: string | null
  recipe_name: string
  eaten_on: string
  reaction: ChildReaction
  note: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface DietaryRestriction {
  id: string
  household_id: string
  member_user_id: string | null
  member_profile_id: string | null
  predefined: string[]
  custom_entries: string[]
  updated_at: string
}

export interface WontEatEntry {
  id: string
  household_id: string
  member_user_id: string | null
  member_profile_id: string | null
  food_name: string
  strength: 'dislikes' | 'refuses' | 'allergy'
  source: 'manual' | 'ai_restriction' | 'ai_suggestion'
  created_at: string
}

export interface AIRecipeTag {
  id: string
  household_id: string
  recipe_id: string
  tag: string
  confidence: number | null
  generated_at: string
}

export interface MacroSummary {
  calories: number
  protein: number
  fat: number
  carbs: number
}

export type ScheduleStatus = 'prep' | 'batch' | 'consume' | 'quick' | 'packed' | 'away'

export interface MemberScheduleSlot {
  id: string
  household_id: string
  member_user_id: string | null
  member_profile_id: string | null
  day_of_week: number
  slot_name: string
  status: ScheduleStatus
  updated_at: string
}

export interface MemberScheduleException {
  id: string
  household_id: string
  member_user_id: string | null
  member_profile_id: string | null
  week_start: string
  day_of_week: number
  slot_name: string
  status: ScheduleStatus
  created_at: string
}

export interface NormalizedFoodResult {
  id: string
  name: string
  source: 'usda' | 'cnf' | 'custom'
  calories: number
  protein: number
  fat: number
  carbs: number
  fiber?: number
  sugar?: number
  sodium?: number
  micronutrients?: Record<string, number>
  portions?: { description: string; grams: number; size?: FoodSize | true }[]
  /** Measured by volume (milk, juice): its amounts read in ml, not g. */
  liquid?: boolean
  /** Known only by the serving (a ready meal kept by count, a chain's Medium): logged in servings or sizes, never by weight. */
  servingOnly?: boolean
  /** A chain's drink that can be logged with another milk. */
  milk?: DrinkMilk
  brand?: string | null
  /** What the house knows of it, a line each: how much is left and where, what a serving and a piece weigh, where the nutrition came from. */
  about?: string[]
  dataType?: string
}

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile
        Insert: Omit<Profile, 'created_at'> & { created_at?: string }
        Update: Partial<Omit<Profile, 'id'>>
      }
      households: {
        Row: Household
        Insert: Omit<Household, 'id' | 'created_at' | 'week_start_day' | 'weekly_budget' | 'batch_freezer_portions' | 'auto_draft_enabled'> & { id?: string; created_at?: string; week_start_day?: number; weekly_budget?: number | null; batch_freezer_portions?: number | null; auto_draft_enabled?: boolean }
        Update: Partial<Omit<Household, 'id'>>
      }
      household_members: {
        Row: HouseholdMember
        Insert: Omit<HouseholdMember, 'id' | 'joined_at'> & { id?: string; joined_at?: string }
        Update: Partial<Omit<HouseholdMember, 'id'>>
      }
      household_invites: {
        Row: HouseholdInvite
        Insert: Omit<HouseholdInvite, 'id' | 'token' | 'created_at' | 'used_at' | 'role'> & {
          id?: string
          token?: string
          created_at?: string
          used_at?: string | null
          role?: 'admin' | 'member'
        }
        Update: Partial<Omit<HouseholdInvite, 'id'>>
      }
      member_profiles: {
        Row: MemberProfile
        Insert: Omit<MemberProfile, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: Partial<Omit<MemberProfile, 'id'>>
      }
      custom_foods: {
        Row: CustomFood
        Insert: Omit<CustomFood, 'id' | 'created_at' | 'updated_at'> & {
          id?: string
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<CustomFood, 'id' | 'created_at'>>
      }
      recipes: {
        Row: Recipe
        Insert: Omit<Recipe, 'id' | 'created_at' | 'updated_at'> & {
          id?: string
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Omit<Recipe, 'id' | 'created_at'>>
      }
      recipe_ingredients: {
        Row: RecipeIngredient
        Insert: Omit<RecipeIngredient, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: Partial<Omit<RecipeIngredient, 'id' | 'created_at'>>
      }
      meals: {
        Row: Meal
        Insert: Omit<Meal, 'id' | 'created_at' | 'updated_at'> & { id?: string; created_at?: string; updated_at?: string }
        Update: Partial<Omit<Meal, 'id' | 'created_at'>>
      }
      meal_items: {
        Row: MealItem
        Insert: Omit<MealItem, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: Partial<Omit<MealItem, 'id' | 'created_at'>>
      }
      meal_plans: {
        Row: MealPlan
        Insert: Omit<MealPlan, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: Partial<Omit<MealPlan, 'id' | 'created_at'>>
      }
      meal_plan_slots: {
        Row: MealPlanSlot
        Insert: Omit<MealPlanSlot, 'id' | 'created_at' | 'is_locked' | 'generation_rationale'> & { id?: string; created_at?: string; is_locked?: boolean; generation_rationale?: string | null }
        Update: Partial<Omit<MealPlanSlot, 'id' | 'created_at'>>
      }
      plan_generations: {
        Row: PlanGeneration
        Insert: Omit<PlanGeneration, 'id' | 'created_at' | 'status' | 'pass_count' | 'priority_order' | 'constraint_snapshot' | 'error_message' | 'completed_at'> & { id?: string; created_at?: string; status?: 'running' | 'done' | 'timeout' | 'partial' | 'error'; pass_count?: number; priority_order?: string[]; constraint_snapshot?: Record<string, unknown>; error_message?: string | null; completed_at?: string | null }
        Update: Partial<Omit<PlanGeneration, 'id' | 'created_at'>>
        Relationships: []
      }
      meal_plan_templates: {
        Row: MealPlanTemplate
        Insert: Omit<MealPlanTemplate, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: Partial<Omit<MealPlanTemplate, 'id' | 'created_at'>>
      }
      meal_plan_template_slots: {
        Row: MealPlanTemplateSlot
        Insert: Omit<MealPlanTemplateSlot, 'id'> & { id?: string }
        Update: Partial<Omit<MealPlanTemplateSlot, 'id'>>
      }
      nutrition_targets: {
        Row: NutritionTarget
        Insert: Omit<NutritionTarget, 'id' | 'created_at' | 'updated_at'> & { id?: string; created_at?: string; updated_at?: string }
        Update: Partial<Omit<NutritionTarget, 'id' | 'created_at'>>
      }
      food_logs: {
        Row: FoodLog
        Insert: Omit<FoodLog, 'id' | 'created_at' | 'updated_at'> & { id?: string; created_at?: string; updated_at?: string }
        Update: Partial<Omit<FoodLog, 'id' | 'created_at'>>
      }
      food_prices: {
        Row: FoodPrice
        Insert: Omit<FoodPrice, 'id' | 'created_at' | 'updated_at'> & { id?: string; created_at?: string; updated_at?: string }
        Update: Partial<Omit<FoodPrice, 'id' | 'created_at'>>
        Relationships: []
      }
      spend_logs: {
        Row: SpendLog
        Insert: Omit<SpendLog, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: Partial<Omit<SpendLog, 'id' | 'created_at'>>
        Relationships: []
      }
      inventory_items: {
        Row: InventoryItem
        Insert: Omit<InventoryItem, 'id' | 'created_at' | 'updated_at'> & { id?: string; created_at?: string; updated_at?: string }
        Update: Partial<Omit<InventoryItem, 'id' | 'created_at'>>
        Relationships: []
      }
      grocery_lists: {
        Row: GroceryList
        Insert: Omit<GroceryList, 'id' | 'generated_at'> & { id?: string; generated_at?: string }
        Update: Partial<Omit<GroceryList, 'id'>>
        Relationships: []
      }
      grocery_items: {
        Row: GroceryItem
        Insert: Omit<GroceryItem, 'id' | 'created_at' | 'updated_at'> & { id?: string; created_at?: string; updated_at?: string }
        Update: Partial<Omit<GroceryItem, 'id' | 'created_at'>>
        Relationships: []
      }
      recipe_ratings: {
        Row: RecipeRating
        Insert: Omit<RecipeRating, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: Partial<Omit<RecipeRating, 'id' | 'created_at'>>
        Relationships: []
      }
      dietary_restrictions: {
        Row: DietaryRestriction
        Insert: Omit<DietaryRestriction, 'id' | 'updated_at'> & { id?: string; updated_at?: string }
        Update: Partial<Omit<DietaryRestriction, 'id'>>
        Relationships: []
      }
      wont_eat_entries: {
        Row: WontEatEntry
        Insert: Omit<WontEatEntry, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: Partial<Omit<WontEatEntry, 'id' | 'created_at'>>
        Relationships: []
      }
      ai_recipe_tags: {
        Row: AIRecipeTag
        Insert: Omit<AIRecipeTag, 'id' | 'generated_at'> & { id?: string; generated_at?: string }
        Update: Partial<Omit<AIRecipeTag, 'id' | 'generated_at'>>
        Relationships: []
      }
      cook_sessions: {
        Row: CookSession
        Insert: Omit<CookSession, 'id' | 'started_at' | 'updated_at' | 'completed_at'> & {
          id?: string
          started_at?: string
          updated_at?: string
          completed_at?: string | null
        }
        Update: Partial<Omit<CookSession, 'id' | 'started_at'>>
        Relationships: []
      }
    }
    Enums: {
      household_role: 'admin' | 'member'
    }
  }
}

export type StorageLocation = 'pantry' | 'fridge' | 'freezer' | 'household'
export type InventoryUnit = 'g' | 'kg' | 'ml' | 'L' | 'units'
export type RemovalReason = 'used' | 'discarded' | 'merged'

export interface InventoryItem {
  id: string
  household_id: string
  added_by: string
  food_name: string
  brand: string | null
  food_id: string | null
  quantity_remaining: number
  unit: InventoryUnit
  storage_location: StorageLocation
  is_opened: boolean
  /** For an item kept by count: the size of one, in grams or ml. */
  unit_size?: number | null
  unit_size_unit?: string | null
  is_staple: boolean
  purchased_at: string
  expires_at: string | null
  purchase_price: number | null
  removed_at: string | null
  removed_reason: RemovalReason | null
  /** When it was last looked at in the stock check */
  checked_at?: string | null
  /** Marked by the household to be used up: the planner favours recipes that use it. */
  use_up?: boolean
  /** Eaten as it is (a snack): the planner does not cook with it. */
  eat_as_is?: boolean
  is_leftover: boolean
  leftover_from_recipe_id: string | null
  is_ready_meal: boolean
  ready_meal_slots: string[] | null
  serving_grams: number | null
  servings_per_unit: number | null
  /** Grams in one piece of it (a slice, one sausage); unit_size is the whole stock unit. */
  piece_grams?: number | null
  serving_calories: number | null
  serving_protein_g: number | null
  serving_carbs_g: number | null
  serving_fat_g: number | null
  /** The rest of the label for a serving, when it was entered. */
  serving_fiber_g?: number | null
  /** The serving in the label's words ("2 pancakes"), and whether serving_grams is grams or ml */
  serving_description?: string | null
  serving_unit?: 'g' | 'ml' | null
  serving_sugar_g?: number | null
  serving_sodium_mg?: number | null
  serving_micronutrients?: Record<string, number> | null
  nutrition_source: string | null
  /** Label lookup for food added without one (migration 137): pending, working, done or none */
  label_lookup?: 'pending' | 'working' | 'done' | 'none' | null
  /** Where a looked-up label came from: a web page, "earlier purchase" or "household" */
  label_source?: string | null
  created_at: string
  updated_at: string
}

export interface GroceryList {
  id: string
  household_id: string
  week_start: string
  generated_at: string
  generated_by: string
  /** Delivery, service fees and tip for the week's shop; counted in the total and the budget. */
  fees_amount?: number
  fees_label?: string | null
  /** A discount on the shop (loyalty credit, promo): taken off the total and the budget. */
  discount_amount?: number
  discount_label?: string | null
  /** Tax on the shop: the stores show prices before it. */
  tax_amount?: number
  tax_label?: string | null
  /** Set at checkout, when the fees were recorded as money spent. */
  fees_logged_at?: string | null
}

export interface GroceryItem {
  id: string
  list_id: string
  household_id: string
  food_name: string
  food_id: string | null
  quantity: number | null
  unit: string | null
  category: string
  category_source: 'auto' | 'user'
  is_checked: boolean
  checked_by: string | null
  checked_at: string | null
  is_manual: boolean
  is_staple_restock: boolean
  estimated_cost: number | null
  notes: string | null
  /** Moved to "Already have" by the household ("We have it"); kept when the list is made again (migration 170). */
  marked_have?: boolean
  /** The recipes of the week it is for; null for an item added by hand. */
  for_recipes?: string[] | null
  /** The item's label, filled in on The List; carried into stock when bought (migration 117). */
  brand?: string | null
  unit_size?: number | null
  unit_size_unit?: 'g' | 'ml' | null
  serving_description?: string | null
  serving_unit?: 'g' | 'ml' | null
  serving_grams?: number | null
  servings_per_unit?: number | null
  serving_calories?: number | null
  serving_protein_g?: number | null
  serving_carbs_g?: number | null
  serving_fat_g?: number | null
  serving_fiber_g?: number | null
  serving_sugar_g?: number | null
  serving_sodium_mg?: number | null
  serving_micronutrients?: Record<string, number>
  created_at: string
  updated_at: string
}
