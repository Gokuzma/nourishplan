// Sizes a newly made recipe by the meal, for a household whose members are
// each served a set share of a full portion: its servings become the number of
// a full portion's meals it makes (see recipeServings.ts), and the yield it was
// written with is kept. A new recipe has no usual sides yet, so it is sized as
// a meal on its own. Does nothing for a household still fitted to targets.

import { eatenGrams, fullPortionCalories, mealSizedServings } from "./recipeServings.ts";

interface Client {
  // deno-lint-ignore no-explicit-any
  from(table: string): any;
}

export async function sizeRecipeByMeal(client: Client, recipeId: string, householdId: string): Promise<void> {
  try {
    const { data: targets } = await client.from("nutrition_targets").select("calories, portion_fraction").eq("household_id", householdId);
    const full = fullPortionCalories(
      ((targets ?? []) as { calories: number | null; portion_fraction: number | null }[])
        .map((target) => ({ calories: target.calories, fraction: target.portion_fraction == null ? null : Number(target.portion_fraction) })),
    );
    if (full === null) return;
    const { data: recipe } = await client
      .from("recipes")
      .select("name, servings, written_servings, meal_types, recipe_ingredients(ingredient_name, quantity_grams, calories_per_100g)")
      .eq("id", recipeId)
      .single();
    if (!recipe) return;
    const written = Number(recipe.written_servings ?? recipe.servings);
    const ingredients = (recipe.recipe_ingredients ?? []) as { ingredient_name: string | null; quantity_grams: number; calories_per_100g: number | null }[];
    const totalCalories = ingredients
      .reduce((sum, ingredient) => sum + (Number(ingredient.calories_per_100g) || 0) * (Number(ingredient.quantity_grams) / 100), 0);
    const sized = mealSizedServings({ name: recipe.name, writtenServings: written, totalCalories, totalGrams: eatenGrams(recipe.name, ingredients), mealTypes: recipe.meal_types }, full);
    if (sized === null) return;
    await client.from("recipes").update({ servings: sized, written_servings: written }).eq("id", recipeId);
  } catch (error) {
    // The recipe stays as written: it can be sized later from its page
    console.error("[sizeRecipeByMeal]", error);
  }
}
