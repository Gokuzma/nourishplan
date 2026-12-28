import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { DISPLAY_UNIT_RULES, DISPLAY_UNIT_SCHEMA, sanitizeDisplayUnit } from "../_shared/displayUnits.ts";
import { parseJsonObjects } from "../_shared/jsonArray.ts";
import { parseInventoryFocus } from "../_shared/planFocus.ts";
import { featuresPerRequest, groupPantry, houseProteins, isCookedIngredient, proteinsPerRequest, shuffled } from "../_shared/pantryPick.ts";
import {
  BEVERAGE_RULE,
  clamp,
  sanitizeIngredient,
  sanitizeSuggestedRecipes,
  VALID_MEAL_TYPES,
  type GeneratedIngredient,
  type MealSlot,
  type ProposedRecipe,
} from "../_shared/recipeProposals.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sizeRecipeByMeal } from "../_shared/sizeRecipe.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// A recipe with display amounts runs to roughly 1,700 output tokens. Six in one
// reply overran the 8,192-token limit and took over a minute, close to the
// function's time limit, so a list is generated as small requests side by side.
const RECIPES_PER_CALL = 2;
const VARIETY_ANGLES = [
  "a comforting family classic",
  "something fresh and lighter",
  "bold flavours from another cuisine",
  "a quick, low-effort idea",
  "something a little special",
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

async function callAnthropic(apiKey: string, maxTokens: number, system: string, userContent: string) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5",
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: userContent }],
    }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (data.stop_reason === "max_tokens") {
    console.warn(`[recipe-supply] reply cut off at max_tokens=${maxTokens}`);
  }
  return data.content?.[0]?.text ?? "";
}

// Asks for `count` recipes in parallel requests of RECIPES_PER_CALL and returns
// every recipe object that came back. Null when no request produced a list.
async function generateRecipeObjects(
  apiKey: string,
  count: number,
  systemFor: (n: number) => string,
  userFor: (n: number, callIndex: number) => string,
): Promise<unknown[] | null> {
  const sizes: number[] = [];
  for (let left = count; left > 0; left -= RECIPES_PER_CALL) sizes.push(Math.min(RECIPES_PER_CALL, left));
  const replies = await Promise.all(
    sizes.map((n, i) => callAnthropic(apiKey, 8192, systemFor(n), userFor(n, i))),
  );
  const lists = replies.map((text) => (text ? parseJsonObjects(text) : null));
  if (lists.every((list) => list === null)) return null;
  return lists.flatMap((list) => list ?? []);
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) return json({ success: false, error: "AI generation not configured" });

    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const token = req.headers.get("Authorization")?.replace("Bearer ", "");
    if (!token) return json({ success: false, error: "Authorization required" });

    const { data: { user }, error: authError } = await adminClient.auth.getUser(token);
    if (authError || !user) return json({ success: false, error: "Invalid auth token" });

    const { data: membership } = await adminClient
      .from("household_members")
      .select("household_id")
      .eq("user_id", user.id)
      .limit(1)
      .single();
    if (!membership) return json({ success: false, error: "No household found" });
    const householdId = membership.household_id;

    const payload = await req.json();
    const mode = payload?.mode;

    // ── PREVIEW ────────────────────────────────────────────────────────────────
    // Generate N slot-appropriate recipes WITHOUT saving them. Returns proposals.
    if (mode === "preview") {
      const slot = payload.slot as MealSlot;
      if (!VALID_MEAL_TYPES.includes(slot)) return json({ success: false, error: "Invalid slot" });
      const count = Math.max(1, Math.min(10, Number(payload.count) || 3));

      const slotGuidance: Record<MealSlot, string> = {
        Breakfast: "oatmeal, eggs, smoothies, yogurt bowls, overnight oats, pancakes, breakfast wraps, avocado toast — NEVER soups, stews, curries, or chili",
        Lunch: "salads, sandwiches, wraps, grain bowls, leftovers-style mains, soups",
        Dinner: "hearty mains, stir-fries, pasta, sheet-pan dinners, curries, roasts",
        Snacks: "hummus and veg, trail mix, fruit and yogurt, energy bites, cheese and crackers — light and simple",
        Dessert: "fruit crisps and crumbles, cookies, brownies, simple cakes, puddings, baked fruit: sweet dishes for after a meal",
        Side: "roasted or mashed potatoes, rice dishes, simple salads, roasted or steamed vegetables, garlic bread, biscuits: dishes to serve beside a main",
        Beverage: "lattes and other coffee drinks, chai and teas, hot chocolate, mulled cider or wine, lemonade, punch, mocktails and cocktails: drinks, not smoothies or shakes that stand in for a meal",
      };

      const systemFor = (n: number) =>
        `You are a recipe generator for a household meal app. Generate exactly ${n} distinct, realistic ${slot} recipes a family would actually choose. Each MUST be genuinely appropriate for ${slot} (${slotGuidance[slot]}). Return ONLY a JSON array of objects matching: { "name": string, "servings": number, "instructions": "numbered steps as a single string", "ingredients": [{ "name": string, "quantity_grams": number, ${DISPLAY_UNIT_SCHEMA}, "calories_per_100g": number, "protein_per_100g": number, "fat_per_100g": number, "carbs_per_100g": number }] }. Use realistic per-100g nutrition. Keep instructions concise. ${DISPLAY_UNIT_RULES} No prose, no markdown fences.`;

      const raw = await generateRecipeObjects(
        apiKey,
        count,
        systemFor,
        (n, i) => `Generate ${n} ${slot} recipes. For variety, lean towards ${VARIETY_ANGLES[i % VARIETY_ANGLES.length]}.`,
      );
      if (!raw) return json({ success: false, error: "AI generation failed" });
      if (raw.length === 0) return json({ success: false, error: "Invalid AI recipe format" });

      const proposals: ProposedRecipe[] = [];
      const seenNames = new Set<string>();
      for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const r = item as Record<string, unknown>;
        const name = typeof r.name === "string" ? r.name.trim().slice(0, 200) : "";
        if (!name || seenNames.has(name.toLowerCase())) continue;
        seenNames.add(name.toLowerCase());
        const ingredients = (Array.isArray(r.ingredients) ? r.ingredients : [])
          .map(sanitizeIngredient)
          .filter((x): x is GeneratedIngredient => x !== null);
        if (ingredients.length === 0) continue;
        proposals.push({
          name,
          slot,
          servings: clamp(r.servings, 24) || 4,
          instructions: typeof r.instructions === "string" ? r.instructions : "",
          ingredients,
        });
      }

      return json({ success: true, proposals });
    }

    // ── DISCOVER ───────────────────────────────────────────────────────────────
    // Generate personalized recipe suggestions to browse — taste-profile aware,
    // optional craving prompt, optional slot. Returns proposals (nothing saved).
    if (mode === "discover") {
      const slotParam = payload.slot;
      const targetSlot: MealSlot | null = VALID_MEAL_TYPES.includes(slotParam) ? slotParam : null;
      const count = Math.max(1, Math.min(8, Number(payload.count) || 6));
      const craving = typeof payload.craving === "string" ? payload.craving.trim().slice(0, 200) : "";
      // Opened from a food in the house that no recipe uses ("Uses up Barista Soy")
      const usesUp = craving.match(/^uses up (.+)$/i)?.[1] ?? "";
      // 0 = fun new recipes, 1 = the family's usual taste (default), 2 = use what is in the house
      const inventoryFocus = parseInventoryFocus(payload.inventoryFocus);

      // Household taste profile — restrictions, won't-eats, favourites, existing
      // names — plus the budget, and the pantry when suggestions should use it.
      const [restrictionsRes, wontEatRes, ratingsRes, existingRes, householdRes, membersRes, profilesRes, pantryRes] = await Promise.all([
        adminClient.from("dietary_restrictions")
          .select("predefined, custom_entries")
          .eq("household_id", householdId),
        adminClient.from("wont_eat_entries")
          .select("food_name, strength")
          .eq("household_id", householdId),
        adminClient.from("recipe_ratings")
          .select("recipe_name, rating")
          .eq("household_id", householdId)
          .gte("rating", 4)
          .limit(30),
        adminClient.from("recipes")
          .select("name")
          .eq("household_id", householdId)
          .is("deleted_at", null),
        adminClient.from("households")
          .select("weekly_budget")
          .eq("id", householdId)
          .maybeSingle(),
        adminClient.from("household_members")
          .select("user_id", { count: "exact", head: true })
          .eq("household_id", householdId),
        adminClient.from("member_profiles")
          .select("id", { count: "exact", head: true })
          .eq("household_id", householdId),
        inventoryFocus === 2
          ? adminClient.from("inventory_items")
            .select("food_name, expires_at, storage_location, is_leftover, is_ready_meal")
            .eq("household_id", householdId)
            .is("removed_at", null)
            .neq("storage_location", "household") // household supplies are not food
          : Promise.resolve({ data: [] }),
      ]);

      const weeklyBudget = Number(householdRes.data?.weekly_budget) || 0;
      const people = (membersRes.count ?? 0) + (profilesRes.count ?? 0);
      // Ingredients on hand (not cooked dishes or ready meals, but cooked meat put
      // by in portions is an ingredient, see isCookedIngredient): fresh food due
      // this week, the other main foods, and the sauces and seasonings that only
      // support a dish. Each request features its own foods (see pantryPick).
      const pantry = ((pantryRes.data ?? []) as { food_name: string; expires_at: string | null; storage_location: string | null; is_leftover: boolean; is_ready_meal: boolean }[])
        .filter((item) => (!item.is_leftover && !item.is_ready_meal) || isCookedIngredient(item.food_name));
      const cookedMeat = [...new Set(pantry.filter((item) => item.is_leftover || item.is_ready_meal).map((item) => item.food_name.trim().slice(0, 60)))];
      // Off: no food leads for being due soon; the whole house is drawn on evenly
      const useSoonFirst = payload.useSoonFirst !== false;
      const sortedPantry = groupPantry(pantry, new Date().toISOString().slice(0, 10));
      const pantryGroups = useSoonFirst
        ? sortedPantry
        : { ...sortedPantry, useSoon: [], mains: [...sortedPantry.useSoon, ...sortedPantry.mains] };
      const pantryNames = [...pantryGroups.useSoon, ...pantryGroups.mains];
      const requestCount = Math.ceil(count / RECIPES_PER_CALL);
      const featured = featuresPerRequest(pantryGroups, requestCount, RECIPES_PER_CALL + 1);
      // A different main protein for each recipe, so a batch is not three tuna salads
      const proteins = proteinsPerRequest(houseProteins(pantryGroups), requestCount, RECIPES_PER_CALL);
      const pantryLinesFor = (i: number): string[] => {
        const mine = featured[i] ?? [];
        const others = featured.filter((_, k) => k !== i).flat();
        return [
          `Food in their house: ${shuffled(pantryNames).slice(0, 70).join(", ")}.`,
          cookedMeat.length
            ? `Already cooked and frozen, ready to add to a dish as its protein (tacos, wraps, bowls, pasta, soups): ${cookedMeat.join(", ")}.`
            : "",
          pantryGroups.flavourings.length
            ? `Sauces and seasonings in the cupboard, to use only where they suit the dish (never the star, never in the dish name): ${shuffled(pantryGroups.flavourings).slice(0, 30).join(", ")}.`
            : "",
          mine.length
            ? `Build each recipe around one or two of these foods from the house that suit the meal${useSoonFirst && pantryGroups.useSoon.some((food) => mine.includes(food)) ? " (the first ones are due soonest, so use them)" : ""}: ${mine.join(", ")}. Fill out the dish from the rest of the house where you can, so little extra shopping is needed.`
            : "Build each recipe mainly from the food in the house, so little extra shopping is needed.",
          others.length ? `Other suggestions are already built around ${others.join(", ")}: do not make those the main part of yours.` : "",
          (proteins[i] ?? []).length
            ? `For protein, give each recipe a different one of these from the house, where it suits the meal: ${proteins[i].join(", ")}. Other suggestions are using ${[...new Set(proteins.filter((_, k) => k !== i).flat())].filter((p) => !proteins[i].includes(p)).join(", ") || "other proteins"} as their protein, so avoid making those the main protein of yours.`
            : "",
          "Name dishes the way a person would (\"Pork Tenderloin with Roasted Apples\"), not after a product or a sauce.",
        ].filter(Boolean);
      };

      const restrictions = [...new Set(
        (restrictionsRes.data ?? []).flatMap((r: { predefined: string[] | null; custom_entries: string[] | null }) =>
          [...(r.predefined ?? []), ...(r.custom_entries ?? [])]),
      )];
      const allergies = [...new Set(
        (wontEatRes.data ?? [])
          .filter((w: { strength: string }) => w.strength === "allergy")
          .map((w: { food_name: string }) => w.food_name),
      )];
      const avoids = [...new Set(
        (wontEatRes.data ?? [])
          .filter((w: { strength: string }) => w.strength !== "allergy")
          .map((w: { food_name: string }) => w.food_name),
      )].slice(0, 30);
      const favourites = [...new Set(
        (ratingsRes.data ?? []).map((r: { recipe_name: string }) => r.recipe_name),
      )].slice(0, 15);
      const existingNames = (existingRes.data ?? []).map((r: { name: string }) => r.name);
      const existingLower = new Set(existingNames.map((n) => n.toLowerCase()));

      const systemFor = (n: number) =>
        // Asked for a particular dish, the family wants that dish: some plain, some with a twist
        (craving
          ? `A family has asked for a particular dish. Every suggestion must plainly be that dish. Some are to be the ordinary, everyday version and some a creative take; the request says which. An ordinary one is made the way most people make it, with common ingredients and nothing added. A creative one has one clear twist and still uses ingredients an ordinary supermarket sells. Generate exactly ${n} distinct recipes. `
          : `You suggest recipes a family will get EXCITED to cook this week. Generate exactly ${n} distinct, realistic, appealing recipes. `) +
        (targetSlot
          ? `Every recipe must genuinely suit the ${targetSlot} slot. `
          : `Spread suggestions across Breakfast, Lunch, Dinner, and Snacks. `) +
        `Return ONLY a JSON array of objects matching: { "name": string, "description": "one enticing sentence — why the family will love it", "meal_types": string[], "servings": number, "instructions": "numbered steps as a single string", "ingredients": [{ "name": string, "quantity_grams": number, ${DISPLAY_UNIT_SCHEMA}, "calories_per_100g": number, "protein_per_100g": number, "fat_per_100g": number, "carbs_per_100g": number }] }. ` +
        `meal_types rules: pick from Breakfast, Lunch, Dinner, Snacks, Dessert, Side, Beverage. Dessert is for sweet dishes eaten after a meal (cakes, cookies, puddings, crisps, ice cream); a dessert gets ONLY Dessert, never a meal slot. Side is for dishes served beside a main and not a meal on their own (roasted potatoes, plain rice, a simple salad, steamed vegetables, garlic bread, biscuits, cornbread); a side gets ONLY Side, never a meal slot. ${BEVERAGE_RULE} Most recipes get EXACTLY ONE slot; two ONLY when genuinely flexible. NEVER three. Breakfast is STRICT — only genuine breakfast foods (eggs, oatmeal, yogurt/smoothie bowls, pancakes, breakfast wraps, granola); never soups, stews, curries, chili, mains, or plain breads. ` +
        `Every ingredient needs its real per-100g nutrition, store and brand names included (give the plain food's values); 0 only for water, salt, ice and baking soda. Use realistic per-100g nutrition. Keep instructions concise. ${DISPLAY_UNIT_RULES} No prose, no markdown fences.`;

      const contextLines = [
        craving ? `The family asked for: ${craving}. Every suggestion must plainly be that dish.` : "",
        // The Recipes page matches foods to recipes by name, so the name is kept as it is
        usesUp ? `Each recipe must have ${usesUp.includes(",") ? "at least one of these foods" : "this food"} as an ingredient, in a real amount. In the ingredients list write its name exactly as here: ${usesUp}.` : "",
        restrictions.length ? `Dietary restrictions (MUST respect): ${restrictions.join(", ")}.` : "",
        allergies.length ? `Allergies (NEVER include these): ${allergies.join(", ")}.` : "",
        avoids.length ? `Foods the family avoids: ${avoids.join(", ")}.` : "",
        // "Fun new recipes" stops anchoring on what they already rate highly.
        inventoryFocus === 0 && !craving
          ? "Surprise them: suggest dishes, cuisines and techniques unlike what is already in their cookbook. Do not build around what might be in their pantry."
          : favourites.length ? `Recipes they rated highly (match this taste, don't repeat them): ${favourites.join(", ")}.` : "",
        // Asked for a dish, the house's food is a help, not the point
        craving && inventoryFocus !== 0 && pantryNames.length
          ? `They already have these in the house; use them where they suit the dish so little extra shopping is needed: ${pantryNames.slice(0, 60).join(", ")}.`
          : "",
        weeklyBudget > 0
          ? `Keep ingredients affordable: the household spends about $${Math.round(weeklyBudget)} a week on groceries${people > 0 ? ` for ${people} people` : ""}.`
          : "Keep ingredients affordable for an ordinary weekly grocery shop.",
        existingNames.length ? `Already in their cookbook (suggest NEW ideas, no duplicates): ${existingNames.slice(0, 80).join(", ")}.` : "",
      ].filter(Boolean);
      // Without a slot or a craving, each request is pointed at different slots.
      const spreadSlots: MealSlot[] = ["Dinner", "Lunch", "Breakfast", "Snacks"];
      const userFor = (n: number, i: number) => {
        const slots = Array.from({ length: n }, (_, k) => spreadSlots[(i * RECIPES_PER_CALL + k) % spreadSlots.length]);
        return [
          ...contextLines,
          ...(inventoryFocus === 2 && !craving && pantry.length ? pantryLinesFor(i) : []),
          `Generate ${n} ${targetSlot ?? ""} recipe suggestions.`,
          !targetSlot && !craving ? `Make them for: ${slots.join(" and ")}.` : "",
          // The first half of the requests bring the plain versions, the rest the creative ones;
          // a single request is split between the two.
          craving
            ? (n >= count
              ? "The first suggestion is the plain, classic version, exactly as asked and nothing more. Make about half of them ordinary (small, familiar variations: a different bread, cheese or common topping) and the rest creative takes, each with one clear twist."
              : i === 0
                ? "These are the ordinary ones. The first is the plain, classic version, exactly as asked and nothing more; any others are small, familiar variations of it (a different bread, cheese or common topping)."
              : i < Math.ceil(Math.ceil(count / RECIPES_PER_CALL) / 2)
                ? "These are ordinary ones too: small, familiar variations of it (a different bread, cheese or common topping), not the plain classic itself, which is already covered."
                : "These are the creative ones: each still plainly that dish, with one clear twist (another cuisine's flavours, a different way of cooking it, an unexpected but easy-to-find ingredient).")
            : `For variety, lean towards ${VARIETY_ANGLES[i % VARIETY_ANGLES.length]} where it fits.`,
        ].filter(Boolean).join("\n");
      };

      const raw = await generateRecipeObjects(apiKey, count, systemFor, userFor);
      if (!raw) return json({ success: false, error: "AI generation failed" });
      if (raw.length === 0) return json({ success: false, error: "Invalid AI suggestion format" });

      const proposals = sanitizeSuggestedRecipes(raw, existingLower, targetSlot);

      return json({ success: true, proposals });
    }

    // ── COMMIT ───────────────────────────────────────────────────────────────
    // Persist a list of (already-reviewed) proposed recipes, tagged by slot.
    if (mode === "commit") {
      const incoming = Array.isArray(payload.recipes) ? payload.recipes : [];
      const created: { id: string; name: string }[] = [];

      for (const item of incoming as ProposedRecipe[]) {
        const slot = item?.slot;
        if (!VALID_MEAL_TYPES.includes(slot)) continue;
        const name = typeof item.name === "string" ? item.name.trim().slice(0, 200) : "";
        if (!name) continue;
        const ingredients = (Array.isArray(item.ingredients) ? item.ingredients : [])
          .map(sanitizeIngredient)
          .filter((x): x is GeneratedIngredient => x !== null);
        if (ingredients.length === 0) continue;
        // Every meal the draft suits, when it names more than one
        const extraSlots = (Array.isArray(item.slots) ? item.slots : []).filter((s) => VALID_MEAL_TYPES.includes(s) && s !== slot);
        const mealTypes = [slot, ...extraSlots].slice(0, 2);

        const { data: recipe, error: recipeError } = await adminClient
          .from("recipes")
          .insert({
            name,
            household_id: householdId,
            created_by: user.id,
            servings: clamp(item.servings, 24) || 4,
            notes: typeof item.instructions === "string" ? item.instructions : null,
            meal_types: mealTypes,
            description: typeof item.description === "string" && item.description.trim() ? item.description.trim().slice(0, 300) : null,
          })
          .select("id")
          .single();
        if (recipeError || !recipe) continue;

        const rows = ingredients.map((ing, i) => ({
          recipe_id: recipe.id,
          ingredient_type: "food" as const,
          ingredient_id: crypto.randomUUID(),
          ingredient_name: ing.name,
          quantity_grams: ing.quantity_grams,
          ...sanitizeDisplayUnit(ing, ing.quantity_grams),
          calories_per_100g: ing.calories_per_100g,
          protein_per_100g: ing.protein_per_100g,
          fat_per_100g: ing.fat_per_100g,
          carbs_per_100g: ing.carbs_per_100g,
          sort_order: i,
        }));
        // A recipe without its ingredients is no use: take it back out and do not report it as saved
        const { error: ingredientsError } = await adminClient.from("recipe_ingredients").insert(rows);
        if (ingredientsError) {
          console.error("[recipe-supply] ingredients insert failed:", ingredientsError);
          await adminClient.from("recipes").delete().eq("id", recipe.id);
          continue;
        }
        // One serving is one meal, for a household served set shares of a full portion
        await sizeRecipeByMeal(adminClient, recipe.id, householdId);
        created.push({ id: recipe.id, name });
      }

      if (incoming.length > 0 && created.length === 0) {
        return json({ success: false, error: "That could not be saved. Try again." });
      }
      return json({ success: true, created });
    }

    // ── CLASSIFY ─────────────────────────────────────────────────────────────
    // Backfill meal_types for the household's untagged recipes.
    if (mode === "classify") {
      const { data: allRecipes, error: fetchError } = await adminClient
        .from("recipes")
        .select("id, name, meal_types, recipe_ingredients(ingredient_name)")
        .eq("household_id", householdId)
        .is("deleted_at", null);
      if (fetchError) return json({ success: false, error: fetchError.message });

      const untagged = (allRecipes ?? []).filter(
        (r: { meal_types: string[] | null }) => !Array.isArray(r.meal_types) || r.meal_types.length === 0,
      );
      if (untagged.length === 0) return json({ success: true, classified: 0, total: 0 });

      const catalog = untagged.map((r: { id: string; name: string; recipe_ingredients?: { ingredient_name: string }[] }) => ({
        id: r.id,
        name: r.name,
        ingredients: (r.recipe_ingredients ?? []).map((ri) => ri.ingredient_name).slice(0, 12),
      }));

      const system =
        `You classify recipes into meal slots. For each recipe, pick the slot(s) it naturally fits from: Breakfast, Lunch, Dinner, Snacks, Dessert, Side, Beverage. Dessert is for sweet dishes eaten after a meal (cakes, cookies, puddings, crisps, ice cream); a dessert gets ONLY Dessert, never a meal slot. Side is for dishes served beside a main and not a meal on their own (roasted potatoes, plain rice, a simple salad, steamed vegetables, garlic bread, biscuits, cornbread); a side gets ONLY Side, never a meal slot. ${BEVERAGE_RULE} Assign EXACTLY ONE slot for most recipes; assign two ONLY when genuinely flexible (a salad -> ["Lunch","Dinner"], a frittata -> ["Breakfast","Lunch"], hummus -> ["Snacks","Lunch"]). NEVER assign three slots. Breakfast is STRICT: tag a recipe Breakfast ONLY if it is a genuine breakfast food — eggs, oatmeal/porridge, yogurt or smoothie bowls, smoothies, pancakes/waffles/French toast, breakfast pastries, breakfast wraps/burritos, cereal/granola. Breads and flatbreads (roti, naan, biscuits, dinner rolls), plain sides, mains, soups, stews, curries, and chili are NEVER Breakfast. Every recipe must get at least one slot. Return ONLY a JSON object mapping recipe id -> array of slot strings, e.g. {"<id>":["Dinner"]}. No prose.`;

      const text = await callAnthropic(apiKey, 8192, system, JSON.stringify({ recipes: catalog }));
      if (!text) return json({ success: false, error: "AI classification failed" });

      const match = text.match(/\{[\s\S]*\}/);
      if (!match) return json({ success: false, error: "Failed to parse classification" });

      let mapping: Record<string, unknown>;
      try {
        mapping = JSON.parse(match[0]);
      } catch {
        return json({ success: false, error: "Invalid classification format" });
      }

      let classified = 0;
      for (const r of untagged) {
        const raw = mapping[(r as { id: string }).id];
        const slots = (Array.isArray(raw) ? raw : []).filter(
          (s): s is string => typeof s === "string" && (VALID_MEAL_TYPES as readonly string[]).includes(s),
        );
        if (slots.length === 0) continue;
        const { error: updateError } = await adminClient
          .from("recipes")
          .update({ meal_types: slots })
          .eq("id", (r as { id: string }).id);
        if (!updateError) classified++;
      }

      return json({ success: true, classified, total: untagged.length });
    }

    return json({ success: false, error: "Unknown mode" });
  } catch (err) {
    return json({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
});
