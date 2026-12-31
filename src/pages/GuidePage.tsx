import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { Nameplate, StoryHead, SectionHead, Rule } from '../components/editorial'

interface GuideSection {
  id: string
  title: string
  intro: string
  steps: string[]
  tips?: string[]
}

const QUICK_START_STEPS = [
  'Create your account and household, and invite your family from the Household page.',
  'Teach it your reality: set each member\'s nutrition targets, dietary restrictions, weekly schedule, and the household budget.',
  'Stock the cookbook — tap Discover on the Recipes page for suggestions matched to your tastes, import favourites from the web, or build your own.',
  'Compose the week on the Plan page: pick the recipes you\'re excited about, lock them, then Generate Plan to fill the rest within your constraints.',
  'Shop from the auto-built grocery list, cook with Cook Mode, and rate meals — a record of what your family loves, and what Discover learns from.',
]

const WEEKLY_LOOP = [
  {
    step: 'Stock',
    detail: 'Keep the cookbook alive. Discover AI suggestions tuned to your tastes, import from blogs or videos, build your own. Aim for 7+ recipes per meal slot so no week has to repeat itself.',
  },
  {
    step: 'Compose',
    detail: 'Pick the meals you\'re genuinely excited to eat and lock them into the week. Then let Generate Plan fill the remaining slots against everyone\'s targets, schedules, and the budget.',
  },
  {
    step: 'Shop',
    detail: 'One grocery list, built from the plan, minus what\'s already in the pantry, sorted by aisle, synced live across the household. In the store, tap Shopping mode for a compact list: ticked things drop into the cart, the cart total stays at the top, and the screen stays on.',
  },
  {
    step: 'Cook',
    detail: 'Cook Mode walks the steps with timers. Finishing deducts ingredients from inventory, logs the spend, and offers to save leftovers — bookkeeping as a side effect of dinner.',
  },
  {
    step: 'Rate',
    detail: 'One tap after eating. Ratings are your record of what the family loves, and steer what Discover suggests. The planner does not use them: it works through the whole cookbook.',
  },
]

interface OutcomePlay {
  goal: string
  promise: string
  plays: string[]
}

const OUTCOME_PLAYS: OutcomePlay[] = [
  {
    goal: 'Eat well',
    promise: 'One dinner, four right answers. The plan is composed against every member\'s targets, so healthy stops being a separate menu.',
    plays: [
      'Set honest targets per person — a 9-year-old and an adult should not share calorie or protein numbers. Targets live on each member\'s page.',
      'Record restrictions and won\'t-eats per member, then trust the generator: it treats allergies as law and dislikes as strong preferences, so healthy food that actually gets eaten wins over perfect food that doesn\'t.',
      'After generating, open the Portions card — it gives each person\'s portion, and names anyone short of calories or protein with one-tap swaps.',
      'Keep breakfast and snack supply stocked (Discover, or Fill recipe gaps when it shows). Thin slots are how weeks drift into heavy, repetitive dinners.',
      'Log real portions on Today and glance at the micronutrient breakdown a couple of times a week — patterns show up fast.',
      'Logging a meal also logs what was added to it on the plan (fries, a salad): each side is ticked with its own − and + for how much you had, and goes in the log as its own line. Each side also has its own + under "Planned (not logged)" for logging it on its own.',
    ],
  },
  {
    goal: 'Be healthy',
    promise: 'Personal goals you don\'t have to think about at 6pm. Same family dinner, personal portions — everyone works toward their own targets without separate meals or willpower architecture.',
    plays: [
      'Set calorie and protein targets that match each person\'s goals — growing kids, maintenance, or a gentler intake for someone working toward a change. NourishPlan deliberately doesn\'t compute this for you — use any TDEE calculator or ask a professional, then enter the numbers.',
      'Let portion suggestions size your plate. Every planned meal suggests an amount per member from their own targets — different goals, same dinner table.',
      'Log everything, especially snacks, when you eat it. The rings tell you the truth by mid-afternoon — adjust tonight\'s portion, not the whole plan.',
      'Never let hungry-you decide dinner. That\'s the plan\'s job: Sunday-you already composed a week that fits everyone\'s targets.',
      'Rate filling, high-protein meals up. Discover leans toward what you rate well, so the cookbook the planner works through gets easier to stick to.',
      'Check in monthly: if progress toward a goal stalls despite honest logging, adjust that member\'s targets slightly and regenerate.',
    ],
  },
  {
    goal: 'Save money',
    promise: 'The plan starts from what you already own and ends at a list you actually stick to. Takeout is expensive improvisation — the plan removes the improvising.',
    plays: [
      'Inventory first: keep a rough picture of pantry, fridge, and freezer. Use-up badges push expiring food into the plan instead of the bin.',
      'Let market prices do the costing: recipes and the grocery list are estimated from Statistics Canada Ontario averages out of the box. Enter your own prices only where you want them exact — the generator leans cheaper when the budget is tight either way.',
      'Set the weekly purse and watch the per-meal pace on the Plan page — drift shows up on Tuesday, not at month-end.',
      'Shop only the generated list. It already subtracted your inventory; everything added at the store is impulse by definition.',
      'Cook doubles of freezer-friendly recipes on your Prep day — cheaper per serving, and the freezer becomes your defence against the takeout night.',
      'Treat leftovers as planned lunches, not accidents: save the leftover portion after cooking and schedule it into tomorrow.',
    ],
  },
]

const OPERATING_RHYTHM = [
  {
    when: 'Sunday · 20 minutes',
    what: 'The planning ritual: a 5-minute Discover pass with the family (let the kids pick a card), fill and lock the meals you\'re excited about, Generate Plan, skim the Gaps card and the purse, regenerate the grocery list. Week solved.',
  },
  {
    when: 'Daily · 2 minutes',
    what: 'Log food when you eat it. Cook from the slot so inventory and spend track themselves. Rate dinner with one tap — it\'s the single highest-leverage habit in the app.',
  },
  {
    when: 'Monthly · 10 minutes',
    what: 'Review: are targets still right? Goals on track? Purse realistic? Prune won\'t-eats that changed, use Fill recipe gaps if it is showing, and retire recipes nobody rates above 3.',
  },
]

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    intro: 'One household, one shared plan, personal portions for everyone. Setup is mostly about teaching NourishPlan your family\'s constraints — it pays off every week after.',
    steps: [
      'Sign up, then create your household — give it a name and you become its admin.',
      'Invite family members from the Household page by sharing the invite link.',
      'Add managed profiles for children or anyone who won\'t log in themselves — they still get their own targets and portions.',
      'Set each member\'s nutrition targets (calories, protein, carbs, fat) from the Household page — tap a member to open their targets.',
      'On the Household page, tap "Diet & schedule" next to a member to record their dietary restrictions and won\'t-eat foods — the planner treats allergies as hard rules and dislikes as strong preferences.',
      'Set each member\'s weekly schedule in the same place (who\'s home for which meals), and the weekly budget under Household details — both become constraints the planner respects.',
    ],
    tips: [
      'Tip: You don\'t have to finish setup before using the app. Start anywhere — the plan ties it together.',
    ],
  },
  {
    id: 'discover',
    title: 'Discovering Recipes',
    intro: 'The cookbook is the planner\'s pantry of ideas — the more good options it holds, the better your weeks get. Discover is the fastest way to stock it with meals your family will actually want.',
    steps: [
      'Head to the Recipes page and tap "Discover".',
      'Type what you\'re in the mood for — "cozy soups", "high-protein, kid-friendly", "15-minute dinners" — and optionally pick a meal slot.',
      'Set the slider: "Fun new recipes" for dishes unlike your cookbook, "Our usual taste" for more of what you rate highly, or "What we have" to build from your inventory; with "Use up what’s going off first" on, recipes start from fresh food that needs eating this week, and off, they draw on anything in the house. Your weekly budget is kept in mind at every setting.',
      'Tap "Suggest recipes". Suggestions are tailored to your household: they respect dietary restrictions and allergies, avoid won\'t-eat foods, lean toward the tastes of your highly-rated recipes, and never duplicate what you already have.',
      'Each card shows why the family will love it, per-serving calories and macros, and an expandable ingredient list.',
      'Tap "+ Add to book" on anything that sparks something — it lands in your cookbook tagged with the right meal slot, ready to plan.',
      'Not feeling the batch? "Suggest more" or change the craving and go again.',
      'Meal ideas: when a plan finds no good recipe for a meal it suggests one. Those ideas are kept under "Meal ideas" on the Recipes page, even if you start the week over: "Add to my recipes" adds one (a check shows when it is in), ✕ dismisses it, and "From what we have" opens Discover set to build from your inventory.',
      'When a meal has too few recipes to fill a week, a "Fill recipe gaps" button shows on the Recipes page. It writes enough recipes for the meals that are short.',
    ],
    tips: [
      'Tip: Do a Discover pass before planning each week — adding two or three exciting recipes keeps the rotation fresh and gives the generator better material.',
    ],
  },
  {
    id: 'recipe-import',
    title: 'Importing a Recipe',
    intro: 'Found something online? Paste a URL or raw text and NourishPlan extracts the name, servings, ingredients with nutrition, steps, and meal slot for you.',
    steps: [
      'Head to the Recipes page and tap "Import recipe".',
      'Paste a blog URL, a YouTube cooking video URL, or raw recipe text.',
      'Tap "Import" — the recipe opens in the builder ready to review and adjust.',
      'If a site blocks automated fetching, copy the recipe text from the page and paste that instead — raw text is the most reliable path.',
      'Imported recipes keep a link back to their source URL when one was provided.',
    ],
    tips: [
      'Tip: Raw text paste works for anything you can copy — DMs, PDFs, a grandmother\'s hand-typed classic.',
    ],
  },
  {
    id: 'recipes',
    title: 'Building Recipes',
    intro: 'Recipes are where nutrition, cost, and planning meet: ingredients carry per-100g macros, so every recipe knows its per-serving numbers, and every plan built from it knows them too.',
    steps: [
      'On the Recipes page, tap "+ New recipe", then name it and set the servings.',
      'Add ingredients by searching the USDA and Canadian food databases, your custom foods, or your other recipes (a sauce can be an ingredient).',
      'Set each ingredient\'s quantity — per-serving nutrition updates as you go.',
      'Set the meal slots this recipe fits (Breakfast, Lunch, Dinner, Snacks) so the planner places it sensibly.',
      'Drinks have their own kind: mark a fancy coffee or mulled wine "Beverage" and it is kept under the Beverages filter on the Recipes page. A drink that stands in for a meal, like a breakfast smoothie, can be marked Beverage and a meal together, and is then planned at that meal. Generate never plans a drink on its own; add one to a meal on the Plan with "+ add a course, side or drink" (or to a day with "+ make") and its ingredients go on the grocery list. A drink with alcohol starts left off for children and anyone pregnant; tap a name beside it to change that.',
      'Add notes or let the AI generate structured cooking steps for Cook Mode.',
      'Ingredients are listed in the order the steps use them, so you can gather them as you read down. Anything no step mentions goes at the end.',
      'Mark freezer-friendly recipes — batch-prep suggestions and leftover handling use it.',
      'Add your own tags on a recipe\'s page (Christmas, Family Recipe). They are only for finding recipes: the planner ignores them.',
      'Vegetarian and vegan are worked out from the ingredients: meat, poultry or fish (stock, fish sauce and gelatin too) make a recipe neither; dairy, eggs or honey make it vegetarian. A plain broth or curry paste it cannot be sure of keeps it out until you say. The recipe page shows why, and you can correct it there; your choice stays when the ingredients change.',
      'To find recipes, tap Filters on the Recipes page and tick Vegetarian, Vegan, 25 g+ protein, Freezer-friendly or any of your tags. Everything ticked must match, together with the meal chosen (Breakfast, Dinner…).',
    ],
    tips: [
      'Tip: Enter an ingredient\'s price once and it\'s remembered — recipe cost per serving and the weekly budget both build on it.',
    ],
  },
  {
    id: 'adding-foods',
    title: 'Adding Foods',
    intro: 'The food library underpins everything: recipes are made of foods, and foods carry the nutrition data. Search two national databases or add your own.',
    steps: [
      'Open food search from the Today page search bar, or from any ingredient picker.',
      'Type a name to search the USDA and CNF (Canadian Nutrient File) databases at once.',
      'Tap a result to see nutrition details and add it.',
      'Before you type, the search shows Recent: the foods the person you are logging for had lately, then what the rest of the family had, each with the amount logged last time. Tap + to log the same again; typing narrows the list. To log a different amount, edit the entry in the log afterwards.',
      'Ate somewhere else (a restaurant, a friend\'s)? Tick "Ate out" at the top of the search before logging, or on the entry\'s edit window afterwards. Close the day then takes nothing out of the inventory for it, even when its name matches something in the house.',
      'Forgot to close a day? The next day, the Today page says yesterday isn\'t closed yet, with a button that opens its list (or "Not needed" to set it aside). If you get the morning plan and the close the day reminder on your phone, the morning one says so too.',
      'For branded or homemade items, switch to "My Foods" and tap "Add Custom Food" — name, serving size, and macros. A food that comes in sizes is one entry: name the usual size, then "Add another size" for each of the others.',
      'My Foods lists your own foods first. The ingredients your recipes brought in come after them, and a restaurant\'s menu shows once you type its name ("tims bagel").',
    ],
    tips: [
      'Tip: Custom foods are shared with your whole household, so everyone can build recipes with them.',
    ],
  },
  {
    id: 'meal-plan',
    title: 'Composing the Week',
    intro: 'This is the heart of NourishPlan. The Plan page holds one shared weekly grid — days across, meal slots down. Your job is to bring the excitement; the generator\'s job is to make the whole week add up.',
    steps: [
      'Head to the Plan page and start the week: fresh, repeat last week, or from a saved template.',
      'Tap "+ add" on any slot to open the recipe picker — search by name, with recipes that fit the slot listed first and per-serving calories and macros on every row.',
      'Want something that is not in your cookbook? Type it in the picker ("ham sandwich") and tap Make: the app works out the ingredients and macros, adds it to your recipes, and puts it in the slot. Tap a planned meal to change it the same way.',
      'Fill the slots you already have opinions about — the Sunday roast, taco Tuesday — and tap the lock badge on each so generation can\'t touch them.',
      'Not sure yet? In the picker choose "Decide on the day". The slot is held with no recipe: nothing is planned or bought for it, it is not counted against anyone\'s nutrition, and it shows what that meal should give each person.',
      'Eating a meal twice? Open the later slot and choose "Leftovers from an earlier meal", then pick the meal (lunch and dinner can carry each other, up to three days back). That meal is cooked and bought for both tables and is marked "Also Tue lunch". You can link to a meal that is not chosen yet; the leftovers follow whatever ends up there. In the first days of a week, last week\'s meals are listed too (Sunday\'s dinner on Monday): those are cooked already, so nothing is bought or taken out of the inventory for them.',
      'Slots left open or set as leftovers are locked, so Generate Plan keeps them. Remove the meal (or tap × on the card) to hand the slot back to the planner.',
      'Tap "Generate Plan". First confirm the week: the schedule, whether to lean towards new recipes, what you already have, or only what you have (see Basics, Swaps & Servings), anything you\'d like to eat (matching cookbook recipes are worked in; the rest come back as ideas to add), and the grocery budget.',
      '"Count my shopping list as food we\'ll have" is ticked by default: anything you added to the grocery list yourself and have not ticked off (eggs you are about to buy) is planned with as if it were in the pantry: recipes that use it are always among the ones the planner chooses from, and the Plan page says which of your items the week uses. It still counts towards the budget, since you are buying it, and a meal that uses food you have put a cost on does not pay for it again. You can add items on the Grocery page before any list is generated.',
      'Tap one of your own items on the Grocery page to give it an amount and a cost. The cost comes out of the week\'s budget before meals are planned, unless it is a household or pharmacy item: those take nothing from what meals may cost. Leave the cost blank and give the amount in g, kg, ml or L, and it is estimated for you.',
      'The budget counts only what you would still need to buy after what is in your inventory, and meals you have locked count first.',
      'Nothing is free: a food with no known price is costed at a typical grocery price, and the Plan page says how much of the estimate is such a guess. The grocery list shows where every price comes from.',
      'The budget is a ceiling: when the week would cost more than it, the planner swaps meals for cheaper ones until it fits, choosing among the affordable ones a meal that is not on the week yet, never cooked before where it can. Under the budget it leaves its picks alone, unless you tick "Look for cheaper swaps" at Generate. Then up to four of the costliest meals are swapped when a swap saves at least $1.50. Locked meals are never swapped that way.',
      'On a meal\'s "Suggest alternative" list each recipe shows what a serving costs; tick "Cheaper only" to see just the ones that cost less than the meal you have.',
      'On a recipe page, "Suggest changes" offers ways to cook it with what is in the house, or to make it cheaper. They are suggestions; the recipe is not changed.',
      'Eating out? On a day your schedule marks you away for a meal, the Plan page offers "Away for dinner? Add what you will have". It counts towards your day, you are left out of the meal cooked at home, and nothing is bought for it.',
      'Something about to go off? Open it in Inventory and tap "Use this up". The next plan favours recipes that use it. Past its best-before date but still good? Mark it "Use this up" and the plan still counts it; anything past its date and not marked is left out.',
      'Want to talk a change through? "Talk it through" on the Plan page lets you ask for changes in your own words. It suggests specific swaps, and nothing changes until you accept one.',
      'Want a favourite on a certain night? Put it in the slot and lock it before you generate; the planner builds the rest of the week around it.',
      'Sides: on the Recipes page tap "Which meals need a side" and say what each main needs alongside it: nothing, a carb (rice, potatoes, bread), a veggie, or both. Each comes with a guess; change any that are wrong and save. A recipe page has the same setting under "Needs a side", and a side recipe says there whether it is a carb or a veggie. Change a meal to one that does not need the side the plan gave it, and that side goes; a side you added yourself stays.',
      'When Generate Plan plans a meal that needs a side, it adds a side recipe of that kind: what costs least to buy with what is in the house, different through the week, and matched to the dish (rice with a curry, bread with a soup). It shows on the meal card, counts towards everyone\'s nutrition and goes on the grocery list. Leftovers get the side the meal was cooked with. Remove or change it on the card like any other side.',
      'A lunch or dinner recipe is cooked once a week and may come back once as leftovers; a breakfast may come back once. Meals you locked count too. (A Batch meal, cooked to cover more, may feed more meals.)',
      'The week is kept varied too: the same meat or fish is dinner at most twice and never two nights in a row, the same cuisine (Thai, Mexican, Italian and so on) likewise, and there is one stir fry a week. When nothing else in your cookbook fits a meal, the planner repeats a kind of meal rather than leave the slot empty.',
      'If the week would cost more to buy than your budget, the planner swaps in cheaper meals until it fits (never meals you locked or dishes you asked for), and the Plan page shows the estimate against your budget.',
      'The AI then fills every remaining slot using your cookbook, each member\'s targets and restrictions, the schedule, and the budget, with a rationale for every placement. A requested dish never overrides an allergy or a won\'t-eat food.',
      'Review the result: the Portions card under the grid gives each person\'s portion — a normal serving of every meal, or a child\'s share of one — with protein, carbs and fat against their targets. It turns into a warning only when someone is short of calories or protein, with one-tap swap suggestions; the planner already swaps in higher-protein meals where it can. Portions are never made bigger to reach a calorie goal: a light meal (a vegetable soup) is named there instead, so you can add a side or a snack.',
      'Pick a person under "Targets for" and every card shows that person\'s portion and what it gives them; the day total follows them too.',
      'The four small rings on a meal are that person\'s share of their day from that meal: E for energy (calories), P protein, C carbs, F fat.',
      'Not keen on one meal? Open its menu and choose "Suggest alternative" (or "Change meal", then "Suggest alternatives") for two or three replacements that fit the slot, plus foods you have in the house that suit it. A snack can be suggested even when it is empty or leftovers. Nothing changes until you pick one, and it does not use up a planner run. Tick "Only what we have" to keep the suggestions to recipes the house covers, with nothing to buy, judged against what is in the house now; it starts ticked on a week planned with that setting.',
      'Took something off the grocery list that a meal still needs? If it is not in your inventory, the Plan page warns you on that meal: say you have it (it goes into the inventory), put it back on the list, or dismiss the warning.',
      'A meal marked "Make ×2" needs the recipe made twice to feed the people eating it. The grocery list buys for it, and Cook Mode opened from the Plan or Today page deducts it.',
      'Rearrange freely — drag meals between slots (press and hold on mobile); dropping on an occupied slot offers Swap or Replace.',
      'Happy with the shape of the week? Save it as a template to reuse later.',
    ],
    tips: [
      'Tip: Lock generously. Generation is at its best filling gaps around your choices, not overriding them.',
      'Tip: Turn on Auto-draft (see below) and the week is already generated when you arrive — you review and tweak instead of starting from a blank grid.',
    ],
  },
  {
    id: 'basics-swaps',
    title: 'Basics, Swaps & Servings',
    intro: 'The planner knows what you always keep in the house, can plan a week with nothing to buy, uses what you have in place of what a recipe names, and lets you change how much is made for any one meal.',
    steps: [
      'Basics you always have: on the Inventory page tap "Always on hand" and add salt, pepper, oil, the spice jars. While one is switched on, the planner and the grocery list count it as in the house, whatever the stock says. Add the common ones with a tap each, or sauces and spices from your stock one by one.',
      'Getting low on a basic? "Running low" puts it on the grocery list while it still counts as in the house. "We\'re out" stops assuming it, takes it out of the stock and puts it on the list. Switching one off makes the planner go by the stock instead.',
      'A week with nothing to buy: at Generate Plan choose "Only what we have". Only meals the house already covers are planned, and basics marked always on hand count as there. When two meals would need the same food, one is swapped for another the house covers. A meal is left empty, with what it was short of, only when nothing else fits. Tick "Count my shopping list as food we\'ll have" and what you added to the grocery list yourself counts as there too.',
      'With "Only what we have", things counted by the piece with no weight are listed before you generate. The planner cannot tell how much of a recipe they cover: it takes them as enough, except meat, which it takes as none. Give the weight of one, mark it always on hand, or skip it.',
      'Close swaps are made for you. When the house has a near match for what a recipe names (another kind of bean, oil, broth, rice, onion, cheese), the planner uses it. Under the plan it lists the basics it took as in the house and each swap it made, and the recipe card marks the ingredient "(from the house)".',
      'Bigger swaps are only suggested. "Bigger swaps the house could make" (chicken thighs for breasts, Greek yogurt for sour cream) each have a "Use" button for this week and an "Always use" button to make it a rule.',
      'Always swaps: under Settings, "Always swaps", say what you always use in place of something ("Always use Greek yogurt for sour cream"). Every week\'s recipes, the planner and the grocery list follow it, and the recipe card marks it "(always)". A swap you make by hand on a card wins.',
      'Want the original one week? On the recipe card tap "as written this week" beside the swapped ingredient. That recipe is made as written for that week only, and "use Greek yogurt" switches it back. Other weeks, and other meals the same week, keep the rule.',
      'Change any ingredient for one week: open a planned meal\'s recipe card and tap "change amount" beside an ingredient to use more or less of it, "use something else" to swap it, or "leave out" to make it without. When the house has two of a food under one name (two spaghettis), each shows with its brand, what is left and its label; tap the one to use, and the card, the nutrition, cooking and Close the day all use that package. "always do this" turns a swap you made by hand into an always-swap. When what you type is in your inventory, the card says how much you have, and "use it all" puts all of it in as the amount for the whole cook, so cooking or Close the day takes it all out.',
      'How much to make: the recipe card says "Making N servings". Tap "change servings" to set the total for that meal only. The card shows it was set by hand and what the plan worked out, with a way back. Set it higher when friends are over: every ingredient goes up, the bread for sandwiches too, your own portions stay the same and the rest is spare.',
      'A leftover kept in the inventory, like a frozen pack of a cooked meal, is listed under "From the house" when you pick a meal for lunch or dinner, marked leftover. A ready meal, snack or leftover from the house works the same way: open "view nutrition" (on the Today page, tap its name), tap "change amount" and set the servings used at that meal, or tap "all of it" to finish the bag. Close the day then takes out that much, ticked. Something added to a meal from "A food we have" comes out with it too: tap its name for the same "change amount" and "all of it", set as servings for the whole meal. Otherwise the rest of the bag goes when less than a serving would be left.',
      '"Who gets how much" gives each person\'s share of what is made ("a third"). A recipe made as pieces, like protein balls or muffins, is shared out in pieces ("2 balls"), and a dish that is the counted thing, like scrambled eggs on toast, says what goes on the plate ("about 1½ eggs and 1 slice of bread"); an ingredient cooked into a dish, like the bacon in pulled pork, is never used. One person eating more or less? Tap "change" beside their name and pick their share: the others\' shares change to make up the rest, so it always comes to what you make, and the grocery list stays the same. Or type an exact number of servings ("2" for two of 16 protein balls) for that day or every day: only that person changes, and anything not handed out stays spare. "Share it evenly" gives everyone the same, and "back to the plan\'s shares" undoes it. To make more or less, use "change servings" for the whole meal. It is for that meal only.',
      'Asking what was assumed: in "Talk it through" tap "Basics and swaps this week" for the basics taken as in the house and the swaps made, recipe by recipe.',
    ],
    tips: [
      'Tip: Mark the basics once and "Only what we have" gets far more useful. Most recipes need salt, oil or a spice the stock never lists.',
      'Tip: A servings change belongs to the meal it was made on. Put a different meal in the slot and the plan\'s own figures come back.',
    ],
  },
  {
    id: 'recipe-mix',
    title: 'Trying Every Recipe',
    intro: 'Generate Plan works its way through your whole cookbook: a recipe you have never cooked comes first, and what you had lately waits its turn.',
    steps: [
      'Generate a plan as usual. Tap a meal to see why it was picked: "New" means you have not cooked it yet.',
      'Cook it in Cook Mode, mark it cooked, or close the day. It then counts as tried, and other recipes go ahead of it.',
      'Anything cooked or planned in the last eight weeks waits, longest if it was in the last two.',
    ],
    tips: [
      'Tip: Ratings do not affect the plan. Want an old favourite? Type it under "Anything you\'d like to eat this week?", or put it in a slot and lock it.',
      'Tip: Never want to see a recipe again? Delete it from the Recipes page; a low rating does not keep it off the plan.',
    ],
  },
  {
    id: 'prep-schedule',
    title: 'Schedule & Batch Prep',
    intro: 'Real weeks have soccer practice and late meetings. Tell NourishPlan who is home when, and it plans around your life instead of an ideal one.',
    steps: [
      'On the Household page, tap "Diet & schedule" next to a member and set their weekly schedule: Cook, Batch (cook extra for later), Eat (leftovers or ready-made, no cooking), Quick (fast meal only), Packed (eating away, taking a meal from home) or Away (no food needed from home).',
      'The generator plans each meal per person: whoever is home and can cook decides the meal, someone who is Packed gets a portion of an earlier cooked meal to take along (that meal shows "+1 portion"), and nothing is planned for someone who\'s Away.',
      'Clicking Generate first shows the week\'s schedule, so you can change a day that is different this week (going out for dinner, say) without touching the usual schedule.',
      'Friends coming? Open "schedule" on that day of the Plan page and tap "+ guests" under the meal, then set how many adults and children. The meal, its sides, the bread and the grocery list are worked out for them too (an adult is one serving, a child half), and the family\'s own portions stay as they are. Set guests before you generate and the plan picks a meal that suits company.',
      'Schedule badges label the grid: "Eat" on no-cook meals (filled with "Leftovers", "From freezer" or "Make ahead"), "<20 min" on quick nights, "Away" when a member is out — so the shape of the week is readable at a glance.',
      'To make a meal ahead, open its recipe card from the plan and pick "Make it": on the day, the day before, or any earlier day of the week (the oat claws on Monday for Wednesday to Friday). On that day the Today page lists it under Prep with Make it and Mark as cooked; until it is made it stays there, and what it needs from the freezer is asked for in time.',
      'Tap "Batch prep" to see which of the week\'s recipes share ingredients or steps — cook once, eat twice.',
      'Cooking multiple recipes in one session? Cook Mode generates a combined, interleaved prep sequence; reheat slots get a simple reheat sequence.',
    ],
    tips: [
      'Tip: One Prep day plus several Consume days is the classic pattern — batch cook Sunday, coast to Wednesday.',
    ],
  },
  {
    id: 'budget',
    title: 'Budget & Market Prices',
    intro: 'The weekly purse keeps food spending visible without receipts. Costs come from two places: prices you enter for your own household, and an automatic Statistics Canada fallback so recipes and the grocery list are costed even before you\'ve priced anything.',
    steps: [
      'On the Plan page, tap the budget amount in "This week\'s purse" to set your weekly budget.',
      'Leave pricing to the app if you like — unpriced ingredients fall back to monthly Statistics Canada retail averages for Ontario, matched by name and normalised to cost per 100g. Recipe cost-per-serving, the grocery estimate, and cooked-meal spend all use this fallback.',
      'Enter your own prices for anything you want exact (a local deal, a warehouse-club size). A household price always overrides the market average for that ingredient.',
      'See what the market fallback knows in Settings → "Market prices" (open to expand the list). It refreshes automatically each month.',
      'Cooking a meal logs its cost against the week — the purse shows spent, remaining, and per-meal pace.',
    ],
    tips: [
      'Tip: The market fallback makes the budget useful on day one. Enter your own prices only where accuracy matters — the plan generator leans cheaper when the purse is tight, using whichever price it has.',
    ],
  },
  {
    id: 'inventory',
    title: 'Inventory',
    intro: 'The pantry, fridge, and freezer are part of the plan. Inventory feeds the grocery list (buy only what\'s missing), flags expiring food, and drains automatically as you cook.',
    steps: [
      'On the Inventory page, switch between Pantry, Fridge, and Freezer tabs.',
      'Stocking up? Tap "Bulk add" and just say or type what you have — "2 kg rice and 3 cans of tuna in the pantry, a dozen eggs in the fridge" — or paste rows from a spreadsheet. Everything is parsed into items you review before saving.',
      'Add single items with "Add item" (name suggestions from your history, one-tap expiry presets) or by barcode scan.',
      'Items nearing expiry get a warning badge, and the planner nudges use-it-up meals into the schedule.',
      'Tap "Always on hand" for the basics you never run out of (salt, oil, spices). They are counted as in the house without being stocked; see Basics, Swaps & Servings.',
      'Cooking a single recipe deducts its ingredients automatically — oldest purchase first — and shows a receipt of what was used and what was missing.',
      'After cooking, save an uneaten portion as a leftover — it lands back in the fridge with a 3-day expiry.',
      'Cooking several recipes in one combined session skips the automatic deduction, spend, and leftover prompts — cook them from their own slots when you want inventory and budget to track.',
    ],
    tips: [
      'Tip: Inventory doesn\'t need to be perfect to be useful — even a rough pantry picture shrinks the grocery list.',
    ],
  },
  {
    id: 'grocery-list',
    title: 'Grocery List',
    intro: 'The list is a consequence of the plan: everything the week needs, minus everything you have, grouped the way stores are laid out.',
    steps: [
      'On the Grocery page, generate the list from the current week\'s plan.',
      'Items you already have in inventory are split out as "Already have".',
      'Shop aisle by aisle — items are grouped by store section (Produce, Dairy, Meat, Pantry…).',
      'Check items off as you shop; the list syncs live, so two people can split the store.',
      'After shopping, tap "Add purchased to inventory" — items are routed by store section (dairy to the fridge, frozen to the freezer) with a sensible expiry, so expiry tracking works without any retyping.',
      'Before a shop is recorded, each item shows the product that goes into the inventory. The list often has a recipe\'s general name for it ("flank steak"): those are marked, with products you had before to tap, or type what you bought. "Read the receipt or order" fills in the names, amounts and prices for you, from photos of a receipt or screenshots of an online order.',
      'Regenerate after plan changes — cooked or removed meals drop their ingredients automatically.',
      'Next week\'s list: at the top of the Grocery page, switch between "This week" and "Next week". Next week\'s list holds anything you moved there with "Next week" on an item, and anything you add to it. Once next week is planned you can generate its list there too, ahead of time. On the last day of a week the page opens on next week\'s list, for the shop before it starts; "This week" on an item there brings it back to this week\'s list. When you record a shop, "This shop is for" says whose budget it comes off: next week\'s on a week\'s last day or from next week\'s list, this week\'s otherwise. Tap the other one to change it, say for a Saturday shop for the week ahead.',
      'Amounts follow who is eating and how much: each meal buys the servings its eaters need (their portions from the Plan page) over the servings the recipe makes. A meal with someone Away buys less, a meal marked "+1 portion" or with guests buys more, and a recipe that serves 2 is bought twice for four average portions. Change the schedule, the guests or the targets, then regenerate.',
    ],
    tips: [
      'Tip: Generate the list after locking in the plan, not before — it\'s always a mirror of the current week.',
    ],
  },
  {
    id: 'tracking',
    title: 'Cooking & Tracking Your Day',
    intro: 'The Today page is where plans meet reality: log what you actually eat, cook with guidance, and close the loop with a rating.',
    steps: [
      'The Today page shows your daily progress rings for calories and macros, updating as you log.',
      'Log a planned meal from its slot — you\'ll see a suggested portion based on your personal targets, adjustable before saving.',
      'Log anything else via food search; edit or delete entries from the day\'s list.',
      'Tap "Cook" on a planned slot to enter Cook Mode: step-by-step instructions, timers, and per-member lanes for shared cooking.',
      'Finishing Cook Mode deducts inventory, logs spend to the weekly purse, and offers to save leftovers.',
      'Afterwards, the "Rate today\'s meals" card appears — one tap, 1 to 5 stars. Ratings are your record of what the family liked, and Discover learns from them.',
      'Scroll down for the day\'s micronutrient breakdown.',
    ],
    tips: [
      'Tip: Portions are personal — the same planned meal suggests different amounts to each family member based on their own targets.',
    ],
  },
  {
    id: 'insights',
    title: 'Insights & Trends',
    intro: 'The Plan page tells you about this week; the Insights page tells you about the last two months. It\'s where patterns you can\'t see day to day become obvious.',
    steps: [
      'Open Insights from the sidebar (or the bottom nav on mobile).',
      'See your recipe leaderboard — highest-rated meals first, with AI-generated taste tags describing what your family gravitates toward.',
      'Read the 8-week calorie trend per member: average daily intake against each person\'s target, so a child quietly under-eating or an adult drifting over shows up as a trend, not a single bad day.',
      'Track weekly spend against the purse over time — is the budget realistic, or is every week creeping over?',
    ],
    tips: [
      'Tip: Check Insights during the monthly review. It\'s the fastest way to decide whether targets or the purse need adjusting.',
    ],
  },
  {
    id: 'automation',
    title: 'Auto-draft & Notifications',
    intro: 'Two optional conveniences that keep the weekly loop turning without you having to remember it. Both are off until you switch them on.',
    steps: [
      'Auto-draft (admin, in Settings): the day before a new week starts, NourishPlan generates a draft plan for it automatically — so you open the Plan page to a full week to adjust, not a blank grid. It only drafts weeks you haven\'t already started, and never overwrites a plan you\'ve worked on.',
      'Enable notifications (Settings → Notifications, per device): opt in to web push on any device you use.',
      'You\'ll get a nudge when an auto-drafted plan is ready to review, and when a leftover in your fridge is about to expire.',
      'On iPhone, add NourishPlan to your Home Screen first — iOS only allows notifications for installed web apps.',
    ],
    tips: [
      'Tip: Auto-draft plus a Sunday-morning notification turns planning into "review and tweak" instead of "start from scratch".',
    ],
  },
  {
    id: 'household-admin',
    title: 'Household Admin',
    intro: 'Admins manage membership and roles. Households need at least one admin at all times — the system enforces it.',
    steps: [
      'Invite members from the Household page; choose their role (admin or member) when creating the invite.',
      'New accounts can only be made while an invite link is open: a link lasts 7 days, until it is used. Someone new opens the link first, then signs up. Anyone signing up without one is told to ask for an invite.',
      'Promote, demote, or remove members from the Members list — the last admin can\'t be demoted or removed.',
      'Add managed profiles for children — they get targets, portions, and schedules without an account.',
      'Edit the household name and weekly budget on the Household page.',
      'Leaving or deleting your account walks you through transferring admin first if you\'re the last one.',
    ],
    tips: [
      'Tip: Two admins is a good default for couples — either can manage the household if the other is away.',
      'Tip: See a bug or have an idea? Tap the lightbulb at the bottom right of any screen and write it down. The notes are kept for the next round of fixes.',
    ],
  },
]

export function GuidePage() {
  const location = useLocation()
  const [openSection, setOpenSection] = useState<string | null>(null)

  // A link to a section (#basics-swaps) opens it and scrolls to it
  const hash = location.hash.slice(1)
  const [hashOpened, setHashOpened] = useState('')
  if (hash !== hashOpened) {
    setHashOpened(hash)
    if (hash) setOpenSection(hash)
  }
  useEffect(() => {
    if (!hash) return
    requestAnimationFrame(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth' })
    })
  }, [hash])

  const toggle = (id: string) => setOpenSection(prev => prev === id ? null : id)

  return (
    <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 md:pb-8 font-sans">
      {/* Nameplate — desktop only */}
      <div className="hidden md:block">
        <Nameplate
          left="The user's manual"
          title={<>The <span className="amp">Manual</span></>}
          right="Read once, plan forever"
        />
      </div>

      <StoryHead
        kicker="HOW TO USE NOURISHPLAN"
        headline="The Manual"
        byline="Philosophy first, buttons second"
        size="sm"
      />

      <div className="mx-auto max-w-2xl flex flex-col gap-6 mt-4">
        {/* Philosophy */}
        <div>
          <SectionHead label="How NourishPlan thinks" />
          <Rule />
          <p className="serif mt-3" style={{ fontSize: 17, lineHeight: 1.55 }}>
            NourishPlan is not a recipe app. It’s a constraint solver for the hardest recurring
            puzzle in family life: <em>what should everyone eat this week</em> — given different
            nutritional needs per person, a real schedule, one budget, and whatever is already in
            the freezer.
          </p>
          <p className="text-sm mt-3" style={{ color: 'var(--ink-dim)', lineHeight: 1.6 }}>
            You teach it your household’s reality once — who needs what, who’s home when, what
            no one will eat, what you can spend. From then on, planning stops being a nightly
            scramble and becomes a short weekly ritual. You bring the excitement; the solver makes
            the week add up. One shared plan, personal portions for every member.
          </p>
        </div>

        {/* The weekly loop */}
        <div>
          <SectionHead label="The weekly loop" />
          <Rule />
          <div className="mt-2">
            {WEEKLY_LOOP.map((item, i) => (
              <div key={item.step} className="py-2.5" style={{ borderBottom: '1px dashed var(--rule-soft)' }}>
                <div className="flex items-baseline gap-3">
                  <span className="mono tnum" style={{ fontSize: 11, color: 'var(--tomato)' }}>{i + 1}</span>
                  <span className="serif" style={{ fontSize: 17 }}>{item.step}</span>
                </div>
                <p className="text-sm mt-1 ml-6" style={{ color: 'var(--ink-dim)', lineHeight: 1.55 }}>{item.detail}</p>
              </div>
            ))}
          </div>
          <p className="serif-italic text-sm mt-3" style={{ color: 'var(--ink-dim)' }}>
            Each pass around the loop improves the next: ratings shape what gets
            suggested, cooking moves the plan on to recipes you have not tried and keeps the pantry and budget true, and the grocery list is always a
            mirror of the plan. The plan is the hub — everything else feeds it.
          </p>
        </div>

        {/* The method — outcomes */}
        <div id="method">
          <SectionHead label="The method — one family, three outcomes" />
          <Rule />
          <p className="text-sm mt-3" style={{ color: 'var(--ink-dim)', lineHeight: 1.6 }}>
            Eating well, being healthy, and saving money are usually three competing projects.
            Run through the loop, they become one: the same plan is composed against everyone’s
            targets, sized per person, and costed against the pantry and the purse. Here is the
            playbook for each outcome.
          </p>
          <div className="flex flex-col gap-4 mt-4">
            {OUTCOME_PLAYS.map(outcome => (
              <div key={outcome.goal} className="bg-paper-2 p-4" style={{ border: '1px solid var(--rule-soft)' }}>
                <h3 className="serif" style={{ fontSize: 19 }}>{outcome.goal}</h3>
                <p className="serif-italic text-sm mt-1" style={{ color: 'var(--ink-dim)' }}>{outcome.promise}</p>
                <ul className="flex flex-col gap-2 text-sm mt-3">
                  {outcome.plays.map((play, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="mono" style={{ fontSize: 10, color: 'var(--tomato)', marginTop: 3 }}>▸</span>
                      <span style={{ lineHeight: 1.5 }}>{play}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* Operating rhythm */}
        <div id="rhythm">
          <SectionHead label="The operating rhythm" />
          <Rule />
          <div className="mt-2">
            {OPERATING_RHYTHM.map(item => (
              <div key={item.when} className="py-2.5" style={{ borderBottom: '1px dashed var(--rule-soft)' }}>
                <div className="mono" style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--tomato)' }}>
                  {item.when}
                </div>
                <p className="text-sm mt-1" style={{ color: 'var(--ink-dim)', lineHeight: 1.55 }}>{item.what}</p>
              </div>
            ))}
          </div>
          <p className="serif-italic text-sm mt-3" style={{ color: 'var(--ink-dim)' }}>
            The app can only optimise what it knows. Honest logs, real prices, true schedules —
            twenty minutes on Sunday and two a day buy back every 6pm scramble.
          </p>
        </div>

        {/* Quick-start card */}
        <div className="bg-paper-2 p-4" style={{ border: '1.5px solid var(--rule-c)' }}>
          <h2 className="serif mb-2" style={{ fontSize: 19 }}>Get started in 5 steps</h2>
          <ol className="list-decimal list-inside flex flex-col gap-2 text-sm" style={{ color: 'var(--ink-dim)' }}>
            {QUICK_START_STEPS.map((step, i) => <li key={i}>{step}</li>)}
          </ol>
        </div>

        {/* Accordion sections */}
        <div>
          <SectionHead label="The details" />
          <Rule />
          <div className="flex flex-col mt-2">
            {GUIDE_SECTIONS.map(section => (
              <div key={section.id} id={section.id} style={{ borderBottom: '1px solid var(--rule-soft)' }}>
                <button
                  onClick={() => toggle(section.id)}
                  aria-expanded={openSection === section.id}
                  aria-controls={`${section.id}-body`}
                  className="w-full flex justify-between items-center py-3 px-1 text-left min-h-[44px] hover:bg-paper-2 transition-colors"
                >
                  <span className="serif" style={{ fontSize: 17 }}>{section.title}</span>
                  <span className={`transition-transform text-xs ${openSection === section.id ? 'rotate-180' : ''}`} style={{ color: 'var(--ink-soft)' }}>
                    ▼
                  </span>
                </button>
                <div
                  id={`${section.id}-body`}
                  className={openSection === section.id ? 'px-1 pb-4 flex flex-col gap-2' : 'hidden'}
                >
                  <p className="text-sm" style={{ color: 'var(--ink-dim)', lineHeight: 1.55 }}>{section.intro}</p>
                  <ol className="list-decimal list-inside flex flex-col gap-2 text-sm mt-1">
                    {section.steps.map((step, i) => <li key={i}>{step}</li>)}
                  </ol>
                  {section.tips?.map((tip, i) => (
                    <div key={i} className="mt-1 px-3 py-2 text-sm" style={{ background: 'var(--paper-2)', borderLeft: '2px solid var(--tomato)' }}>
                      {tip}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
