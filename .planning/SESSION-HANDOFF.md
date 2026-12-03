## START HERE: 2026-12-03, just after midnight (2026-12-03) Eastern (all on `main`, pushed, live; migrations through 108 applied)

Later the same night, after the section below:
- **Dark theme shipped**: `.dark` token set in `src/styles/global.css` (outside any layer, or `:root` wins), chosen in settings (Light / Dark / System), stored under `theme-choice`, applied before first paint in `index.html`. Everyone starts on light. The temporary dark-test login was deleted.
- **Local test copy**: `npx vite --port 5199 --strictPort --host` serves the app on the home network for trying changes with no deployment. Google sign-in bounces to the live site from a LAN address (redirect allow-list); email and password sign-in works.
- **Prep**: a cook's row names the planned meals it was for (`spend_logs.slot_ids`); a recipe prepped for two days has Make it and Mark as cooked, each asking one day or all. `household_done_marks` makes thaw and prep ticks shared, with one note.
- **Notifications**: `push_subscriptions.notes_on`; cron `nourishplan-notes` every 2 minutes (task "notes" in `scheduled-tasks`, `household_notes.pushed_at`). The reminder jobs now pass `timeout_milliseconds := 60000` (L-096). A new device copies the person's reminder times.
- **Ratings and feedback**: rating card on local date, both layouts, top of Today (L-095); three stars or fewer asks for feedback; made-ahead meals are rated the day they are eaten and logged. The recipe page lists open feedback; `RecipeEditHelper` + edge function `recipe-edit` talk about one recipe and change it in place (ticked changes only; a new ingredient's nutrition comes from the household's own food or, only when chosen, the helper's estimate kept on that row). The Cookbook shows a count of recipes to fix. `recipe_ratings.feedback`, `delete_requested`, `addressed_at`.
- **System notes** now also: asked to delete recipe, deleted recipe, closed the day (asked for explicitly). They leave the board after three days; people's notes stay.
- **Today**: loading placeholders, not-eaten planned meals (`plan_slot_skips`), Tomorrow first once tonight is cooked, journal renamed log, notes flag is a ticker, Close the day folds settled meals.
- **Cook mode**: step text scales measured amounts and counts of the recipe's ingredients (`src/utils/scaleStepText.ts`).
- Deployment limit was hit three times tonight; refused pushes were followed by one timed empty-commit redeploy each (L-087). Feedback log: only the budget-app link idea is open, left for another day.

## START HERE: 2026-12-02, late evening (work moved to the Mac; all on `main`, pushed, live; migrations through 103 applied)

Everything is committed and pushed; nothing of the session's is left only on the Windows machine. Not in git, to set up on the Mac: `.env.local`, the assistant's memory folder, and a dev server (`npx vite --port 5199 --strictPort`, signed in as the sim household). On Windows, `CLAUDE.md` carries the owner's own uncommitted edit and there is an untracked edits folder of his: both stay there, never commit them.

Built this evening:
- **Cook mode** (L-092, L-094): the automatic step timers are gone (an expired one re-fired every render and froze the page). Steps tick in any order (tap the number); the cook sets timers (`CookCornerTimer`: several at once, named, bottom-left); a step says this week's swap for an ingredient it names; "Change an amount or an ingredient" opens `RecipePeek`; "Who gets how much" folds away under the ingredients (`&also=<slotIds>` for one cook feeding several days); end-of-cook `CookTakeOut` check. Guard tests still require `handleTimerComplete`, `timer_started_at` and the notification banner import in `CookModePage.tsx`; left in place.
- **Cooking ahead**: recipe `prep_ahead_kind` ('make' | 'start'), `meal_plan_slots.make_day_before`, `slot_sides.make_day_before`; "Cooked on <weekday>" label; a prep made tonight stays in Prep tonight under its own "Cooked already" with Mark as cooked / Undo; one "Make both together" button (the "Prep for both" card was removed on request).
- **Today**: a cooked dinner no longer heads the page; once tonight is all cooked Tomorrow is listed first; planned meals can be put away as not eaten (`plan_slot_skips`, `useSlotSkips`, member_id null = everyone); log portions are no longer rounded to halves (they match the recipe card).
- **Ratings** (L-095): the card used the UTC date and only asked the cook; now local date, everyone, both layouts, top of Today. Three stars or fewer asks for feedback and can ask for deletion (`recipe_ratings.feedback`, `delete_requested`).
- **System notes** on the board (`household_notes.is_system`; a check constraint lists the allowed wordings): completed thaw, completed prep, asked to delete recipe, deleted recipe. Not wanted for cooking or Close the day.
- **Recipe data**: five recipes had dry rice or noodles with cooked nutrition, corrected; three garlic weights corrected. Four questions are waiting on the household (two rice amounts cooked or dry, one recipe's spices tbsp or tsp, which plain yogurt). Recipe sites refuse automated readers: use the recipe's saved steps.
- Number boxes ignore the mouse wheel (`src/main.tsx`).

Open:
- **Dark mode**: a test environment was asked for. Proposed, awaiting a go-ahead: a per-device "try dark mode" switch in The Fine Print on the live app, not a separate site.
- "Make it" for a made-ahead breakfast: asked to be "like the cook mode"; it already opens cook mode, and a Mark as cooked button was added. Unclear whether that settled it.
- Written rating feedback is stored but shown nowhere unless deletion is asked for; the end-of-cook receipt's stars save with no follow-up.
- Feedback log: editing categories and the budget-app link are still open (the owner's call).
- Deployments: about 86 of 100 in the rolling 24 hours at 21:40 Eastern. Batch pushes (L-087).

## Added 2026-12-02 (afternoon)

Migrations 089-094 applied. The hosting plan's 100 deployments in 24 hours ran out at about 13:10 local: batch pushes (L-087).

- Notifications: morning plan, evening prep and thaw, close the day, each at an hour the person picks (`push_subscriptions.morning_hour / evening_hour / close_day_hour / time_zone`). An hourly pg_cron job `nourishplan-close-day-reminder` calls `scheduled-tasks` with `{task: 'close-day'}`; it lives in the database only, as its command carries the function secret. Message text: `supabase/functions/_shared/dailyDigest.ts`. A `preview: {householdId, date}` body returns the texts without sending.
- Swap amounts keep the scale they were typed at (`plan_ingredient_swaps.at_scale`, `swapsForCook`). Inventory `piece_grams` is the weight of one piece; `unit_size` stays the whole stock unit. The swap unit picker offers a count only when a piece weight is known.
- `nutrition_targets.portion_same_as`: a member served another member's portions (set for one adult; no UI yet).
- Close the day: planned ready meals and snacks are ticked only when logged; ate-beyond-the-plan lines.
- Today: water row (a `food_logs` row with `item_type = 'water'`, hidden from the journal), micronutrients behind a device setting (`src/utils/microsPref.ts`), note board (`household_notes`, `NoteBoard`), Also making has Mark as cooked, cooked meals listed last.
- Sandwich, panini and grilled cheese recipes take 2 slices a person, 1 a child (`sandwichSlices`).
- Settings: account deletion tucked away; Appearance hidden (see the dark theme note above).
- Open: UI for `portion_same_as`; tortilla and sausage piece weights; `generate-plan` does not read `portion_same_as`.

## TO DO SOON: a real dark theme (asked for 2026-12-02)

The Appearance choice in Settings is hidden (`SHOW_APPEARANCE` in `src/pages/SettingsPage.tsx`) because dark mode does not work: `toggleTheme` in `src/utils/theme.ts` forces light, and adding `.dark` by hand leaves the paper, sidebar and titles light while `bg-surface` cards go black.
To build it: give the editorial tokens (`--paper`, `--paper-2`, `--ink`, `--ink-dim`, `--ink-soft`, `--rule-c`, `--rule-soft`, and the accents) dark values under `.dark` in `src/styles/global.css`, find hard-coded light colours, check every page, then restore `toggleTheme` and set `SHOW_APPEARANCE` to true. Bring it up with the household unprompted; they asked to be reminded.

## Added 2026-12-02 (later the same day)

Migrations 085-088 applied (food_logs.serving_grams / serving_is_liquid / ingredient_grams, recipes.cooked_grams_per_serving, spend_logs.deductions + update/delete policies for cook rows).

- Logging: unit picker on every food (`src/utils/portionUnits.ts`), typed amount, unit change on edit; recipe meals log in servings, % of the batch, or g cooked (`MealAmountStepper`); per-ingredient "ate" boxes (`LoggedRecipeAmounts`, `src/utils/loggedRecipe.ts`); children's entries editable.
- Close the day reads the logged unit and offers what was eaten beyond the plan; cooked amounts are never added to another draw on the same item.
- Mark as cooked: optional cooked batch weight; Undo puts ingredients back (cooks marked before 2026-12-02 have no record, so only the mark is removed).
- Slices and other one-at-a-time units stay whole when scaled (`roundsWhole`).
- Recipe card nutrition follows the week's swaps. Today: cooked meals under "Cooked already"; button reads "+ Log food or drink".
- Household data: one adult's targets copied from the other's at her request; sourdough set to 114 g / 270 kcal per 2 slices, loaf 1150 g.
- Not browser-tested: "g cooked" unit end to end; the beyond-the-plan line in Close the day; sign-in pages' wordmark.
- Open: named servings ("1 egg"); cooked weight entry outside Mark as cooked; mixed-slot plan (one person leftovers, other a quick meal); cook mode symptom; ideas: categories editing, Ledger link.

## Added 2026-12-02 (morning)

- Today: eater bubbles and "Make the recipe xN" on meals; headline is the next meal still to come.
- Recipe card: "Who gets how much" for the cooked meal and each leftovers meal (`src/utils/cookBreakdown.ts`), share of the whole cook, a "Rough" line when counted items are rounded (`src/utils/cookScale.ts`).
- Editing a log entry of a planned recipe lists the food amounts behind the servings (`LoggedRecipeAmounts`).
- Inventory: "Split into parts" (`SplitItemModal`); no use-by date is guessed for items coming from the list.
- Wordmark component used on sign-in, reset, set-up, Today header.
- Open ideas: editing categories on the user side; Ledger link (owner's call). Cook mode still waiting on a symptom.

# NourishPlan — session handoff (2026-11-29)

## START HERE: 2026-12-02, just after midnight

Everything below was pushed in one push (check the head commit's Vercel status before calling it live: the daily limit may still refuse it; L-087). "Plan calories follow the week's swaps" was checked on Sim in a browser (768 to 612 kcal on leaving an ingredient out, back on undo). New since the block below: Today looks into the next week's plan from the last days of a week (`aheadSlots` in `HomePage.tsx`: next week's slots joined as days 7 to 13) for the freezer notices, "Prep tonight" and "Tomorrow"; next week's ingredient swaps are not read by the freezer notices. The cross-week path is unit tested only: Sim has no plan for the following week.

## State at the end of 2026-12-01 (about 23:30 Eastern)

**Local commits not pushed** (run `git log origin/main..main`): the docs commits, and "plan calories follow the week's swaps". That last one passes the unit tests but was **never checked in a browser**: check it on the Sim family (a swap on a planned recipe should change the meal's kcal on the Plan page and on Today, and what a log of it records) before pushing. `main` deploys on push.

**Deployments:** the daily limit was reached (L-087). The live site is at `7d2d8f4`. `0152d70` (ml for liquids) is pushed but not deployed. After the limit resets, one push deploys everything.

**Database outage:** at about 23:05 the Supabase project stopped answering (db, rest and auth unhealthy; sign-in showed Cloudflare 521) while the provider's status page was green. Stacy asked for a restart; `POST /v1/projects/<ref>/restart` brought it back at 23:23 and her row counts matched. Cause not found (not disk: 28 MB; connections afterwards 14 of 60). It followed a very heavy evening on the free tier, including many Playwright runs against the same database. If it recurs, tell Greg: it would point at the instance being too small.

**Also local, not pushed:** "Prep the night before" (migration 084 `recipes.prep_ahead`, applied; a toggle on the recipe page; `PrepAhead.tsx` and `src/utils/prepAhead.ts` on Today: tomorrow's marked recipes as "Prep tonight", the day after's as "can be prepped in the same go"). Checked on Sim in the browser. Recipes with "overnight" in the name start marked.

**Asked for, not done:**
- A "plan: 1.5 servings" note on a logged planned meal (Stacy said "sure").
- A plan for the mixed slot (Fri lunch: one person leftovers, the other a quick meal). She asked for a plan first, not a build.
- Her question "is this ok?" about freezer notices and Tomorrow not seeing next week's plan on the last two days of a week: not answered. Recommended answer: fix it by also reading the next plan's first two days.
- Cook mode: she wants to look at it "tomorrow or the next day"; she has not said what is broken.

## 2026-12-01, late evening (on `main`; migrations through 083 applied)

**NOT LIVE:** commit `0152d70` (a liquid's serving reads in ml) and anything after it. Vercel answered "Deployment rate limited — retry in 24 hours" (the free plan's 100 deployments a day; L-087). Nothing retries by itself: the next push after the limit resets deploys the head. Live as of this note: everything up to `7d2d8f4`.

- **Close the day** (`src/components/plan/CloseDay.tsx`, `src/utils/closeDay.ts`, migrations 082 and 083 `day_closings` with `taken` jsonb): a band at the foot of Today. One list to confirm: ready meals and snacks on the plan (a serving per scheduled eater), the ingredients of meals cooked from a recipe (times the cook scale, through the week's swaps), food logged by hand that matches the inventory, and items added by hand ("used, not logged"). A second closing of the same day takes out only the difference. Jars with no weight are not listed.
- **Mark as cooked** (`MarkCooked.tsx`) on today's cooked meals: `useCookCompletion` with the plan's scale and the week's swaps; a spend_log with `source = 'cook'` and that `log_date` marks it cooked (Close the day then leaves it unticked).
- **Swaps** now also add an ingredient (migration 081, action `add`) and carry an amount (080). In the recipe card an amount is typed for the whole cook and stored per recipe (`cookScale` prop); the card flips between "as cooked" and "as written".
- **Today**: the children's log is always in view with who logged what (`ManagedMembersLog.tsx`); a notice when the journal open is not your own; logging a planned meal starts from that member's own portion (`eatersBySlotId[..].servings`); inventory foods show calories per serving in the food search.
- **Inventory**: sort by use-by date, name or newest. `getExpiryUrgency` uses the local date.

**Loose ends:** cook mode is reported broken by Stacy (symptom not yet described; untouched, as she asked). A slot holds one meal, so a lunch where one person eats leftovers and the other a quick meal shows only one (Fri lunch in her schedule). Freezer notices and "Tomorrow" do not look past the plan's last day. Swaps do not change a planned meal's calories or the budget. `generate-plan` lines ~518 and ~818 still take today from UTC.

## LIVE 2026-12-01, evening (all on `main`; migrations through 080 applied)

Stacy worked in the owner's session all evening. Everything below is pushed and confirmed in the live bundle.

**Type check:** use `npx tsc --noEmit -p tsconfig.app.json`. `-p .` checks nothing (L-085).
**Today's date:** client code uses `localToday()` from `src/utils/localDate.ts`, never `toISOString()` (L-086).

- **Ingredient swaps (migration 079, `plan_ingredient_swaps`)**: a change to one ingredient of a recipe for one week's plan, keyed by plan + recipe + ingredient name (not by day and meal). `src/utils/ingredientSwaps.ts` (`applyIngredientSwaps`, `swapFor`), `src/hooks/useIngredientSwaps.ts`. Set from the recipe card on the Plan page (`RecipePeek`, "change" on an ingredient) and from the "taken off the list" alert in `IssuesPanel` ("Using something else", "Leaving it out"). The grocery list applies them to `recipeIngredientsMap` before aggregating; `missingIngredients` skips a recipe with a swap; `ThawNotices` reads through them. **Not built:** the same controls in cook mode (Stacy said cook mode is broken and to leave it for another day; what is broken is not known), household "always use X for Y" rules (Stacy, 2026-12-01: dropped until it becomes a noticeable need; do not build unasked), nutrition and cost of a planned meal following a swap (plan cells, budget strip and the planner still read the recipe as written).
- **Grocery list**: `grocery_items.for_recipes` (migration 078) says which recipes an item is for (`ingredientSources`). Regenerate also removes checked hand-added items. "Clear list" removes all items and charge lines and resets `fees_logged_at`. `subtractInventory` matches a food under another wording via `stockName()` (large egg = Eggs, Medium; whole milk = 3.25% Homogenized Milk) and treats a counted item with no weight as covering a weight need; when the recipes ask by count, counts are compared.
- **Today page**: day headings name the day shown; "Or cook" links for the day's other cooked meals; `ThawNotices` (frozen meat and fish for meals up to two days ahead, `src/utils/thaw.ts`); a "Tomorrow" section once the dinner cut-off hour has passed.
- **Plan page**: "Lock the week" (`useLockWeek`); a house food on the plan has "view nutrition" (`HouseFoodNutrition`); the planner's leftovers follow a cooked meal changed by hand (`plannerLeftoversOf`); `Add to plan` starts on the meal last opened from the plan (`src/utils/lastPlanSlot.ts`).
- **Recipes**: "Save and add to plan" on suggested changes; a recipe with no steps has them written when first opened (no more endless "Preparing steps"); food search lists inventory foods that have nutrition first, and says calories are per 100 g.
- **Inventory**: filters fixed (`SPECIFIC_BEFORE_FOODS` in `groceryGeneration.ts`), plus "Just added" and "No nutrition". Stacy's household: ~60 spices added from photos, nutrition filled for nearly every item (label values where she gave a link, otherwise standard reference values marked `estimate`). Notes on what was read where: `C:\Claude\nourishplan-backups\store-prices\purchases-2026-09-to-12.md`.

A swap can carry its own amount (migration 080: `with_amount`, `with_unit` g/ml/each, `with_grams`), set in the recipe card. Meal names on Today open the same card. Stacy's two versions made that day were turned into swaps on the originals at her request and the version recipes soft-deleted.

**Was open with Stacy, now settled as above:** two recipe versions made today ("Classic Scrambled Eggs with Toast (with sliced sourdough bistro bread)", "Overnight Oats with Berries (with mixed berries and cinnamon)") could be turned into swaps on the originals; not done, because a swap lasts one week until "always" rules exist. Ideas log still open: editing categories, Ledger integration (Greg's call), converting those versions.

## LIVE 2026-12-01, later (all on `main`; migrations through 077 applied)

- **The List:** fees, tax and discounts are lines with a store each (`grocery_list_charges`, `ListCharges.tsx`); by store, a section's subtotal includes its lines. "Add from a screenshot" keeps the product's exact title, a plain name for recipes, a brand, and the size of one piece with its unit (g/ml). Saved prices carry `brand` and `unit_size_unit`; products are shown and added by their store title (`productTitle`). 36 of the household's ~56 saved products have confirmed store titles; the rest wait on a store look-up (list in the conversation of this date).
- **Plan page budget strip:** Remaining takes off what the list has spoken for (own unticked items plus charges).
- **Inventory:** search across all three places; opens on Pantry; an Opened tick box; units with a size of one (`unit_size`, `unit_size_unit`), used ahead of a saved price's figure; a Store field beside the price when adding.
- **Generate:** leaves days gone by alone, and today's meals past a per-household hour (`households.meal_cutoff_hours`, set on the Household page; the client sends `today` and `localHour`). Only snack recipes go in Snacks; inventory items marked as snacks are offered there. Dessert and Side recipes are not planned as meals.
- **Leftovers rule:** a Cook meal can feed two later meals when the extra portions are no more than its own eaters; Batch unchanged (`_shared/eatSlotFill.ts`).
- **Freezer servings:** Batch meals make extra servings (`households.batch_freezer_portions`, null = one per person; `meal_plan_slots.freezer_portions`, editable per meal); after cooking they can go into the freezer as a ready meal.
- **"Also making"** (`plan_extras`, `AlsoMaking.tsx`): cooking that is not a meal, in batches; a "+ make" link beside "schedule"; bought for until ticked Made; never touched by Generate; survives deleting the week (migration 075 triggers).
- **"+" on a meal** (`slot_sides.recipe_id`, `SideEditor.tsx`): add a recipe (sides and desserts listed first) or a typed item to any planned meal; counted in nutrition; a recipe is bought for.
- **Recipes:** Dessert and Side types (`RECIPE_TYPES`); a `description` on recipes saved from drafts; Discover gives a requested dish as a mix of plain and creative versions; a recipe helper chat (`recipe-chat`, `RecipeHelperPanel.tsx`, `recipe_chat_messages`, 40 messages a day) that drafts recipes from the inventory and saves chosen ones through `recipe-supply` commit.
- **The household's schedule** was reset by request on this date (Mon-Sun week; Sunday dinner is the one Batch night). Its week starts on Monday: see L-082.
- **Not verified end to end:** the household's own week through Generate (leftover placement, the Friday lunch split, freezer servings on Sunday); a checkout with fees, tax and discounts; the freezer offer after cooking; inventory snacks filling a Snacks slot on real data.
- **Open:** Monday lunch has no source inside the week (Sunday's dinner is last week's plan); additions to a meal are deleted with the week and stay on the slot when its meal is swapped; a saved draft can be saved twice after a page reload; editing categories (declined for now); Ledger integration (waiting on the owner).

## LIVE 2026-12-01 (all on `main`; migrations through 064 applied)

- **Prices:** in-store prices are preferred over delivery-app ones (`_shared/pricePreference.ts`); a store named on a list item overrides.
- **Home:** `/` goes to Today; the Welcome page is gone (guide link at the bottom of Today).
- **Plan chat:** `plan-chat` function + `PlanChatPanel` (40 messages a day, stored in `plan_chat_messages`).
- **Recipes:** "Add to plan" on a recipe; ticked suggestions can be saved as a new recipe.
- **The List:** "Don't save this to my foods" (note part `one-off`); removals and edits show at once; a fees-and-tip line (`grocery_lists.fees_amount/fees_label`, logged as spend once at checkout via `fees_logged_at`); Group by store with subtotals; a **Pharmacy** category (non-food like Household: `isNonFoodCategory`); "Add from a screenshot" (`read-cart-screenshot` function + `ScreenshotImport.tsx`, review before adding).
- **Generate:** on a week already under way it plans from today on and leaves earlier days as they are (the client sends its local date as `today`).
- **Data:** the household's Dec 1 Superstore and Costco-on-Instacart carts were entered on the list with saved prices (store name "Costco Instacart").
- Not yet done: in-store Costco prices beside the Instacart ones after an in-person trip; editing categories (declined for now); Ledger integration (waiting on the owner).

## LIVE as of 2026-11-30 23:30 UTC (deployed with `npx vercel deploy --prod --yes` from `main`)

The Vercel free plan allows 100 deployments a day and that day's pushes used them all (L-080); for about two hours the site sat one commit behind while the database and planner were ahead. It cleared the same evening. **Push in batches, and check the live bundle before saying "live".**

Built that afternoon and evening, all live, all from the user's requests in the session:

- **Grocery list ("The List") as a running list.** Typing an item offers the household's saved foods (store, product, pack, price; one product saved under several names shows once; inventory items are not offered). Picking one adds its pack, price and store, so the receipt total counts it. Own items have a Store field, a "This is a sale price" tick (counts on the list, leaves the saved price alone) and a line saying whether the item is complete or what is still needed (`src/utils/savedFood.ts`). A complete food or household item is remembered as a saved price (`useSavePurchasedFoodPrice`, `useSaveHouseholdItemPrice`); a food bought by count needs the weight of one. Last week's unticked own items can be brought over (`CarryOverItems`). Regenerating keeps own items.
- **Household category** for non-food (dish soap): in the budget, never offered to the planner as food, not put in the inventory at checkout. Eggs are filed under Dairy; snack names under Snacks.
- **Saved prices carry their pack** (`food_prices.pack_size`, `pack_price`, `pack_count`; migrations 058, 059), filled in for 103 of the real household's 104 prices from each price's recorded product. Costco eggs corrected to 30 ct at the user's word; Superstore medium eggs (30 ct, $9.18, catalogue price) added from her account. See the memory note on the receipts workflow.
- **Snacks are not for cooking** (`inventory_items.eat_as_is`, migration 060): a button and badge on the inventory row; marked items are left out of the planner's inventory, expiring and use-up lists and out of a recipe's suggested changes; Snacks on the list get the mark at checkout. Six snacks were marked directly in the real household and sandbox at her request.
- **Counted inventory items** (30 eggs) are deducted when cooking and count as stock on the grocery list when a saved price gives the weight of one (`itemGrams`, `gramsEachFromPrices`). Verified by tests only.
- **"Add a side?" under a ready meal** (`slot_sides`, migration 061; `SideEditor`; `estimate-meal-nutrition` takes `kind: 'side'`): one serving counts for everyone eating that meal; not added to the grocery list. Checked on Sim.
- **Recipes page: search, filters, sorting** (`recipeFilters.ts`, `RecipeFilterBar`, `useRecipeFacts`): search covers names, notes and ingredients; chips for meal, favourites, 25 g+ protein, freezer-friendly; sort by name, newest, protein, calories; rows show calories, protein and rating. Checked on Sim (34 recipes, "chicken" finds 7).
- **Plan page:** a meal says when the chosen person is away for it; small initial circles show who is eating each meal; a child's day schedule offers only Home or Away; the meal-out entry appears only on days the person's schedule marks them away.

Known limits she has been told about: a ready meal that is also an ingredient (canned soup) has to be one or the other, and she chose to leave soup as a pantry item; the planner does not read meals out or sides; "use this up" and the snack mark have not been through a real Generate on a big household; counted items with no saved weight per item are still skipped.

**Not started:** the chat on the Plan page.

## LIVE since 2026-11-30 19:23 UTC: everything that was on `next` (user said "yes let's do it")

`main` and `next` are both at `20d43db`. Restore point taken first: tag `backup-2026-11-30-golive` (`6be270d`), previous deployment `nourishplan-eyposte0l-gokuzmas-projects.vercel.app`, dump `C:\Claude\nourishplan-backups\2026-11-30-golive` (35 tables, 10,784 rows; the `verify` step was refused with 429 by the Management API twice, retry it). Pushing `main` rebuilds the live site by itself; `vercel deploy --prod` was not needed. Live functions deployed from a `main` worktree: `generate-plan`, `compute-batch-prep`, `generate-cook-sequence`. No empty locked slots needed unlocking (0 rows). Live planner smoke test on the claude-test household: `done` in 14 s.

- **The planner was down on the live site that day (L-079):** `claude-sonnet-4-5` was retired on 2026-11-30 and every Generate for three or more people, or with restrictions, ended "timeout" in about 20 s. Fixed with `claude-sonnet-5-5` (extended thinking off via `between_tools`), `_shared/claudeModels.ts`, replies read by block type, and `_debug_assignFailure` in the run snapshot. `claude-haiku-4-5` is still served and still used by 14 functions; nobody has checked its retirement date. The first run with the new model on the test household took 89 s with 5 passes, the second 14 s with 2: watch for "partial" runs on big households. Not yet run on Sim (its 10 runs for the day were used; free again after 03:14 UTC on 2026-12-01).
- **Cheaper swaps are opt-in:** the user decided none of her saved recipes should be swapped for cheaper ones by itself (the planner only ever places saved recipes). The thrift pass runs only with "Look for cheaper swaps" ticked at Generate (`cheaperSwaps`), and never swaps out a favourite (cooked before, average rating 4+; `keepingRecipes`). The over-budget fit is unchanged and may still replace a favourite. Lock a slot to pin a meal: locked slots are never among the slots either pass can change.
- **Also in that go-live:** "Check for update" in Settings plus a check whenever the app returns to the foreground (`src/lib/appUpdate.ts`; tested on a production build: a newer build was found and loaded), build time shown (`__APP_BUILT_AT__`); "E" under the day's energy ring.
- **Workflow change, 2026-11-30:** the user said "we can just go straight to the main site with things going forward". Work on `main` and deploy it; `next` and `generate-plan-next` are no longer the place for new work (see `docs/preview.md` for how they were used).
- **Built after the first go-live and LIVE since the second one the same day:**
  1. **Estimates everywhere.** `computeRecipeCostWithEstimates` (`src/utils/cost.ts`) costs unpriced ingredients at the typical price, water free. Recipe page: "$2.75/serving · about $0.13 of it is an estimate (1 of 8 ingredients have no price)". Cook: the spend includes the estimate and `is_partial` marks it. "Spent" shows "includes estimates" while cooked spend counts towards the total. Spend rows written before this stay as they were. `computeRecipeCostPerServing` is untouched (the planner uses it).
  2. **Admins can set another adult's diet, with a notice.** Migration 052 (applied, on `main` too): `member_notices` plus a trigger on `dietary_restrictions` and `wont_eat_entries` that writes a notice when someone else changes an adult's rows. The trigger is live now; the banner (`MemberNotices` in `AppShell`) and the Household page change (`showPreferences` for admins) are on `next` only, so notices can pile up unseen until go-live. Probed on the test household: the changed adult sees one notice, the person who made the change sees none, nobody can write one by hand.
  3. **"Cheaper only"** on a meal's alternatives, with cost per serving on each (`SwapSuggestions`).
  4. **"Suggest changes" on a recipe** (`RecipeSuggestions`, new function `suggest-recipe-changes`, deployed; uses the small model): "Use what we have" and "Make it cheaper". Advice only. The page decides what is "in the house" by exact name or id, so a near match (recipe says "Tomatoes", inventory says "tomato (diced)") is treated as missing and offered as a swap. No rate limit on this function.
  5. The saved food prices list in Settings starts closed. Cucumber prices in the real household and sandbox were re-based on 300 g each at her word ($0.43 per 100 g).
  6. **Pregnancy food rules are per person and editable** (asked 2026-11-30: "I'm not cutting out deli meats", then "it should be attached to the person"). `PREGNANCY_CATEGORIES` in `_shared/pregnancySafety.ts` (deli, raw, mercury, dairy, sprouts, liver, alcohol), each with the model's rule text and the hard-screened words. `nutrition_targets.pregnancy_allowed` (migration 054, applied; 053's household column was dropped unused) holds the keys a person has switched off; the switches are on the person's profile form while they are marked pregnant and save at once. The planner and the alternatives list use `pregnancyAllowedFor`: a rule is off for the shared plan only when every currently pregnant person has it off. Deli meats were never in the hard word list, only in the model's instruction. Checked in the browser on Sim (tick saved and survived a reload; Sim row put back). The preview planner has it; the live planner does not until go-live.
  7. **A hand-planned meal with an avoided food is warned about** (`usePlanViolations`, `pregnancyUnsafeMatch`): "Pork Chops with Creamy Mushroom Sauce on Sat Dinner has wine, which <name>'s pregnancy rules avoid", in the issues panel and the meal's warning count; nothing is blocked. Only the word-matched rules can warn (raw dishes, mercury fish, liver, alcohol); deli meats, soft cheeses and sprouts cannot.
- **Built straight on `main` and live (2026-11-30, from her three in-app ideas, agreed order 3, 2, 1, then the chat):**
  - **"Use this up" on an inventory item** (`inventory_items.use_up`, migration 055; button and badge on the inventory row). The planner sends marked items with the expiring ones whichever way the week leans, and recipes that use one are always candidates (`useUpMarked`, `useUpCandidatesAdded` in the run snapshot). Matching is by whole-word name (`recipesUsingListed`), so a long branded name may match nothing. Not yet seen in a real Generate.
  - **Meals eaten out** (`away_meals`, migration 056; `AwayMealEditor` under a day on the phone layout, shown only when the picked person's schedule marks them away for a meal that day and offering only those meals (her correction; `awaySlotsByMember` from `useNutritionGaps`); new function `estimate-meal-nutrition`). One entry is for one person at one meal: it counts towards their day and week as described (`fixed` meals in `planWeek`), that person is taken off the home meal for that slot (`weekPortions`), and the grocery list buys less. The planner (Generate) does not read away meals yet, and the wide grid has no editor. Checked on Sim: a 500 kcal dinner out replaced the home dinner in the day total.
  - **"Boost protein"** as a third "Suggest changes" option on a recipe (additions such as beans or chicken, from the inventory first). The rest of that idea (suggesting it from the plan's below-target warning, and looking across the day's other meals) is not built; it is meant to be part of the chat.
- **Next, agreed:** a chat on the Plan page ("Talk it through"): a panel over the week that sees the plan, proposes specific changes with Accept buttons, uses the same safety screens, and has its own daily limit. Not started.
- **Still open:** run a Generate on Sim with the new model (its daily runs were used up); the small model's retirement date; "have some but not enough" gives no missing-ingredient warning.

## What went live on 2026-11-30 (built on `next` that day): open slots, leftovers you choose, shopping list counts as stock

Asked for by Stacy (a household member, working in this session). She has not tried it yet: **do not merge until she says so.** How the branch and its preview work, and the rules while on it: `docs/preview.md` (never `vercel deploy --prod` or deploy `generate-plan` from a `next` checkout).

- **Live already (main, no visible change):** migration 048 (`meal_plan_slots.is_placeholder`, `leftover_of_day`, `leftover_of_slot`, and a trigger that keeps a linked slot on its source's meal); assign, clear and templates reset those columns; the planner never writes a locked slot (`dropLockedAssignments`, L-074); removing a meal unlocks its slot. The 3 stray locked-empty slots that existed were unlocked by hand (2026-11-30).
- **The working copy is left on `next`.** The usual "push main and deploy" does not apply there (see the memory note and `docs/preview.md`).
- **On `next`:**
  - **Decide on the day** (picker option): slot is locked with `is_placeholder`, no meal. Buys nothing, not counted in nutrition, card shows the slot's share of each eater's targets (`mealTargets`).
  - **Leftovers from an earlier meal** (picker option): slot is locked with a link to the source slot's position. Lunch and dinner carry each other, breakfast and snacks only their own kind, up to 3 days back, same week only. The source is cooked and bought for both tables (read at display/list time by `weekPortions`, not stored in `extra_portions`); the linked slot follows the source's meal through the trigger, and can be linked before the source is chosen.
  - **Count my shopping list** (ticked by default in the pre-generate dialog): unticked hand-added grocery items of the planned week's list (and the week before, only when the planned week has not started) are sent to the model with the pantry names, and recipes that use one are put among the candidates in code (`recipesUsingListed`: items take turns, at most 8 recipes in all, best-rated first, same safety screens). An entry reaches the model only as a short food name (`plannableListName`: 40 characters, 5 words; a sentence is left out). On "New recipes" the list is not counted and the tick box is greyed out, the same as the pantry: Stacy's intent is "just so it knows it's going to be in the inventory, so the slider should apply the same way". The candidate top-up is the one way the list is treated more strongly than inventory; drop it if she wants exact parity. The run records `shoppingListCounted` and `shoppingListUsed`, and the Plan page shows "From your shopping list, this week uses: eggs (7 meals)". **They stay in the budget**: Stacy confirmed both halves on 2026-11-30 ("those need to be considered for the budget", "I would still like the shopping list accounted for in the recipe recommendations"). Do not make them free stock. Items can now be added on the Grocery page before a list exists.
  - **Planner:** hand-linked leftovers are costed at the source and the source is planned as a batch meal. A meal that already feeds a later meal cannot itself be made leftovers (no chains).
- **Verified on Sim Family through a local dev server on `next` with the preview planner** (week 2026-11-29): leftover lunch shows "Leftovers · Mon dinner", source shows "Also Tue lunch" and Make ×0.7 → ×1.7; changing the source's recipe moved the lunch with it; open slot showed per-person targets and the card note; planner run 2: `done`, 2 passes, 67 s, both held slots kept, a lunch linked to an empty Wednesday dinner picked up the dinner the planner chose, `shoppingListCounted: ["eggs"]`; regenerated list total $17.88 = planner estimate $17.88. Live site loaded the same week with no errors (it shows the open slot as empty and does not add the linked portions to the source).
- **Later the same day:** run 3 on the preview planner with "ginger" and "eggs" on the list: `partial`, 3 passes, 115 s, held slots kept, `shoppingListUsed: ginger 2 meals, eggs 7 meals`, note shown on the Plan page. The Today page with an open dinner showed the lunch as "Tonight"; fixed and re-checked ("Tonight · DINNER · Decide on the day", no cook link). The Vercel-built preview was fetched with `vercel curl` as the owner: its bundle has the new features and calls `generate-plan-next`, and `nourishplan-next.gregok.ca` points at it.
- **Run 4, 15 food items plus one sentence on the list:** `done`, 3 passes, 81 s, held slots kept, 15 counted (the sentence was left out), `shoppingListCandidatesAdded: 0` (Sim's cookbook is small enough that every matching recipe was already a candidate), 14 of the 15 used by planned meals.
- **Not verified:** the candidate top-up adding anything in a live run (unit tests only; it added 0 on Sim), and that counting the list changes which recipes the model picks; the preview address in a signed-in browser; cross-week leftovers (not supported).
- **Preview access is unsettled.** `https://nourishplan-next.gregok.ca` follows the `next` branch but redirects to the Vercel login (L-075). Options put to the user: sign in to Vercel in the browser, the account owner opens previews, or try it on this computer with the dev server.
- **Fixture:** Sim Family week 2026-11-29 now has Tue lunch ← Mon dinner, Thu lunch ← Wed dinner and Wed snacks left open; Mon dinner is locked (it was left open and then given a recipe again during a test); 6 planner runs in the 24 h to 17:06Z on 2026-11-30. Test grocery items were removed. claude-test is as it was.
- **Live planner on a week with held slots** (checked on Sim after the guard went live: `done`, 65 s): it keeps open and linked slots, and a linked slot follows a source it re-plans. It does not know about the links otherwise: it counts a linked slot as a full cooked meal in its cost estimate and does not size the source for it.
- **Live grocery list and "Make ×N" follow leftover links** (ported to `main` 2026-11-30, checked on the live site: Mon dinner Make ×1.8 with Tue lunch linked to it). The live site still shows no "Also Tue lunch" label and shows an open slot as an empty one.
- **Known limits:** a hand-added item with no amount has no price, so it reaches the budget only through the recipes that use it (the generated row); the list then shows her own "eggs" beside the generated egg row; a linked slot that is unlocked by hand and then re-planned by the live planner keeps a stale link (the `next` planner clears it); a link is per week (no "every week" setting; the schedule's Eat status is the recurring way); list shows the user's own "eggs" beside any generated egg row; `leftover_for` is not shown on the Today page.

### The budget: where its figures come from (Stacy asked 2026-11-30 and wants to revisit it)

- **Amount:** `households.weekly_budget`, typed on the Plan page or in the Generate dialog.
- **Quantities:** the planned recipes at each person's portion, less what Inventory holds.
- **Prices, in this order:** the household's own saved price for that food (`food_prices`, written when a price is entered on a recipe ingredient or when purchased items are added to Inventory); else the Statistics Canada Ontario monthly average (`reference_food_prices`, 246 foods, refreshed by the `nourishplan-price-sync` cron every Monday, data month 2026-09 as of 2026-11-30); else **no price, counted as $0**.
- **Measured on Sim's week** with `npx vite-node scripts/price-coverage.ts -- <email> <password> [--names]`: 28% of ingredient lines priced from the household's own prices, 45% from Statistics Canada, **27% unpriced** (25% by weight; turkey breast, broths, tortillas, yogurt, canned tuna among them). So the estimate understates. Her own household has not been measured (L-062); the script signs in as a member, so she can run it or give the go-ahead.
- **"Spent"** on the Plan page is not receipts: it is the grocery trips recorded with "Add purchased to inventory" when there are any, else the cost of what was cooked and logged.
- **Own list items (on `next`):** a hand-added item's cost counts towards the budget: the planner takes it out before planning meals and the estimate includes it (`budget.ownItems`). Leaving the cost blank with an amount in g, kg, ml or L estimates it. Checked on Sim: estimate $25.18 = list total $25.18 with $11.00 of own items. A count ("12 eggs") is not estimated, and an own item the plan also uses is counted twice (her row and the generated row).

### Store prices from the household's own accounts (2026-11-30, with Stacy's go-ahead)

- Stacy opened their Superstore account, Costco on Instacart and (later) their Costco account in Chrome and asked for prices to be read from past orders and saved to **the real household** (`b7322b95-...`). This is the one household whose recipes and prices may be read for this purpose; L-062 still applies to everything else.
- **How it is read:** in her own Chrome through the Claude in Chrome tools, as a person would. Superstore: Account → My Orders → an order lists name, quantity and amount paid; each item's Quick View gives pack size and the current shelf price per kg / 100 g (about 5 s a product). Instacart: order → "Your items" lists name and price; the product page gives size, but element refs disappear after going back, so it is slow and unreliable there. No store API, no bot-check workarounds; never click "Add to cart", "Reorder" or "Add all items to cart".
- **Done:** Superstore orders of the last three months (Nov 18, Nov 5, Oct 20, Oct 19, Oct 3, Sep 28, Sep 2) and part of two Costco orders. 70 rows saved to `food_prices` (store `Superstore` or `Costco`, `food_id = 'name:<ingredient name>'`), one row for each recipe ingredient name a product covers, at the regular shelf price. A few are from an assumed weight (English cucumber 400 g, lemon 120 g, 3 garlic bulbs 150 g). Record of every row and its source: `C:\Claude
ourishplan-backups\store-prices\saved-to-household-2026-11-30.json`. Undo: delete that household's `food_prices` rows with those stores created on 2026-11-30.
- **Effect on their week of 2026-11-30:** 51 of 261 ingredient lines now use their own store prices (17% by weight), from 0.
- **Later the same day:** Stacy said to drop Instacart and use the Costco account. costco.ca → Orders & Purchases → Warehouse lists receipts (six in three months); a receipt gives item number, short name and price paid, **no pack size**. Milk, butter and marble cheddar were re-priced from the receipts (lower than Instacart); other Costco items need a size from her before they can be priced. Then 14 staples were read from the **Superstore catalogue search** at her store (`/en/search?search-bar=<item>`: each tile shows price, size and price per 100 g; read the first row with a zoom). Catalogue rows say so in their note.
- **Now saved:** 99 rows (91 Superstore, 8 Costco), every one with `source_note` and `source_date` (migration 049, live). Their week of 2026-11-30: 104 of 261 ingredient lines priced from their own stores, 49% by weight.
- **Shown in the app (on `next`):** each generated grocery row has a line saying where its price comes from (`priceSource`): the store and product it was read from, or "Statistics Canada average for Ontario (Sep 2026), not a store price", or "No price known. Counted as $0 in the budget."
- **Not done:** Costco items without a known size (eggs, ketchup, cornstarch, shredded cheddar, lean ground beef), anything older than three months, a real stock check (search tiles list what can be ordered for pickup today; nothing read was marked out of stock, but that was not checked item by item), the price source on recipe pages.

### Also on `next` from this session

- Desktop week grid now runs days down and meals across, with columns that cannot grow past the page (it used to run 1,730 px wide in a 1,269 px space). Stacy's suggestion.
- "View recipe" on a planned meal (phone slot menu, desktop cell) opens a card over the plan with ingredients, amounts, per-serving macros and steps; "Open full recipe" goes to the recipe page.

### Sandbox household, week start, and what is queued (2026-11-30, later)

- **Sandbox:** `sandbox-family@nourishplan.test` is a copy of the real household (`docs/sandbox.md`, `scripts/copy-household.mjs`), signed in on the local test copy for Stacy. Sim Family is left alone as the fixture.
- **Custom plan start dates were broken (L-076):** the household's week of 2026-11-30 was started on a Monday while `week_start_day` was Sunday, so after a reload the Plan page asked to start the week again and Grocery/Today saw no plan. On `next` the pages now look up the plan covering the date (`usePlanWeekStart`, `fetchPlanWeekStart`) and the Household page has a "Week starts" picker. **Not on `main` yet.** The real household and its sandbox were set to start on Monday at Stacy's request, which makes their current week visible on the live site.
- **Also on `next`:** the repeat notice offers up to three screened replacements (`SwapSuggestions`, `swapCandidates`); Costco prices were completed using Instacart for pack sizes (104 saved prices, 52% of the week by weight).
- **Built on `next` since (2026-11-30, evening):**
  1. **Budget.** Unpriced food is costed at the lower quartile of the Statistics Canada prices ($0.44/100 g; against 106 known-price lines the quartile was within 7%, the median 40% over), water and ice free, from one shared function (`typicalCostPer100g`, `fallbackCostPer100g`) used by the planner and the grocery list (`estimateItemCost`). The run records `guessedToBuy`. Thrift pass: up to 4 swaps saving at least $1.50 each, run last, refusing swaps that worsen a protein shortfall, skipped on "New recipes" (`thriftSwaps`, `thriftSaved`). Sim run: `done`, 54 s, 4 thrift swaps saving $18.21, estimate $11.24 of which $7.58 guessed, list total $11.24. Repeat notices went from 3 to 4 in that run; favourites are not exempt from thrift. Still $0 elsewhere: "Spent", cook cost and the recipe-page cost.
  2. **Grocery list.** Each row has a one-tap remove. A generated row is kept as `notes = 'removed'` and listed under "Taken off the list" with Put back. The Plan page warns on the meal (issues panel, opened automatically, plus the meal's warning count) when a removed food is needed by a planned meal and nothing of it is in inventory: "We have it" adds the plan's amount to inventory, "Put it back" restores the row, "Dismiss" settles it (`missingIngredients.ts`, `useMissingIngredients`). A food partly in stock gives no warning. Regenerating the list rebuilds the rows and forgets removals.
  3. **The cards follow the person picked under "Targets for":** their portion, what it gives them, and the day total (it used to be the signed-in user's portion and one serving's calories whoever was picked).
  4. Sandbox people are labelled "(sandbox)".
- **Managed profiles now belong to the household (live, 2026-11-30, with the user's explicit OK: "Admins should have the same access to the household"):** migration 050 replaced the `managed_by = auth.uid()` rule on `member_profiles` (every household member can read its profiles; the creator or any admin can change or remove one; inserts must be in the creator's household), and `useMemberProfiles` lists by household. On `main` and `next`. Probed as four signed-in users: nobody sees another household's profiles; the admin who did not create a profile can now change it. The duplicate child profile in the real household was removed by the household itself; one child profile remains there and in the sandbox.
- **Admins act for the household (live, migration 051, 2026-11-30):** she repeated "Admins should have the same access to the household", so every access rule was read. Only three were creator-only: adding dietary restrictions, won't-eat entries and recipe ratings worked only for yourself or a profile you created. An admin can now add them for anyone in their own household (schedules already allowed it). Probed: the other admin is allowed, an outsider is refused both ways, nothing was left behind. Everything else was already household-wide or creator-or-admin. Left personal on purpose: push subscriptions, own login profile, private food logs (admins already read them).
  - **Not changed, needs her answer:** the Household page lets an admin open another adult's schedule but not their diet or won't-eat list. `tests/settings.test.tsx` asserts that ("admin can set their schedule only"), so it was a deliberate choice; the database no longer stands in the way. One line in `ProfilesSection.tsx` (`showPreferences`) plus that test.
  - A non-admin member now sees every child profile and its diet editor, but can only add a first restriction or won't-eat entry for a profile they created. No such member exists in the households today.
- **Also built on `next` at the end of 2026-11-30:**
  - **"Suggest alternative"** on a planned meal (phone slot menu) now opens two or three screened replacements for that one slot (`SwapSuggestions` with `slotId`). It used to call the planner, which ignored `singleSlot` and regenerated the whole week, using up a run. `useSuggestAlternative` is deleted. Offered on any planned meal, not only planner-filled ones. The desktop grid has no such item (it has Change and View recipe).
  - The wide grid's cells now show the picked person's portion too (`getSlotPortion`, `PlanCell` `portion`); they used to show one serving's calories only, whoever was picked. Logging a meal from the phone card prefills the picked person's portion, which is also who the log is saved for. "Suggest alternative" is not offered on a leftover slot. `tests/DayCard.focusMember.test.tsx` covers the portion line, the day total, the ring letters and the menu item; the swap dialog's `slotId` target and the cleared reason were checked in the browser and the database only.
  - Changing a meal by hand clears `generation_rationale` (it used to keep the planner's reason for the meal it had replaced).
  - The four small rings on a slot card carry a letter (E, P, C, F). Their fill is the picked person's portion of that meal against that person's daily target, so the energy ring is about the same for everyone and the others differ with each person's targets.
- **Answered 2026-11-30:** go live (done); cheaper swaps opt-in and never a favourite (done); estimates everywhere if marked (to build); diet for other adults with a notice (to build). The preview address still needs the Vercel login, which is the account owner's call.

### Asked for, not built
- **Several weeks at once / freezer stock-up** (for May and June, after the baby): asked as "eventually". The using-up side exists (freezer-friendly flag, ready meals in inventory fill Eat slots); missing is planning a cook-ahead batch and more than one week in a run.
- **Favour what they actually buy** (e.g. their sourdough multigrain bread in a typed "ham sandwich"): asked as "eventually". The order history read above is the raw material: a household list of usual products to hand to recipe creation and to map generic ingredients to.

- More control over individual slots: the picker now holds recipe, typed meal, open and leftovers. She was asked which other tweaks she cannot make today.
- Filling the plan in by hand (choose or discover recipes) and having the app balance servings and nutrition against the schedule. She said "not right now, maybe after all this". Portions already rebalance for whatever is on the plan; what is missing is a guided fill-in flow.

## Restore point 2026-11-30 (before the next round of big logic changes)

- Git tag `backup-2026-11-30` = commit `e4cebce`, pushed to GitHub. It holds the app, all edge functions and migrations through 047.
- Live Vercel deployment at that commit: `nourishplan-5l1bvl0mb-gokuzmas-projects.vercel.app` (`dpl_5dnNsn474uhQieHu7K28YRfvP6DW`).
- To revert the site: `npx vercel rollback nourishplan-5l1bvl0mb-gokuzmas-projects.vercel.app`, then redeploy any edge function changed since from a checkout of the tag.
- **Supabase keeps no backups** (no automatic backups, no point-in-time recovery). Migrations only go forward: a revert needs a new migration that undoes the change.
- Data dump taken with the user's go-ahead: `C:\Claude\nourishplan-backups\2026-11-30` (outside the repo; 35 tables, 7,563 rows; `verify` matched live on every table). Do not read its contents (L-062). How to dump, verify and load: `docs/backup.md`, `scripts/backup-db.mjs`.

## What shipped 2026-11-29, last (portions, typed meals, ideas and bugs log)

From the user after generating their first real week. Three asks, all shipped.

### 1. Portions: the "N members below nutrition target" warning

- **What the user saw:** "3 members are below nutrition targets" on a new plan; they later said all four nutrients were listed short on their own card. Their household cannot be read from here (L-062).
- **Cause:** the card counted one recipe serving of every meal for every person and flagged any of calories, protein, carbs or fat under 90%. The planner was sent the targets but no recipe macros.
- **Decision (the user's, 2026-11-29):** size each person's portion to their calorie target, make shopping buy for those portions, warn only on calories or protein, show carbs and fat as a balance.
- **Portion model** (`supabase/functions/_shared/planPortions.ts`, `planWeek`): one number of servings per person for every meal, sized so the meals the schedule has them eating add up to their calorie target. Kept between 0.5 and 2. A slot carries a share of the day (breakfast 25%, lunch 30%, dinner 35%, snacks 10%), so a week with only dinners planned, or a member away for lunches, does not inflate the portion. No calorie target means 1 serving. Calories are short only when the portion hits 2.
- **Card** (`NutritionGapCard`, `useNutritionGaps`): title "Portions for this week" with each person's portion and protein / carbs / fat against target; it becomes the amber "N members below nutrition target" only when calories or protein are under 90%. Phone slots show "You: 1.4 serv" from the same number.
- **Shopping** (`slotBuyScales`, `useGenerateGroceryList`): a meal buys servings-to-cook over the servings the recipe makes. This replaces the 2026-11-28 rule "a full table is the recipe as written" for every household. A recipe that serves 2 is bought about twice for four average portions; one that serves 12 is bought about a third.
- **"Make xN"** label on a slot when the recipe is not made once (`slotFillLabels`, `cook_scale`). Cook Mode gets the multiple in the URL (`&scale=`), shows it in the subtitle, and `useCookCompletion` deducts stock and logs spend at that multiple.
- **Planner** (`generate-plan`): `weekFor` costs the week with the same portions (locked meals included). Locked meals and candidate `buy_cost` use portions estimated from a typical week of the cookbook, before the week exists. After the budget fit, a protein fit (`_shared/proteinFit.ts`) swaps in richer meals of the same slot type while someone is short at their portion; it never takes the week over the budget. Rationale: "Swapped in for more protein — <old> left someone short". Snapshot gained `nutrition: { proteinSwaps, portions: [{ id, servings, protein, short }] }`. No prompt changed.
- **Verified live (Sim Family, week 2026-11-29, budget 220):**
  - Fixture first (L-063): sim-family's targets set to 2600 kcal / 140 g protein and Sim Partner given 2100 kcal / 150 g. On the old card that week read 71% calories and 78% protein for sim-family and 88% / 73% for Sim Partner, with all four members flagged: the user's case.
  - New card on the same week, before a new run: "1 member below nutrition target", Sim Partner protein 83%.
  - One planner run on the new code: 97 s, 28 of 28 filled, `nutrition.proteinSwaps: 3`, Sim Partner protein 0.91, nobody short. Portions in the snapshot 1.37 / 0.74 / 0.85 / 1.11, the same as `scripts/portion-replay.ts` gives from the client side.
  - `budget.estimatedToBuy: 22.61` (full ingredient cost 219.25, up from 143.77 under the old rule). The regenerated grocery list's to-buy total was $22.61, equal to the estimate.
  - Plan page after the run: "Portions for this week", no warning; phone shows "You: 1.4 serv" and "Make ×2".
- **Known limits:**
  - That run was `partial` with 3 passes. The status is set before the new passes run (a correction pass ran, as on the tight-budget run earlier today). The new adult targets may make the model report a violation; one run, cause not checked.
  - The protein pass was seen to work once, on one household. A cookbook with no richer recipes for a slot type leaves the warning up.
  - A calorie warning now means a portion hit the 2-serving cap, not that a meal is missing. Empty slots are not counted as a shortfall.
  - Extra portions (leftovers, packed meals) are counted at the household's average portion, not the portion of the person who eats them. A packed person's own portion does not count the meal they take along.
  - Recipe pages and Cook Mode steps still show amounts as written; Cook Mode only names the multiple in its subtitle.
  - Cook Mode gets the multiple only when opened from a Plan slot (phone layout; the desktop grid has no cook button) or from "Cook this" on the Today page. A session resumed from the session list, batch prep or the standalone picker deducts stock and logs spend once.
  - The budget fit and the protein fit have not fired together in a live run. The protein fit's cost cap has unit tests only.
  - Locked meals keep whatever `extra_portions` an earlier run gave them; the planner counts them without.
  - The Plan page reads per-serving values from the meal's snapshot row; the planner reads the recipe. A recipe edited after it was first planned can make the two differ slightly.
  - A meal that is not a recipe (old food-item meals) is still bought as feeding the whole household.
  - Carbs and fat are never flagged, however far off. Sim's cookbook gets about 35% of its calories from carbs against targets near 55%; the most carb-heavy week it can make reaches 81 to 87%.
  - `calcPortionSuggestions`, `calcRemainingCalories` and `hasMacroWarning` (`src/utils/portionSuggestions.ts`) are no longer called by app code, only by their tests; left in place (the types are still used).
- **The user's own week** does not change until they act: the card recalculates on reload, the shopping list changes on Regenerate List, and the protein pass runs on the next Generate Plan.

### 2. Typed meal in the picker

- `RecipePicker` in `PlanGrid.tsx`, `typedMealName` in `src/utils/recipePicker.ts`. Typing a name that is not a recipe shows Make "<Name>". It calls the existing `create-recipe-from-suggestion` with `mealTypes: [slot]`, then the normal recipe-to-slot path. No edge function changed. A reply with `warning` (ingredients not saved) counts as a failure and the empty recipe is deleted.
- Verified live (claude-test, phone width): "ham sandwich" became Ham Sandwich in Sunday Lunch in 6 s, 347 kcal, P 16 / C 31 / F 17. Test data removed afterwards.
- Limits: the recipe's serving count is the model's choice (a sandwich is often 1; with portions it is now bought once per portion, not once for the family). If the recipe list has not loaded yet, Make is offered for a name that already exists.

### 3. Ideas and bugs log

- Lightbulb button bottom right on every signed-in screen (`src/components/feedback/IdeasAndBugs.tsx`, mounted in `App.tsx`, so Cook Mode has it too). Notes go to `feedback_notes` (migration 047, insert-only; anon, forged email, forged user, other household, select, update and delete all return 42501). Read and close with `node scripts/feedback.mjs` (see `docs/feedback-log.md`).
- Verified live: a note saved from the phone layout, listed by the script, closed with `done`.
- Left out on purpose: screenshots and a dictation button (the Ledger app has both), and any in-app list of notes. The button sits under pop-ups (z-40) so it does not cover them.

- **Fixture:** Sim Family's adult targets changed as above (kids unchanged). Week 2026-11-29 regenerated once at budget 220 and its grocery list regenerated; 4 planner runs in the 24 h to 03:16Z on 2026-11-30. claude-test is as it was.
- **Suite:** 698 passing. Lessons L-071 to L-073.

## What shipped 2026-11-29, later (the week is fitted to the budget; cook cost race fixed)

- **Budget fit in code.** `supabase/functions/_shared/budgetFit.ts` `fitToBudget`, called in `generate-plan/index.ts` just before the Eat-slot fill. After the AI plans the week it estimates what must be bought after inventory (`weekMealsFor` + `buyCost`). While that is over the weekly budget it makes the single recipe swap that lowers the cost most: up to 12 swaps, candidates are the 6 cheapest safe recipes tagged for that slot type, a replacement is used at most twice a week. It stops when the week fits or nothing cheaper is left.
- **Never swapped:** locked meals, inventory-leftover placements, recipes the family asked for that week. A swapped slot's rationale reads "Swapped to fit the budget — <old recipe> cost more to buy".
- **Snapshot:** `budget` gained `swaps`; `_debug_violations` (first 5 model-reported violations) was added.
- **Plan page note** (`src/utils/planBudgetNote.ts`), under the Generate controls, e.g. "Estimated to buy this week: $20.41 of your $220 budget." plus "N meals were swapped for cheaper ones to fit." or, when still over, "..., over your $12 budget. No cheaper meals were left to swap in."
- **Verified live (Sim Family, week 2026-11-29, budget $12):**
  - Before (earlier code): $23.28 to buy, `partial`, 3 passes.
  - After: 59 s, `done`, 2 passes, 28 of 28 filled, `budget: { weekly: 12, swaps: 1, estimatedToBuy: 9.37, fullIngredientCost: 143.77, overBudget: false, lockedToBuy: 0 }`, `_debug_violations: []`.
  - Plan page (new bundle `index-D4iMxGvE.js`) showed exactly "Estimated to buy this week: $9.37 of your $12 budget. 1 meal was swapped for a cheaper one to fit." (12px, readable).
  - The one swap: Tue Dinner, Spaghetti Bolognese -> Crispy Baked Chicken Tenders with Dipping Sauces.
  - Regenerated grocery list: to-buy cost $9.37 (22 to-buy rows), equal to the planner's `estimatedToBuy`.
- **Cook cost race (separate fix, commit 14db138):** cooking before prices had loaded logged a $0 spend. `useCookCompletion` now waits for the price queries. This was also the cause of the intermittent CI failure emails. Lesson L-069.
- **Known limits:**
  - A swap keeps the slot's schedule status, so a batch or packed source may be swapped to a dish that reheats less well.
  - Quick slots can get a non-quick recipe (same as the other guardrails).
  - The pool is only recipes tagged for that slot type, so a thin cookbook can leave the week over budget.
  - Requested and locked meals are never swapped, so they can keep a week over budget.
  - Uses are counted over the slots being filled, so with a locked copy a recipe can appear three times.
  - The estimate treats unpriced ingredients as free and ignores inventory counted in "units".
  - The pre-swap cost is not recorded.
  - The note reflects the last generation, not later manual edits.
  - Only one tight-budget run was made.
- **Fixture:** Sim Family's latest plan for week 2026-11-29 was generated under a $12 test budget (budget since restored to 220), grocery list regenerated, 10 of 10 generations used in the 24 h to about 15:00Z.
- **Suite:** 670 passing. Lesson L-070.

## What shipped 2026-11-29 (budget counts what must be bought)

- **Budget counts only what must be bought.** `_shared/planBudget.ts` (`buildStock`, `buyCost`, `stockAfter`) and `generate-plan`: every candidate recipe sent to the model carries `buy_cost` (dollars to buy it as written after inventory). Prompt rule 13 and the verify prompt use it. The snapshot's `budget` is now `{ weekly, lockedToBuy, estimatedToBuy, fullIngredientCost, overBudget }`.
- **Locked meals count against the budget.** They claim inventory first; their cost to buy comes off the budget the model sees; candidates are costed against the stock left.
- **Shopping-list bug fix** (`subtractInventory` in `src/utils/groceryGeneration.ts`): stock was counted once per recipe line, so two lines naming the same food each saw all the stock and the list could under-buy. Each inventory item's grams are now claimed once (L-068).
- **Verified live (Sim Family, week 2026-11-29):**
  - Stock fix: same plan, old build $16.33 to buy (26 rows), new build $22.78 (29 rows). No food fell; three rose: ground beef 0 -> 625 g, parmesan 0 -> 8 g, snap peas 155 -> 175 g. The "have" figures moved by the same amounts (ground beef: have 1625 -> 1000 g, buy 0 -> 625 g, total need unchanged at 1625 g), which is the fix's signature: about 1000 g is in the house and the old build let every recipe line count all of it.
  - Budget 220 run: 60 s, `done`, 2 passes, 28 filled. `budget: { weekly: 220, overBudget: false, lockedToBuy: 0, estimatedToBuy: 20.41, fullIngredientCost: 147.15 }`. The regenerated grocery list's to-buy cost was $20.41, exactly the estimate.
  - Tight budget (12, about 60% of 20.41): 95 s, `partial`, 3 passes (a correction pass ran), 28 filled. `budget: { weekly: 12, overBudget: true, lockedToBuy: 0, estimatedToBuy: 23.28, fullIngredientCost: 152.91 }`. The estimate went up, not down: the rule did not bite on this fixture, it only flagged `overBudget`. Cause of the third pass not investigated.
- **Known limits:**
  - Each candidate's `buy_cost` is judged alone against the pantry, so the model's own sum under-counts when meals share stock (the snapshot total claims stock once).
  - Nothing on screen shows `estimatedToBuy` (now shown on the Plan page, see the section above).
  - Ingredients with no known price cost zero, so a tight budget steers towards them.
  - Inventory counted in "units" has no weight and is ignored.
  - The rule is now enforced in code (see the section above); the prompt rule is still only a nudge.
- **Fixture:** 2 planner runs used on Sim today; household budget restored to 220. Grocery list regenerated on the new build.
- **Suite:** 652 passing. Lesson L-068.

## What shipped 2026-11-28, last (new-recipes / what-we-have slider, week ideas, budget at generate)

- **Generate dialog** (`ScheduleConfirmModal`) now also asks: lean towards New recipes / Balanced / What we have (`InventoryFocusSlider`), "Anything you'd like to eat this week?", and the grocery budget. Sent to generate-plan as `inventoryFocus` (0/1/2), `weekIdeas`, `weeklyBudget`.
- **Slider mapping** (`_shared/planFocus.ts`, `applyInventoryFocus`) reuses existing levers, so no new prompt rule: 2 moves Inventory to the top of `priorityOrder`; 0 moves it last, raises `recipeMix.novel` to at least 50 and sends no pantry or expiring lists to any pass (leftover placement and ready-meal fills still run); 1 is the stored settings untouched. Applied at request parse, so the snapshot's `priorityOrder` / `recipeMix` are the effective ones, with `inventoryFocus` beside them.
- **Week ideas:** sanitised (300 chars), sent to all three passes as `householdRequests` (rule 12, preference data only). `recipesMatchingIdeas` adds matching cookbook recipes to the shortlist in code. A requested recipe containing any member's allergen or won't-eat food is removed from the candidates (`containsBannedIngredient`, whole-word, plural-insensitive) and listed in the snapshot as `requestsBlocked`. Unmatched requests come back in `suggestedRecipes`.
- **Budget:** the planner never received the figure before. It now gets `weeklyBudget` (from the dialog, else `households.weekly_budget`) with rule 13, and the snapshot records `budget: { weekly, estimatedCost }` (superseded 2026-11-29: the snapshot now holds `{ weekly, lockedToBuy, estimatedToBuy, fullIngredientCost, overBudget }`). Changing it in the dialog saves the household budget (same update the budget strip does; there is no per-week budget).
- **Discover:** it never used inventory; it matched highly rated recipes. Slider: 0 asks for dishes unlike the cookbook and drops the favourites line, 1 is the old behaviour, 2 reads inventory (soonest to expire first). The weekly budget is always in the prompt.
- **Verified live:** Sim Family through the real dialog (What we have + ideas + budget 200): snapshot showed `inventoryFocus: 2`, Inventory first, ideas recorded, `budget.weekly: 200` with `estimatedCost: 189.89`, household budget saved; tenders planned, ramen suggested. With Ada's mushrooms won't-eat restored: `requestsBlocked: ["Pork Chops with Creamy Mushroom Sauce"]`, not planned, and an apple-onion version suggested instead. New recipes run: mix 31/19/50. Discover on claude-test (pantry: chicken, broccoli, cream): What we have gave four chicken-and-broccoli dinners (12 of 35 ingredients from the pantry) against 3 of 41 on Fun new recipes. `create-recipe-from-suggestion` run once (9 ingredients with display amounts, 11 s) and the recipe deleted again.
- **Known limits:**
  - Only a *requested* recipe is blocked in code for allergens and won't-eats. Any other assignment still relies on prompt rule 2 plus the UI badge (L-038 calls for a code backstop; not built, because a blanket filter could empty slots for households with long won't-eat lists that cannot be inspected, L-062).
  - The budget rule is a soft prompt rule; unpriced ingredients count as zero in `estimatedCost`.
  - Slider and ideas are not remembered between runs; auto-draft uses Balanced, no ideas, and the saved budget.
  - A non-admin changing the budget in the dialog may not be allowed to save it (RLS); that run still uses the typed figure.
  - Found and fixed: with a blocked request, the model listed the unmet request in `violations`, which triggered a correction pass (100 s, 3 passes, `partial`). Both prompts now say rules 11–13 are preferences and must never appear in `violations`; the same case reran in 67 s, 2 passes, `done`. Any new soft rule must say the same, or it will cost a pass.
  - The budget field only saves when a different valid amount is typed. Confirming, clearing it or typing 0 leaves the saved budget alone, and that run uses the saved figure.
  - (Superseded 2026-11-29: rule 13 now uses each recipe's `buy_cost`, after inventory, not full ingredient cost.)
  - Nothing on screen says why a requested dish was left out (`requestsBlocked` is only in the snapshot).
  - "Suggest alternative" reruns the whole week on Balanced with no ideas (generate-plan ignores `singleSlot`), so it drops the slider choice and requested dishes.
- **Fixture:** Sim Family's won't-eat entries were missing (the seed's mushrooms/peanuts rows were gone) and have been re-added: Kid Ada dislikes mushrooms, Kid Ben is allergic to peanuts. Budget is back at 220. Seven planner runs used on Sim today. claude-test is unchanged.
- **Suite:** 642 passing. Lesson L-067.

## What shipped 2026-11-28, later (cooking together, shopping for the table, Discover fix)

- **Planner knows the table.** Each meal sent to the model carries `eaters` (people eating it, from `mealEaters` in `_shared/slotSchedule.ts`) and `cooks` (adults free to cook), plus `householdSize` / `householdCooks`. Prompt rule 11 (and one sentence in the verify prompt): favourites and more involved recipes go on full-table meals; part-table or fewer-cooks meals get simpler ones. Soft rule, no deterministic backstop. One before/after run on Sim Family: baseline put 1 of 3 favourite placements on a part-table lunch, the new run put 4 of 4 on full tables. That is one run each, not proof; if it drifts, add a code pass instead of rewording the prompt (L-038).
- **Shopping follows the table.** `slotBuyScales` in `src/utils/groceryGeneration.ts`: each slot buys (people eating it + `extra_portions`) / household size of its recipe; a full table with no extras is the recipe as written. A leftovers slot whose source carries the extra portions buys nothing; if the source was changed by hand it is bought for its own eaters. `useGenerateGroceryList` reads the schedule, that week's exceptions and the roster. Gram amounts are rounded up to whole grams. Verified live on the same plan before and after: ×0.75 where one of four was out (salmon 600 → 450 g), ×1.25 with "+1 portion" (spaghetti 400 → 500 g), 76 of 116 foods unchanged.
- **Discover fix (L-064).** Recipes with display amounts no longer fit six to a reply; the cut-off JSON failed to parse. `recipe-supply` now generates lists as parallel requests of two (`generateRecipeObjects`), parses with `parseJsonObjects` (`_shared/jsonArray.ts`), and takes about 29 s for six instead of 62–77 s. Fill Gaps uses the same path (5 dinners in 21 s). `create-recipe-from-suggestion` reply limit raised 2,048 → 4,096 (preventive, not reproduced).
- **Known limits:**
  - Recipe pages and Cook Mode still show the recipe as written while the list buys 0.75× or 1.25×.
  - A child counts as one full person in the scaling.
  - A meal nobody is home for buys nothing, even if a meal is still assigned there.
  - An adult who is home on Eat or Quick lowers `cooks`, so that meal reads as fewer cooks.
  - The leftovers-buy-nothing branch has unit tests only (the test week had no Eat meal).
  - Cooking (`useCookCompletion`) still deducts stock and logs spend for the recipe as written, not the scaled amount.
  - A household with no schedule at all now sends `consume` with full-table `eaters`/`cooks` for every meal (the old default plus the new fields); not tested.
  - Discover was also run live with a slot (6 dinners) and with a craving (6 matching dishes), about 29 s each.
  - The TS2871 pair on the `cost_per_100g` line reads as a syntactic warning (the false branch is a literal `null`); judged harmless from the code, not from a run.
- **Fixture:** week 2026-11-29 also has sim-family Away for Mon and Fri dinner; it was regenerated twice more (3 rate slots today) and its grocery list regenerated. Regenerate List has a Confirm step (L-065).
- **Suite:** 629 passing. Lessons L-064 to L-066.

## What shipped 2026-11-28 (Packed status, per-person schedule, schedule check, broccoli icon)

From user voice feedback: "strictest wins" broke when one adult eats at work while the other is home.

- **Six statuses:** Cook / Batch / Eat / Quick / **Packed** / Away. Packed = eating away, taking a meal from home. Away = no food needed from home. Migration 046 widens the status check on both schedule tables and adds `packed_source` / `packed_for` / `packed_note` to `meal_plan_slots`.
- **Per-person resolution** lives in `supabase/functions/_shared/slotSchedule.ts` (`resolveSlot`, `resolveWeek`) and is used by both generate-plan and `buildHouseholdGrid(rows, roster)` in `src/utils/schedule.ts`. Rule: away and packed members leave the table; of the adults still home, the most able cook decides (Batch > Cook > Quick > Eat) and everyone home eats that meal. Children never count as the cook, so no adult home means Eat. An adult with no saved row counts as home and Cook, as their grid shows. Nobody home: `packed` if someone takes food, else `away`.
- **Packed portions** (`_shared/eatSlotFill.ts`): when the people at home cook, each packed member gets a portion of the latest earlier Cook/Batch meal (same rules as Eat leftovers: 3 days, lunch/dinner interchangeable, capacity 1 for Cook and 3 for Batch), which gets `extra_portions`. Otherwise a ready meal, otherwise `packed_source = 'none'`. At an Eat meal, or one where only packed people eat, they are folded into the normal Eat fill (no separate line).
- **What the model is told:** a packed-only meal is sent as `consume`; a Cook meal predicted (by a pre-pass of the same fill) to feed a packed portion is sent as `batch`, so it picks something that reheats. No new prompt rule. The fill still uses real statuses.
- **Plan display:** `slotFillLabels` adds a chip such as "GREG: TUE DINNER LEFTOVERS" on the meal the others eat; names are stored at generation time in `packed_for`. Manual slot edits, templates and repeat-last-week clear the packed fields.
- **Schedule check:** Generate opens `ScheduleConfirmModal` (week summary per day, Change opens the existing `DayScheduleModal`, saved as that week's exceptions). Auto-draft still generates without it.
- **Icon:** `public/favicon.svg` and `icon-192/512.png` are a smiling broccoli on cream. The PNGs were made by a Playwright element screenshot of the inline SVG, then cropped to exact size (devicePixelRatio 1.5 gave 193/513 px). Installed home-screen icons only change after re-adding the app.
- **Verified live on Sim Family** (week 2026-11-29): Wed lunch "sim-family takes leftovers of Spaghetti Bolognese from Tue dinner", Tue dinner "+1 portion", same for a Thu lunch exception; Thu dinner Away planned nothing extra.
- **Known limits / deferred:**
  - Locked slots are skipped by the fill, both as a source and as a packed meal.
  - Meals nobody has set a status for still reach the model as `consume` but are filled as Cook (old mismatch, kept on purpose).
  - A packed person's nutrition view still counts the home meal for that slot.
  - Children's weekly grid is still Home/Away only (the day editor offers all six).
  - `compute-batch-prep` reads raw schedule rows (last row wins, day_of_week used as day_index) and knows neither Batch nor Packed.
  - `deno check` on generate-plan reports TS2871 twice on the `cost_per_100g` line (from a0ed885, not investigated).
  - Could not check real households for an adult with no saved schedule (L-062). For those, the other adult's Quick/Eat meals now plan as Cook until that adult's real statuses are set (saving an all-Cook grid changes nothing).
  - "Suggest alternative" sends `singleSlot` to generate-plan, which ignores it and regenerates the whole week (older behaviour, seen while checking callers).
  - The phone layout (`SlotCard`) shows the packed line through the same `slotFillLabels`; only the desktop grid was looked at live.
- **Fixture:** Sim Family gained a managed adult "Sim Partner"; sim-family's weekly Wed lunch is Packed (all 28 rows now saved); week 2026-11-29 has exceptions Thu lunch Packed and Thu dinner Away, and was regenerated once. The Sat-lunch Away and Tue/Thu-dinner Quick rows that `sim-month.ts` seeds are not there now; they showed as Cook when the grid loaded, before the save, so an earlier session probably changed them.
- **Suite:** 617 passing. Lessons L-062, L-063.

## What shipped 2026-11-15 (member profiles + pregnancy safety)

- **Schedules:** child profiles get a Home/Away grid; a slot is Away only when *every* member is away (client + generate-plan).
- **Incident:** d6828cf redeclared `const memberCount` in generate-plan, causing a prod BOOT_ERROR (plan generation down for several hours). Hotfix d4914df. See L-057: esbuild parse-check before every function deploy, curl boot probe after.
- **Member profiles** (spec `docs/superpowers/specs/2026-11-15-member-profiles-design.md`): migration 041 adds the profile stats to `nutrition_targets`. Settings has a "Profiles" section (02), and `/members/:id/targets` is now "Profile & Targets", with a suggestion engine (`src/utils/nutritionProfile.ts`) and an Apply button.
- **Pregnancy safety** in generate-plan (`supabase/functions/_shared/pregnancySafety.ts`): prompt rule, banned-term filter, forced verify pass with a 125 s abort, a shortlist-only swap pool, stale unsafe-meal clearing, and fail-safe on a targets read error. The rule applies until 28 days past the due date. An unchecked plan shows a banner.
- **Generation progress:** elapsed timer, plus "Usually about N s" from the median of the last 5 runs.
- **Deferred tickets:**
  - The planId→household ownership check is missing in generate-plan (pre-existing; the stale-slot clear is a new service-role write on that path).
  - The slot_name casing in the fallback can duplicate keys.
  - No locked-unsafe-meal warning.
  - MemberTargetsPage shows "Loading" forever if the member lists fail to load.
  - Sherry/champagne vinegar are flagged unsafe.
  - Edge logic has only source-text tests.
  - Profile stats are household-readable (user was told; an owner/admin-only table is the alternative).

## What shipped 2026-07-15 (schedule & plan usability, from user voice feedback)

1. **Schedule statuses**: now 5 — prep/batch/consume/quick/away (migration 040),
   UI labels Cook/Batch/Eat/Quick/Away with a legend. Cells are dropdowns
   (click-cycling removed; `cycleStatus` deleted). Batch = cook extra for later
   meals; generate-plan assign+verify prompts prefer scale-up leftover-friendly
   recipes on batch slots and batch-leftover reuse on consume slots (deployed).
   Validated live on Sim Family: batch Dinner slot drew Spaghetti Bolognese.
2. **Admins set family schedules**: Settings has a Family Schedules section
   (admin-only) for other adult members; migration 040 extends insert RLS
   (target must be in household). Sim Family has no second adult, so the
   section is only visible on households that do — human UAT pending there.
3. **Reset week** on Plan page: Clear unlocked meals / Delete week entirely
   (creator-or-admin, matches RLS), both behind confirm steps. Verified live
   including locked-slot survival.
4. **L-054**: PlanPage wrappers are z-index:1 stacking contexts — inline fixed
   modals get trapped under the generate/batch bar. Reset + Template modals now
   portal to document.body.

5. **Per-day schedule from the Plan screen** — "schedule" link on day headers
   (desktop grid + mobile day card) opens DayScheduleModal: members × 4 slot
   dropdowns for that day, saving only diffs vs the weekly pattern into
   `member_schedule_exceptions` (dormant since 025, now live). Plan chips and
   generate-plan read base+exceptions merged (`applyExceptions`). Also fixed
   generate-plan's day_of_week/day_index conflation (wrong-day schedule for
   non-Sunday-start households) and switched its member aggregation to the
   same precedence as the UI chips. Verified live end-to-end incl. revert
   (exception delete) and week-scoping; generation-with-exception not run
   live (rate slots) — logic mirrors the tested frontend merge.

Fixture note: week 2026-07-19 was created/generated/deleted during verification
(2 rate slots + 1 fresh gen); sim-family's Wed Dinner was set to batch then
reverted to prep; Thu Dinner exceptions (Ada away / sim eat) added then
reverted. All clean.

---

# Previous handoff (2026-07-06, evening session 2, updated late)

Everything is committed; prod (`nourishplan.gregok.ca`) serves the latest build,
`generate-plan` + new `scheduled-tasks` are deployed, migrations 035–037 live.
Read top-to-bottom before continuing.

**Workflow note:** the user no longer wants the GSD workflow (skills, phases,
.planning ceremony). Work directly: read code, implement, test, commit small.
lessons.md and this handoff remain in force — they're project knowledge.

## State of the world

- **Suite:** 403 tests passing, 0 failures (`useCookCompletion` cost-calc still
  flakes under load — rerun the file in isolation before chasing it).
- **Typecheck:** `tsc -b` = 0 errors, gated in CI.
- **Migrations:** 35/35 in sync (035 client_errors). `database.gen.ts` regenerated.
- **Edge functions:** all current; `generate-plan` redeployed this session
  (live pass_count updates).

## What shipped this session

1. **Weekly trends on Insights** (`WeeklyTrends.tsx`, `utils/trends.ts`,
   `useWeeklyTrends`): "The Nourishment" — per-member avg-daily-kcal sparkbars
   vs target over 8 weeks (dashed line = target, bars cap at 125%);
   "The Purse" — weekly spend vs budget ledger with bought/cooked breakdown.
   Aggregation is pure + tested (11 tests). Verified visually on Sim Family.
2. **Real generation progress** — generate-plan writes pass_count to the job
   row as each pass starts; the client polls the plan's latest generation row
   while the invoke is pending (see L-047: the invoke stays open the whole
   run, so jobId arrives too late for live UI). Labels: reading pantry →
   shortlisting → choosing meals → fixing violations. On invoke failure the
   client adopts a still-running job instead of showing "failed" (the 502
   retry-burns-a-rate-slot trap is closed). Verified live: 8%→25%→50%→done@59s.
3. **Error monitoring (homegrown)** — migration 035 `client_errors`
   (insert-only RLS, own user_id; reads service-role only — anon/spoof/select
   all verified rejected). SPA reports uncaught errors, unhandled rejections,
   and every TanStack query/mutation failure (covers edge invokes app-wide).
   Session gate: max 20 reports, dedupes repeat messages. Verified end-to-end.
   **Nothing reads this table yet** — check it occasionally via service role;
   an admin view or scheduled digest is a natural follow-up.

### Late additions (same session, after "Go")

4. **Auto-draft weekly plans** — `households.auto_draft_enabled` (036, Settings →
   Household toggle, admin-only). pg_cron job `nourishplan-daily-tick` (15:00 UTC
   daily) calls the new `scheduled-tasks` edge function with `x-internal-secret`
   (secret: `INTERNAL_FN_SECRET`, in .env.local + function secrets). On the day
   before a household's week start it creates the plan row and generates,
   attributed to the household admin; skips weeks already planned/generated;
   failures land in client_errors (`edge:scheduled-tasks`). generate-plan now
   accepts internal calls (x-internal-secret + triggeredBy, membership still
   verified). Verified: forced run drafted Sim week 2026-07-12, 28/28.
   Manual run: `curl -X POST .../functions/v1/scheduled-tasks -H "x-internal-secret: $INTERNAL_FN_SECRET" -d '{"force":{"householdId":"..."}}'`.
5. **Web push** — `push_subscriptions` (037; 038 tightened insert/update RLS to
   also require household membership via `get_user_household_id()` — 037 alone
   let any authenticated user subscribe to another household's notifications;
   verified cross-tenant insert now 42501s while own-household succeeds),
   Settings →
   Notifications enable/disable per device, push handlers in `public/push-sw.js`
   via workbox importScripts, VAPID keys in function secrets +
   `VITE_VAPID_PUBLIC_KEY` (Vercel prod env + .env.local). `_shared/push.ts`
   sends and prunes dead endpoints. scheduled-tasks pushes "draft ready" and
   "leftovers expire today/tomorrow" (→ /today). **Verified fully E2E on prod**:
   headless subscribe → real cron-path send → notification displayed with
   correct copy → disable removed the row. Human UAT still worthwhile on a real
   phone (iOS requires Home-Screen install).

### Late additions II (same session — up-to-date Toronto food prices)

6. **StatCan reference prices** — the user wanted current Toronto/Canada food
   prices. The PC Express (Loblaws) API is Akamai-blocked from datacenters (403)
   and now needs OAuth (401) — declined the ask to evade bot-detection; a
   local-only tool was the honest option there but the user pivoted to "just
   prices." **Statistics Canada table 18-10-0245** (monthly retail scanner data
   by province) is free, official, cloud-runnable, and covers ~95 staples.
   - Migration 039 `reference_food_prices` (global, read-only RLS, keyed by
     region+ingredient_name). `sync-reference-prices` edge function pulls latest
     Ontario prices via StatCan WDS, parses quantity→grams→cost_per_100g, upserts
     canonical ingredient names. Weekly cron `nourishplan-price-sync` (Mon 14:00
     UTC). Currently 136 rows, May 2026 data.
   - Budget read path falls back to reference prices by name (exact, then
     longest whole-word contains) when a household has no price; household prices
     always win. Wired into recipe cost badges, Cook Mode spend, grocery
     estimates. Settings → Food Prices shows a "Market Prices" list.
   - **Geography is Ontario, not Toronto specifically** — Ontario is the finest
     StatCan grain; it's the best official proxy. Count items (eggs/avocado/
     lemon/lime) use documented per-unit weights (see PRODUCT_MAP in the fn).
   - Verified live: Creamy Tuscan Chicken (claude-test, 3 household prices) now
     $3.51+/serving, 7/12 priced, pulling olive oil $1.07 + chicken breast $1.40
     from reference.

## Fixture state

- **Sim Family, 2026-11-30:** the week of 2026-11-29 is not a clean planner output any more. Monday dinner is locked; Tuesday, Wednesday and Thursday lunch are leftovers of the dinner before; Wednesday snacks is an open slot. The last run was the preview planner with thrift (4 swaps). Eight planner runs were used in 24 hours (limit 10), so regenerate it another day if a clean week is needed. Test edits made while checking features were put back: the 28 slots match on meal, lock, open and leftover fields; one slot's override flag and planner reason were set back by hand from what the run had written.

### Older (2026-07)

- **Sim Family**: nutrition_targets now exist (sim-family 2000 kcal,
  Kid Ada 1400, Kid Ben 1600) — the sim docs claimed targets but none were
  persisted; Insights needed them. Week 2026-07-05 plan regenerated 2× this
  session: 28/28 filled, salmon leftover at **Tuesday Lunch (day_index 2)**
  with 'Uses up leftover — expires 2026-07-12' — the todayDayIndex fix is now
  **verified live** (was day 0 pre-fix).
- **Sim Family has `auto_draft_enabled = true`** and week 2026-07-12 is already
  drafted (28/28, from the forced test run). Saturday's 15:00 UTC cron will hit
  the "already generated" skip — that's the expected live validation. 3-4 rate
  slots consumed today via UI/scheduled runs.
- One salmon leftover was briefly aged to 2026-07-07 to test the expiry push,
  then restored to 2026-07-12.
- client_errors smoke rows deleted; push_subscriptions is empty (test
  subscription removed via the Disable path).

## Open work — prioritized

1. Cook Mode + shared modals still old-style (editorial standard: RecipesPage).
2. 22 deferred human UATs; `BudgetSummarySection.tsx` is dead code — delete when
   convenient. Old-style SlotCard visuals could move to editorial.
3. Consider auto-suggesting "Tidy up" after checkout; virtualize inventory if
   large households stay slow.
4. Next-feature candidates remaining (auto-draft, push, StatCan prices shipped):
   canonical ingredient normalization (kill the AI-UUID bug class at the root),
   a simple "follower" view for non-planner members, schedule-aware cook-reminder
   pushes, an admin view/digest for client_errors, and expanding the StatCan
   PRODUCT_MAP coverage (more aliases → more ingredients auto-priced). A local
   PC Express cart-builder was scoped but not built (user pivoted to prices).

## How to operate (see lessons L-001…L-048, auto-injected)

- **Frontend deploy:** `npx vercel deploy --prod`. **Edge fns:**
  `eval "$(tr -d '\r' < .env.local | grep SUPABASE_ACCESS_TOKEN=)"` then
  `SUPABASE_ACCESS_TOKEN=… npx supabase functions deploy generate-plan --project-ref qyablbzodmftobjslgri --no-verify-jwt`.
- **Migrations:** same token, `npx supabase db push`; regen types after schema
  changes: `npx supabase gen types typescript --project-id qyablbzodmftobjslgri > src/types/database.gen.ts`.
- **generate-plan invocations often return 502 at the gateway but complete in
  the background** — the UI now self-heals (adopts the running job), but when
  driving the API directly still poll `plan_generations.status`, don't retry.
  Rate limit: 10/household/24h.
- **L-046 discipline:** any new prompt-level planning rule must be checked
  against every post-pass mutation of `bestResult.slots` and validated on Sim
  Family (claude-test's 3-recipe catalog can't exercise slot competition).
- Sim harness: `SIM_URL/SIM_SVC/SIM_ANON` env →
  `npx vite-node scripts/sim-month.ts -- <setup|seed|week N|audit>`.
- L-001 worktree cleanup before vitest; kill dev servers by port (L-044);
  a Vite server may already be running on :5199 — reuse it.
- Playwright: log out via `localStorage.clear()` then reload /auth. Test
  accounts: sim-family@nourishplan.test / SimFamily!2026 (rich data),
  claude-test@nourishplan.test / ClaudeTest!2026 (minimal).
