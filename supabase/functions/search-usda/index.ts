import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { isSignedIn } from "../_shared/signedIn.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type DataType = "Foundation" | "SR Legacy" | "Survey (FNDDS)" | "Branded";

const DATA_TYPE_PRIORITY: Record<DataType, number> = {
  "Foundation": 0,
  "SR Legacy": 1,
  "Survey (FNDDS)": 2,
  "Branded": 3,
};

interface UsdaFood {
  fdcId: number;
  description: string;
  dataType: string;
  foodNutrients?: Array<{ nutrientNumber: string; value: number }>;
  foodMeasures?: Array<{ disseminationText: string; gramWeight: number }>;
}

interface NormalizedFood {
  id: string;
  fdcId: number;
  name: string;
  source: "usda";
  dataType: string;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  portions: Array<{ description: string; grams: number }>;
}

function getNutrient(
  nutrients: Array<{ nutrientNumber: string; value: number }> | undefined,
  number: string,
): number {
  if (!nutrients) return 0;
  const found = nutrients.find((n) => n.nutrientNumber === number);
  return found?.value ?? 0;
}

function deduplicateByDescription(foods: UsdaFood[]): UsdaFood[] {
  const seen = new Map<string, UsdaFood>();

  for (const food of foods) {
    const key = food.description.toLowerCase();
    const existing = seen.get(key);

    if (!existing) {
      seen.set(key, food);
      continue;
    }

    const existingPriority = DATA_TYPE_PRIORITY[existing.dataType as DataType] ?? 99;
    const currentPriority = DATA_TYPE_PRIORITY[food.dataType as DataType] ?? 99;

    if (currentPriority < existingPriority) {
      seen.set(key, food);
    }
  }

  return Array.from(seen.values());
}

function normalizeFood(food: UsdaFood): NormalizedFood {
  const portions = (food.foodMeasures ?? []).map((m) => ({
    description: m.disseminationText,
    grams: m.gramWeight,
  }));

  return {
    id: String(food.fdcId),
    fdcId: food.fdcId,
    name: food.description,
    source: "usda",
    dataType: food.dataType,
    calories: getNutrient(food.foodNutrients, "208"),
    protein: getNutrient(food.foodNutrients, "203"),
    fat: getNutrient(food.foodNutrients, "204"),
    carbs: getNutrient(food.foodNutrients, "205"),
    portions,
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  // Signed-in users of the app only (audit 2026-12-10): it answered anyone before
  if (!(await isSignedIn(req))) {
    return new Response(
      JSON.stringify({ error: "Sign in to use this" }),
      { status: 401, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
    );
  }

  const apiKey = Deno.env.get("USDA_API_KEY");
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: "USDA API key not configured" }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
    );
  }

  let body: { query: string; pageSize?: number };
  try {
    body = await req.json();
  } catch {
    return new Response(
      JSON.stringify({ error: "Invalid request body" }),
      { status: 400, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
    );
  }

  const { query, pageSize = 25 } = body;

  const params = new URLSearchParams({
    api_key: apiKey,
    query: query,
    dataType: "Foundation,SR Legacy,Survey (FNDDS),Branded",
    pageSize: String(pageSize),
  });

  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?${params.toString()}`;
  let data: { foods?: UsdaFood[] } | undefined;

  // Why the first search was slow (audit 2026-12-10): USDA's front server
  // rejects about one request in three with a bare nginx "400 Bad Request"
  // page, and the same search works a moment later. With a 5 s limit and one
  // retry, that often failed twice and the app retried the whole thing.
  // So: retry those quick failures (and busy / server errors) up to twice,
  // and give a slow answer up to 10 s instead of cutting it off at 5.
  let lastError = "";
  const attempts = 3;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        const said = (await response.text()).replace(/api_key=[^&\s"]+/g, 'api_key=…').replace(/\s+/g, ' ').slice(0, 160);
        lastError = `USDA returned ${response.status}: ${said}`;
        const flaky = response.status === 400 && said.includes("nginx");
        if (attempt < attempts - 1 && (flaky || response.status === 429 || response.status >= 500)) {
          await new Promise((r) => setTimeout(r, 300 + attempt * 400));
          continue;
        }
        break;
      }
      data = await response.json();
      break;
    } catch (error) {
      lastError = controller.signal.aborted ? "USDA took too long" : `USDA unreachable: ${(error as Error).message}`;
      if (controller.signal.aborted) break;
    } finally {
      clearTimeout(timeout);
    }
  }

  if (!data) {
    console.error(`search-usda "${query}": ${lastError}`);
    return new Response(
      JSON.stringify({ error: "USDA search unavailable", detail: lastError }),
      { status: 502, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
    );
  }

  const foods = (data?.foods) ?? [];
  const deduplicated = deduplicateByDescription(foods);
  const normalized = deduplicated.map(normalizeFood);

  // Filter out foods with impossible nutrition data (BUG-M04)
  const filtered = normalized.filter((f) => {
    if (f.protein < 0 || f.fat < 0 || f.carbs < 0 || f.calories < 0) return false;
    if (f.calories === 0 && (f.protein + f.fat + f.carbs) > 0) return false;
    return true;
  });

  return new Response(
    JSON.stringify(filtered),
    { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
  );
});
