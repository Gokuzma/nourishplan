# Lessons Learned

Every entry below is a hard rule. Before doing any work in this project, read the full list and treat each **Rule** as a constraint. The SessionStart hook injects this file into context automatically; the Stop hook prompts for new entries at session end.

## How to add a new lesson

When a bug, unexpected failure, incorrect assumption, merge issue, or environmental gotcha occurs that could recur in a future session, append a new entry at the bottom of this file using the next available L-code. Format:

```
### L-xxx: Short descriptive title
**Bug:** What went wrong in concrete terms
**Root cause:** Why it happened (not just the symptom)
**Rule:** The permanent rule or check that prevents recurrence
**Applies to:** Files, patterns, commands, or workflow situations
```

## What does NOT belong here

- Typos or trivial syntax errors
- Issues caused by incomplete user instructions
- One-off problems that cannot recur
- Temporary workarounds (those go in commit messages)

---

## Lessons

### L-001: Worktree cleanup before running tests
**Bug:** After GSD parallel execution with worktrees, `npx vitest` reports false failures because it runs duplicate/stale test copies.
**Root cause:** Vitest discovers test files inside `.claude/worktrees/agent-*/` directories, which contain stale or partial copies of the test suite.
**Rule:** Always remove worktrees before running vitest:
```bash
for d in .claude/worktrees/agent-*; do git worktree remove "$d" --force 2>/dev/null; done
rm -rf .claude/worktrees/agent-*
```
**Applies to:** Any session that runs `npx vitest` after GSD parallel execution or worktree work.

### L-002: npm install after worktree merges
**Bug:** After merging worktree branches that added new packages, imports fail because modules are missing from `node_modules/`.
**Root cause:** Worktree agents run `npm install` in their isolated copy, so new packages land in `package.json` but not in the main repo's `node_modules/`.
**Rule:** Run `npm install` in the main repo after merging any worktree branch that modified `package.json`.
**Applies to:** Post-merge steps for any worktree-based parallel execution.

### L-003: Clear PWA cache before Playwright verification
**Bug:** Playwright verification of deployed changes hits stale assets and gives misleading results.
**Root cause:** The service worker serves cached assets from before the deploy.
**Rule:** Before verifying deployed changes with Playwright, clear the service worker + caches:
```js
const regs = await navigator.serviceWorker.getRegistrations();
for (const r of regs) await r.unregister();
caches.keys().then(ks => ks.forEach(k => caches.delete(k)));
```
**Applies to:** Any Playwright-based verification of live nourishplan.gregok.ca deployments.

### L-004: Parallel agents modifying same files
**Bug:** Two wave-2 agents both modify the same file (e.g., `InventoryPage.tsx`) and the merge conflicts.
**Root cause:** Parallel GSD agents work in isolated worktrees without awareness of each other's target files.
**Rule:** When planning parallel waves, check for file overlap. If two agents target the same file, merge the "richer" version first (e.g., CRUD UI) then merge the additive version (e.g., barcode scanning) and integrate the additions into the richer base.
**Applies to:** GSD wave planning where multiple agents in the same wave might touch overlapping files.

### L-005: gsd-tools `is_last_phase` is unreliable
**Bug:** Phase completion was claimed as milestone completion, but more phases were still planned.
**Root cause:** `phase complete` returns `is_last_phase: true` when no subsequent phase *directory* exists — it does not check ROADMAP.md for remaining planned phases.
**Rule:** Always check ROADMAP.md for remaining planned phases before claiming milestone completion, regardless of what `is_last_phase` returns.
**Applies to:** Any GSD workflow transition from phase to milestone completion.

### L-006: Supabase upsert fails with partial unique indexes
**Bug:** Supabase upserts silently fail or insert duplicates on tables with partial unique indexes.
**Root cause:** Supabase/PostgREST `onConflict` does not resolve against partial unique indexes (`CREATE UNIQUE INDEX ... WHERE column IS NOT NULL`).
**Rule:** Use delete-then-insert instead of upsert when the target table has a partial unique index.
**Applies to:** Any INSERT code against Supabase tables with partial unique indexes.

### L-007: Test DB writes with Playwright before marking checkpoint approved
**Bug:** Checkpoint was presented to the user before DB writes were verified end-to-end, and the save-reload cycle was broken.
**Root cause:** Trusted that a migration push + code change worked without actually testing.
**Rule:** Before presenting any DB-write checkpoint, log in with the test account (`claude-test@nourishplan.test`; password in `.env.local` as `CLAUDE_TEST_PASSWORD`) and verify the full save-reload cycle in the browser.
**Applies to:** Any phase checkpoint involving new DB writes or schema changes.

### L-008: Slot name mismatch — "Snack" vs "Snacks"
**Bug:** Code bridging schedule data to the plan grid fails or shows empty snack slots.
**Root cause:** DB constraint and `schedule.ts` use `"Snack"` (singular); `mealPlan.ts DEFAULT_SLOTS` uses `"Snacks"` (plural).
**Rule:** When bridging schedule data to the plan grid, normalize the key (`"Snack"` → `"Snacks"`). Any new feature crossing these two domains must account for this mismatch.
**Applies to:** Any code that reads from the `schedules` table and writes to the plan grid (or vice versa).

### L-009: Schedule badges must render on empty slots too
**Bug:** Schedule availability badges only rendered on occupied slots, hiding availability info before assignment.
**Root cause:** `SlotCard` has two render paths (`OccupiedSlotCard` and an empty state) and only one was updated.
**Rule:** When adding visual indicators to `SlotCard`, always check both render paths. Users need to see availability status *before* assigning meals, not only after.
**Applies to:** `src/components/plan/SlotCard.tsx` and any similar two-path slot/card components.

### L-010: Push migrations before asking user to test DB-backed features
**Bug:** User was asked to test features that depended on an un-pushed migration; tests failed because the table didn't exist.
**Root cause:** Migration push was scheduled after the verification checkpoint instead of before.
**Rule:** If a phase creates new tables, push the migration (`supabase db push`) before presenting any verification checkpoint for DB-backed features.
**Applies to:** Any phase plan with both a migration step and a user verification checkpoint.

### L-011: Stale test credentials waste time
**Bug:** Playwright login attempts failed because planning docs had outdated test credentials.
**Root cause:** The demo account (`demo@nourishplan.test`) password was rotated but docs weren't updated.
**Rule:** Always use the dedicated test account from memory (`claude-test@nourishplan.test`; password in `.env.local` as `CLAUDE_TEST_PASSWORD`) rather than searching planning docs for credentials.
**Applies to:** All Playwright-based testing that requires authenticated sessions.

### L-012: Test account needs seed data for meaningful verification
**Bug:** Features that depended on existing data (plan badges, multi-member schedules) couldn't be verified on a fresh test account.
**Root cause:** The test account started with an empty household — no managed profiles, no schedule data.
**Rule:** Before running Playwright checks on data-dependent features, seed test data via the Supabase REST API. Test account details (household ID, profile IDs) are in memory at `reference_test_account.md`.
**Applies to:** Any Playwright verification of features that read from schedules, profiles, or other per-household data.

### L-013: Deploy before presenting live-site verification to user
**Bug:** User tried to verify a fix on nourishplan.gregok.ca and saw the old broken behavior because nothing had been deployed.
**Root cause:** After fixing a bug during verification, I told the user to test on the live site without rebuilding and redeploying.
**Rule:** After fixing bugs found during verification, rebuild and redeploy before telling the user to test on the live site.
**Applies to:** Any bug-fix verification loop that references nourishplan.gregok.ca or any live-site URL.

### L-014: Verify fixes with Playwright before claiming fixed
**Bug:** Told user "try it now" on a fix that didn't actually work.
**Root cause:** Claimed fixes were verified without running through the original reproduction steps.
**Rule:** After every bug fix: build, deploy, then use Playwright to navigate to the affected page, reproduce the original issue, and confirm the fix works. Only then tell the user it's fixed. Never make the user your test runner.
**Applies to:** All bug-fix workflows.

### L-015: Bash `UID` is a readonly variable on Windows/Git Bash
**Bug:** Setting `UID="some-uuid"` in a bash script silently failed — the variable kept its original value.
**Root cause:** `UID` is a reserved readonly shell variable in bash.
**Rule:** Use `USER_ID` or another non-reserved name instead of `UID` when storing user identifiers.
**Applies to:** All bash scripts on Windows/Git Bash.

### L-016: Windows `/dev/stdin` doesn't exist for piping
**Bug:** `node -pe "...readFileSync('/dev/stdin')"` failed on Windows with "no such file".
**Root cause:** Windows (even under Git Bash) does not expose `/dev/stdin` as a file path.
**Rule:** Use `grep`/`cut` to extract JSON fields from curl output, or write piped data to a temp file, instead of reading `/dev/stdin` from node. Always use Windows-compatible shell patterns.
**Applies to:** Any bash pipeline that reads stdin into a sub-tool on Windows.

### L-017: `SUPABASE_ACCESS_TOKEN` lives in .env.local
**Bug:** Stopped to ask the user for the Supabase access token when running `supabase db push`.
**Root cause:** Forgot that the token is stored in `.env.local`, not as a shell environment variable.
**Rule:** Source the token before running supabase CLI commands: `export $(grep SUPABASE_ACCESS_TOKEN .env.local | xargs)`. Check `.env.local` first — do not ask the user.
**Applies to:** Any supabase CLI command that requires `SUPABASE_ACCESS_TOKEN`.

### L-018: Edge function meal INSERT requires `created_by`
**Bug:** Edge function created meals (wrapping recipes during plan generation) but downstream logic found no meal IDs.
**Root cause:** The `meals` table has `created_by uuid NOT NULL`. The INSERT silently failed (rolled back) without `created_by`.
**Rule:** When an edge function inserts into `meals`, always pass `created_by: user.id` from the authenticated user.
**Applies to:** `supabase/functions/**` that INSERT into the `meals` table.

### L-019: Edge function slot enumeration must cover empty slots
**Bug:** AI plan generation could only assign meals to slots that were already occupied.
**Root cause:** `slotsToFill` was built from `meal_plan_slots` rows, but that table only has entries for filled slots.
**Rule:** When building `slotsToFill` for AI generation, enumerate all possible slots from constants (7 days × 4 slots = 28 positions) instead of relying on existing DB rows.
**Applies to:** `supabase/functions/generate-plan/` and any similar slot-enumeration code.

### L-020: Worktree agents modify/delete unrelated files (CRITICAL — recurs every session)
**Bug:** GSD worktree executor agents strip imports, remove code blocks, and delete content from files they were not asked to touch (CLAUDE.md, unrelated components, type files, query keys). They also truncate existing code in files they legitimately modify — e.g., removing generation hooks from `PlanGrid` when only adding swap suggestions.
**Root cause:** Worktree executor agents regenerate large portions of files from scratch instead of editing surgically, and they don't know which changes are in-scope.
**Rule:** After merging each worktree branch:
1. Run `git diff <pre-merge-commit>.. --stat` and review ALL changed files — not just deleted ones.
2. For every file NOT in the plan's `files_modified` list, restore it: `git checkout <pre-merge-commit> -- <file>`.
3. For files IN the plan's `files_modified` list, diff carefully — restore the original first, then apply ONLY the planned additions/changes manually.
4. Never trust a worktree merge without this review.
**Applies to:** All GSD worktree-based parallel execution.

### L-021: Test assertions must match nav item count
**Bug:** Adding a nav item to `Sidebar`/`MobileDrawer` broke `tests/AppShell.test.tsx`.
**Root cause:** The test asserts an exact list of nav labels — any new item breaks it.
**Rule:** When adding a nav item to `Sidebar.tsx` or `MobileDrawer.tsx`, update `tests/AppShell.test.tsx` in the same commit to include the new label.
**Applies to:** `src/components/layout/Sidebar.tsx`, `src/components/layout/MobileDrawer.tsx`, `tests/AppShell.test.tsx`.

### L-022: `jq` is not on PATH in Git Bash on Windows
**Bug:** A Stop hook script using `jq -r '.session_id'` failed with `jq: command not found` (exit 127) when pipe-tested in Git Bash.
**Root cause:** Git Bash on Windows does not bundle `jq`; it is not in `/mingw64/bin` or `/usr/bin` by default and is not a guaranteed dependency.
**Rule:** Do not use `jq` in bash scripts or hook commands for this project. Use `node` (always available — this is a Node project) for JSON parsing and generation. Canonical patterns:
- Parse stdin JSON: `node -e 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>{try{process.stdout.write(String(JSON.parse(d).field||""))}catch{}})'`
- Emit JSON from an env var: `VAR="$VAL" node -e 'process.stdout.write(JSON.stringify({key:process.env.VAR}))'`
**Applies to:** `.claude/hooks/*.sh`, any bash script or hook `command` field that needs to read or emit JSON.

### L-023: Claude Code caches hook config at session start
**Bug:** Newly added hooks in `.claude/settings.json` did not fire in the current session, even though the JSON was valid and the script was tested in isolation.
**Root cause:** Claude Code reads `.claude/settings.json` once at session start and caches the `hooks` block. Mid-session edits to that block are not picked up until the config is reloaded.
**Rule:** After editing `hooks` in `.claude/settings.json`, tell the user to open `/hooks` once (reloads config) or restart Claude Code. Do not claim a hook is "live" or active until the config has been reloaded. Pipe-test the script standalone so you know the script itself is correct, then make the activation caveat explicit in your handoff message.
**Applies to:** Any workflow that installs, edits, or removes hooks in `.claude/settings.json` or `~/.claude/settings.json`.

### L-024: Check `git diff HEAD` before rewriting a file wholesale
**Bug:** During the lessons.md migration, `CLAUDE.md` was already modified (`M CLAUDE.md` in `git status`) with uncommitted session learnings (L-014 Playwright fix verification, expanded L-020 worktree review). A naive `Write` that reconstructed the file from partial memory would have silently dropped those edits.
**Root cause:** The `Read` tool reads the file from disk, not from HEAD, so a wholesale `Write` rewrite is based on the uncommitted working copy. Reconstructing the file from memory instead of working directly from the `Read` output loses any uncommitted changes without warning.
**Rule:** Before rewriting any existing file with the `Write` tool, run `git diff HEAD -- <file>` to see if there are uncommitted changes. If there are, decide explicitly whether to fold them into the rewrite or commit/stash them separately first. Always work from the latest `Read` output — never reconstruct a file from partial memory.
**Applies to:** Any wholesale rewrite with the `Write` tool, especially on documentation files like `CLAUDE.md`, `lessons.md`, `README.md`, or configuration like `package.json`.

### L-025: Deploy edge functions with `--no-verify-jwt` when auth is handled inside the function
**Bug:** After redeploying `generate-plan` and `create-recipe-from-suggestion`, every call from the frontend returned `{"code":401,"message":"Invalid JWT"}` at the edge runtime layer — before the function code even ran. UAT verification blocked mid-run.
**Root cause:** The Supabase project now issues ES256 (asymmetric) JWTs via the new auth keys. Supabase edge functions default to `verify_jwt = true`, which uses the legacy HS256 shared-secret verification path. ES256 tokens are rejected at the runtime layer even though the tokens are valid and the function code uses `adminClient.auth.getUser(token)` to do its own verification. The old deployments worked by accident — whatever runtime state they had is incompatible with the new redeploys.
**Rule:** Deploy edge functions that do their own `getUser(token)` auth with `--no-verify-jwt`:
```bash
npx supabase functions deploy <fn> --project-ref <ref> --no-verify-jwt
```
Any new function added to this project must either (a) be deployed with `--no-verify-jwt` and validate the JWT itself with the service-role client, or (b) be rewritten to work with ES256 runtime verification (not yet supported for HS256-era projects).
**Applies to:** All `supabase/functions/*` deployments for this project. Check `generate-plan/index.ts` for the `getUser(token)` pattern — if the function already does that, skip runtime verification.

### L-026: Playwright `browser_wait_for` on ambient text gives false positives
**Bug:** During Phase 22 UAT I clicked "Generate Plan" then called `browser_wait_for({text: "Generated"})` to wait for completion. It returned immediately because the page already had "Generated 1h ago" text from the previous run. I believed generation had finished and queried the DB — only to find no new `plan_generations` row, which misled me into thinking the edge function was broken.
**Root cause:** `browser_wait_for({text: "..."})` matches any substring present on the page, including text that was there before the action. Words like "Generated", "Loaded", "Done", "Complete" are frequently already rendered as ambient UI text (e.g., "Generated 1h ago", "Loaded 3 items"), so waiting for them is a no-op.
**Rule:** When waiting for an async UI transition, wait on a **transition-unique** signal:
- Prefer `textGone` on the pre-action state (e.g., `textGone: "Generated 1h ago"`) or disappearance of the loading button (`textGone: "Generating..."`).
- Or poll the DB / backend directly for the expected state change (`plan_generations` row created in the last N seconds).
- Never wait on generic words like "Generated", "Saved", "Done", "Loading" without first confirming they are not already present.
**Applies to:** All Playwright-based UAT on NourishPlan, especially the Plan page generation flow, recipe save flow, and any action that triggers a "completed" banner.

### L-027: Subagent prompts for parallel GSD execution must include explicit feature-preservation lists
**Bug:** L-020 recurred again during Phase 22 Wave 1 — the 22-06 executor agent deleted the AIRationaleTooltip feature from `SlotCard.tsx` (50 lines) and truncated 7 other unrelated files while implementing a timeout fix. Wave 2 (with strengthened prompts listing specific features to preserve) had ZERO contamination, proving the warning is load-bearing.
**Root cause:** L-020 says "review every merge for unrelated file modifications" but that's a post-hoc cleanup. The root cause is that executor agents regenerate large portions of files from scratch because they don't know which existing features matter. A generic "don't touch unrelated files" instruction is ignored; a specific list of features to preserve is not.
**Rule:** When spawning a GSD worktree executor agent that will modify a file containing prior work (especially `PlanGrid.tsx`, `generate-plan/index.ts`, `SlotCard.tsx`, or any file that has been modified by 3+ previous phases), include in the prompt:
1. A `<critical_l020_warning>` block naming the EXACT features the agent must NOT remove (e.g., "useNavigate + supabase imports for recipe suggestion handler", "AIRationaleTooltip wiring", "WALL_CLOCK_BUDGET_MS constant", "capitalize() helper", "pass2Completed flag").
2. An explicit "use Edit tool, never Write tool" instruction for any file >200 lines.
3. The list of files explicitly in scope, with the understanding that all other files are forbidden.
The warning must reference specific symbols/features by name — generic "don't truncate" is not enough.
**Applies to:** Every `Task(subagent_type="gsd-executor", ...)` call that targets a file touched by a previous phase. The risk scales with the age of the file and the number of prior phases that have modified it.

### L-028: Playwright MCP snapshot tool is too slow to catch transient UI like 8-second auto-dismiss toasts
**Bug:** During Phase 26 live UAT I clicked "Mark as Cooked", then ran `browser_wait_for({text: "Save leftover portion", time: 10})`. It timed out after 30s even though the receipt DID render — the receipt's `setTimeout(onClose, 8000)` auto-dismiss fired between the MCP tool's polling intervals. I initially thought the feature was broken and went looking for deploy/cache issues that didn't exist.
**Root cause:** The Playwright MCP `browser_snapshot`, `browser_wait_for`, and `browser_click` each round-trip through a JSONL protocol layer that adds ~1-3s latency per call. A UI element with an 8s visibility window can render and dismiss entirely within that window — the snapshot tool never catches it. Spend-log writes succeed in the DB (provable via REST API) but the UI evidence is gone by the time the next snapshot runs.
**Rule:** For UAT of transient UI (auto-dismissing toasts, snackbars, flash messages, receipts with setTimeout-based close) use `browser_evaluate` with an inline click-then-synchronously-capture-state pattern, not `browser_click` + `browser_wait_for`. Example:
```js
browser_evaluate(`() => {
  const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Mark as Cooked');
  btn.click();
  return new Promise((resolve) => {
    let tries = 0;
    const check = setInterval(() => {
      tries++;
      const receipt = document.querySelector('[class*="fixed"][class*="bottom"]');
      if (receipt?.textContent.includes('Cooked:') || tries >= 30) {
        clearInterval(check);
        resolve({ tries, receiptText: receipt?.innerText });
      }
    }, 100);
  });
}`)
```
This runs inside the page, polls every 100ms, and resolves as soon as the element appears — no MCP round-trip latency in the loop.
**Applies to:** All Playwright MCP UAT on transient UI. Any toast, banner, snackbar, or receipt with a `setTimeout(..., Nms)` close pattern where N ≤ 10_000. Also applies to modals that open/close in rapid sequence.

### L-029: Bash CWD drifts into a worktree after `Agent(isolation: "worktree")` spawns, silently breaking merges on main
**Bug:** During Phase 30 Wave 2 + Wave 3 execution I ran `git merge worktree-agent-<id>` from what I thought was the main working tree; git reported "Already up to date" despite the worktree branch clearly having new commits. Checking `pwd` revealed the shell cwd was `/c/Claude/nourishplan/.claude/worktrees/agent-<id>`, so I was trying to merge the worktree's branch into itself. Without the pwd check I'd have concluded the executor failed to commit.
**Root cause:** The Claude Code Agent tool with `isolation: "worktree"` sets the spawned agent's cwd to the worktree path, and subsequent orchestrator Bash tool calls in the same session can inherit that cwd (the orchestrator's shell state is persisted between Bash calls, but which directory that shell points at after a worktree-isolation Agent call is not guaranteed to be the repo root).
**Rule:** After every `Agent(..., isolation: "worktree")` call, the first Bash command that does any git operation on the main working tree MUST explicitly `cd /c/Claude/nourishplan && <cmd>` (or use `git -C /c/Claude/nourishplan <cmd>`). Treat `pwd` as unknown after any worktree Agent spawn. When a `git merge` returns "Already up to date" and you expected new commits, run `pwd` before doing anything else — that's almost always the cause.
**Applies to:** Any orchestrator flow that spawns worktree-isolated executors (`/gsd-execute-phase`, `/gsd-execute-plan` when parallel, any custom Agent call with `isolation: "worktree"`). Affects `git merge`, `git worktree remove`, `git branch -D`, and every Bash tool call that writes to a shared file (STATE.md, ROADMAP.md, .env.local).

### L-030: STATE.md `milestone:` frontmatter field goes stale across milestone boundaries
**Bug:** Phase 30's post-completion STATE.md still listed `milestone: v1.1` / `milestone_name: UI polish and usability improvements`, even though phases 16-30 (v2.0 AMPS + v2.0 gap closure) had all shipped since v1.1 closed. PROJECT.md's "Current Milestone" header correctly said v2.0, so the two drifted. The user caught this; otherwise a downstream orchestrator routing on STATE.md's milestone field would have made a wrong decision.
**Root cause:** `phase.complete` (and the subagent flows that update STATE.md after a phase finishes) only touches progress counters, `stopped_at`, and `last_updated` — not the `milestone:` or `milestone_name:` fields. Those are written once by `/gsd-new-project` / `/gsd-new-milestone` and not refreshed by `/gsd-complete-milestone` unless the user runs it explicitly.
**Rule:** Never treat STATE.md's `milestone:` frontmatter as authoritative for "current milestone" — it is historical. The authoritative source is (in priority order): (1) PROJECT.md "Current Milestone: vX.Y …" header, (2) the most recent `## vX.Y — Phase Details` section in ROADMAP.md. When closing a phase whose number does not fit the STATE.md milestone's range, proactively reconcile the `milestone:` / `milestone_name:` fields as part of the close, and surface the discrepancy to the user.
**Applies to:** Phase close protocols, milestone archive decisions, any reporting that references "current milestone" (progress commands, audit commands, onboarding docs).

### L-031: `.env.local` is invisible inside worktree-isolated executors, so plans that read it must run sequentially on main
**Bug:** When planning Phase 30 Wave 4 (the Playwright E2E spec that reads `CLAUDE_TEST_MEMBER_PASSWORD` and `VITE_SUPABASE_URL`), I nearly spawned it with `isolation: "worktree"` like the other plans. A worktree-isolated agent would have found an empty env because the seed script had written `CLAUDE_TEST_MEMBER_PASSWORD` to the main repo's `.env.local` only.
**Root cause:** `git worktree add <path>` populates the new working tree from tracked files. `.env.local` is gitignored (see `.gitignore`), so it never appears inside the worktree. The same applies to any gitignored file: local secrets, local node_modules patches, dotfiles deliberately left out of the repo. Worktree executors silently see an empty / missing version of these files.
**Rule:** Any plan whose tasks read or write `.env.local` (or any gitignored file) MUST run sequentially on the main working tree, not under `isolation: "worktree"`. When dispatching such a plan from `/gsd-execute-phase`, spawn the Agent WITHOUT the `isolation` parameter and tell the executor it is running in "sequential mode on main". Plan authors should flag this with a `files_read_gitignored` hint in frontmatter (or similar) so the orchestrator can route correctly.
**Applies to:** Plans that run Playwright/Cypress against live services, plans that invoke admin-SDK Supabase scripts reading service-role keys, plans that read any `.env*` file or locally-generated config. Symptom in the field: spec exits with `undefined` env vars or "Missing SUPABASE_URL" inside a worktree run that passed locally on main.


### L-032: Supabase `onConflict` target must exactly match a UNIQUE index's columns, including function-based indexes
**Bug:** `useDietaryRestrictions.ts:55` called `.upsert(row, { onConflict: 'household_id,member_user_id' })` against `dietary_restrictions`. Every save returned 400 — open since Phase 20 (2026-04-22), caught in v2.0 UAT sprint Pass 1.
**Root cause:** Migration 024 defines the uniqueness with a **functional** expression — `create unique index ... on dietary_restrictions(coalesce(member_user_id::text, member_profile_id::text))` — not with a plain column list. Postgres requires `ON CONFLICT` targets to match the exact column list (or expression) of an existing unique constraint/index. A two-column composite like `(household_id, member_user_id)` has no matching index, so the upsert fails before it can decide INSERT vs UPDATE.
**Rule:** Before writing `.upsert(row, { onConflict: 'a,b' })` in a Supabase client hook, open the migration that creates the target table and read the `CREATE UNIQUE INDEX` / `UNIQUE (...)` lines verbatim. If the uniqueness is enforced by a functional/partial/expression index, do NOT use upsert with a column-list onConflict — PostgREST cannot target function-based indexes by column names. Instead: (a) add a matching plain-column unique index in a migration, or (b) replace the upsert with an explicit query-then-update-or-insert pattern in the hook (cheaper — no migration). Preferred is (b) unless another caller also needs upsert semantics.
**Applies to:** Every `.upsert(..., { onConflict })` call in `src/hooks/*.ts`. Specifically check any table whose migration defines uniqueness via `CREATE UNIQUE INDEX ... ON tbl(expr)` rather than `UNIQUE(col, col)` — e.g., `dietary_restrictions` (migration 024), and scan other phase-ship migrations for the same pattern before trusting existing upsert code.


### L-033: Edge functions that wrap recipes in `meals` rows must also insert the recipe `meal_items` row
**Bug:** A full week of generated plans showed "0 kcal" on every slot card. `meals` rows existed for each plan slot, but `meal_items` was empty for those meals — so `slotNutrition` (which sums `meal_items[].calories_per_100g * quantity_grams / 100`) returned 0 for every slot.
**Root cause:** `supabase/functions/generate-plan/index.ts` had a meal pre-fetch/create loop that inserted `meals` rows but never the wrapping recipe `meal_items` row. The frontend's `useGetOrCreateMealForRecipe` (in `src/hooks/useMeals.ts`) DID insert one, but the edge function path bypassed that helper and never mirrored its second insert. Result: the UI's per-100g math contract (quantity_grams=100 + per-serving macros packed into per_100g fields) was unsatisfied.
**Rule:** Whenever any code path creates a `meals` row that wraps a recipe (slot generation, batch operations, suggestion-acceptance, scheduled jobs), it MUST also insert a `meal_items` row with `item_type='recipe'`, `item_id=recipe.id`, `quantity_grams=100`, and per-serving macros computed from `sum(recipe_ingredients[].per_100g * quantity_grams/100) / recipe.servings`. The contract is: "1 meal_item with quantity_grams=100 = 1 serving of the recipe". Any path that violates this leaves slot cards, day totals, weekly nutrition reports, and member targets reading 0. When fixing such a bug, also backfill any pre-existing meals that lack the row (idempotent: query existing meal_items first, only insert missing ones).
**Applies to:** Any edge function or hook that inserts into `meals`, especially paths spawned from generation/scheduling rather than explicit user "add meal" UI flows. Currently affects `supabase/functions/generate-plan/index.ts` (fixed); audit `compute-batch-prep`, `create-recipe-from-suggestion`, and any future scheduled job that pre-creates meals.

### L-034: CORS preflight failure on a Supabase edge function usually means the function isn't deployed
**Bug:** Batch prep modal showed "No prep ahead needed" with browser console errors: "Access to fetch at .../functions/v1/compute-batch-prep blocked by CORS policy: Response to preflight request doesn't pass access control check: It does not have HTTP ok status." The fix wasn't a CORS code change — the function had correct CORS handling all along.
**Root cause:** `compute-batch-prep` was implemented in source but never deployed to the Supabase project. An undeployed function URL returns a 4xx (no OPTIONS handler), which the browser surfaces as a CORS error rather than a 404, masking the actual issue. `npx supabase functions list` shows what is deployed; the function was simply absent.
**Rule:** When a Supabase edge function call fails with a CORS preflight error in the browser, check `npx supabase functions list --project-ref <ref>` first — do not start editing CORS headers. If the function is missing, deploy it: `SUPABASE_ACCESS_TOKEN=... npx supabase functions deploy <name> --project-ref <ref>`. Confirm deploy with a direct `curl -i -X OPTIONS <function-url>` (expect 200 with `Access-Control-Allow-Origin: *`). Only once the function is provably reachable should CORS code be touched.
**Applies to:** Any new edge function added to `supabase/functions/` that hasn't been deployed yet, and any session resuming work where the deploy state is uncertain. Symptom in the field: CORS-flavoured errors in the browser console paired with `net::ERR_FAILED` on the actual POST.

### L-035: TanStack Query invalidations after a mutation must cover every distinct cache key prefix the mutation affects
**Bug:** Clicking "Regenerate list" on /grocery successfully wrote 188 grocery_items in the DB, but the UI showed "no ingredients to shop for" until a hard reload. Realtime subscription was set up but unreliable in this case; the user-facing answer was "regenerate appears broken".
**Root cause:** `useGenerateGroceryList.onSuccess` invalidated `['grocery', householdId]`, which matches `queryKeys.grocery.list` (key prefix `['grocery', ...]`) but does NOT match `queryKeys.grocery.items` (key prefix `['grocery-items', listId]`). Two flat string prefixes diverge despite being conceptually the same domain. Without the second invalidation, the items cache remained stale and the page rendered the empty pre-mutation snapshot.
**Rule:** When writing `.onSuccess` for a mutation, list every cache key prefix the mutation invalidates — explicitly. Audit `src/lib/queryKeys.ts` for the domain you're touching: if there are multiple distinct prefixes (`grocery` vs `grocery-items`, `meals` vs `meal-plan-slots`, `recipes` vs `recipe-ingredients`), invalidate ALL of them. Never assume "domain prefix invalidation" cascades — TanStack Query matches keys array-position-by-array-position, and `['grocery', ...]` will not match `['grocery-items', ...]`. When in doubt, prefer `queryClient.invalidateQueries({ queryKey: queryKeys.grocery.items() })` with no listId (matches all listIds) over a hand-rolled prefix.
**Applies to:** Every mutation hook in `src/hooks/use*.ts` whose target table is read by more than one query hook. Audit candidates: `useGenerateGroceryList`, `useDeleteRecipe` (recipes vs recipe-ingredients vs ai-tags), `useUpdateMealPlan` (meal-plan vs meal-plan-slots).

### L-036: Every recipe-creating code path must set `meal_types`, or it creates planner "wildcards"
**Bug:** AI plan generation placed slot-inappropriate meals (e.g. "Perfect Ramen Eggs", tagged Dinner, assigned to Breakfast). Root cause was twofold: too few breakfast recipes AND 31 legacy recipes with empty `meal_types`. `generate-plan` treats `meal_types=[]` as "eligible for ANY slot" (a soft preference, not a hard filter), so untagged recipes polluted breakfast. A contributing source: `create-recipe-from-suggestion` created recipes but never set `meal_types`, minting new wildcards on every use.
**Root cause:** `meal_types` (migration 032) is consumed by `generate-plan` as a soft slot-matching preference where `[]` means unrestricted. `import-recipe` tags it correctly, but `create-recipe-from-suggestion` (and any pre-032 recipe) left it empty — so slot-matching silently degraded as untagged recipes accumulated.
**Rule:** Any code path that INSERTs a `recipes` row (edge functions, hooks, scheduled jobs, suggestion-acceptance, gap-fill) MUST set `meal_types` to the appropriate slot(s), never leave it defaulted to `{}`. When generating recipes for a known slot, tag with exactly that slot. When the slot is unknown, classify before insert (reuse `import-recipe`'s rules: "Never put soups, stews, curries, or chili in Breakfast"). Treat `meal_types=[]` as a bug to be backfilled, not a valid steady state. Fixed paths: `create-recipe-from-suggestion`, new `recipe-supply`. Audit any future recipe-inserting code.
**Applies to:** `supabase/functions/*` that insert recipes, `src/hooks/useRecipes.ts` (`useCreateRecipe` creates a bare row — acceptable only because the recipe builder is the next step; if that flow ever auto-plans, it must tag first), and the plan generator's reliance on tagged supply.

### L-037: Supabase edge-function deploys from the harness need an explicit fresh `sbp_` PAT — `supabase login` is not enough
**Bug:** `supabase functions deploy` returned 401 even after the user ran `npx supabase login` successfully. Both the Bash and PowerShell tool shells failed identically. Separately, sourcing `.env.local` in Bash corrupted the token with a trailing `\r`, and the existing `.env.local` `SUPABASE_ACCESS_TOKEN` had silently expired (401 on the Management API).
**Root cause:** Two compounding issues. (1) `supabase login` stores credentials in the OS keyring (Windows Credential Manager), which the harness's non-interactive tool shells cannot read — so the CLI falls back to no token and 401s, even though the user's own interactive shell works. (2) `.env.local` on Windows has CRLF line endings; `set -a; . ./.env.local` leaves `\r` on each value, so `SUPABASE_ACCESS_TOKEN=sbp_xxx\r` is rejected. (3) Personal access tokens rot and there is no warning until a 401.
**Rule:** To deploy edge functions / run `db push` / hit the Management API from harness tool calls, use an explicit fresh personal access token (`sbp_…`) exported as `SUPABASE_ACCESS_TOKEN` for that command — do NOT rely on `supabase login`'s keyring session (invisible to non-interactive shells). Always strip CR when sourcing `.env.local` in Bash: `eval "$(tr -d '\r' < .env.local | grep -E '^VAR=')"`. If any Supabase API/CLI call 401s, suspect (a) expired token, (b) CRLF-corrupted token, or (c) keyring-only session before touching anything else. Validate a token with `curl -s -H "Authorization: Bearer $TOKEN" https://api.supabase.com/v1/projects`.
**Applies to:** Any session deploying `supabase/functions/*`, running migrations, or calling `https://api.supabase.com/v1/*` from Bash/PowerShell tools on this Windows machine. Note `SUPABASE_SERVICE_ROLE_KEY` (an `sb_secret_…` key) is separate and still works for PostgREST/GoTrue admin even when the management PAT is dead — use it for direct DB reads/writes and admin user ops as a fallback.

### L-038: LLM "strong preference" prompt instructions are not constraints — enforce hard rules in deterministic code
**Bug:** After classifying recipes and ensuring breakfast supply, `generate-plan` STILL placed a Dinner-only recipe ("Perfect Ramen Eggs", `meal_types=['Dinner']`) into Breakfast slots — on multiple days, with 8 breakfast-tagged recipes available and zero fallback reuse. The Pass-2 system prompt said "STRONGLY prefer recipes whose meal_types contains the slot… Only use a non-matching recipe when no slot-matching recipe is available." The model (Sonnet) simply ignored it.
**Root cause:** A soft, prose-level preference in an LLM prompt is advisory; the model violates it even when compliance is trivially possible. There was no deterministic enforcement layer — the AI's assignment was written to the DB verbatim. The earlier design deliberately chose "strong preference + classify" over a hard filter; live evidence disproved that choice.
**Rule:** Any correctness invariant that a user will judge as "obviously wrong" (a dinner at breakfast, an allergen in a meal, a recipe in a slot it isn't tagged for) MUST be enforced in deterministic code, not left to a prompt instruction. Pattern: after the LLM produces assignments, run a validation/repair pass that re-checks each assignment against the hard rule and corrects it (swap to a compliant option, else drop) before persisting. Prompt preferences are fine for soft/aesthetic choices (variety, tier mix); never rely on them for invariants. When a user reports "the AI still did X despite the prompt saying not to," do not strengthen the prompt — add a code guardrail. (Implemented: slot guardrail in `generate-plan` before the `meal_plan_slots` upsert.)
**Applies to:** `supabase/functions/generate-plan/index.ts` (slot-matching, allergen/won't-eat avoidance, locked-slot protection — all should have deterministic backstops, not just prompt rules), and any future LLM-driven assignment/selection where output is persisted without validation.

### L-039: AI meal_type classification over-tags — Breakfast needs strict criteria and a slot-count cap
**Bug:** The `recipe-supply` classify backfill tagged "Roti (Chapati)" (a flatbread/side) as `['Breakfast','Lunch','Dinner']` — three slots, including Breakfast — so the planner legitimately served roti for breakfast. The classify prompt allowed multi-slot tagging and gave only a weak Breakfast exclusion ("never soups/stews/curries/chili").
**Root cause:** Classification prompts default to over-inclusion: when unsure, the model adds more slots. "Allow two when flexible" with no hard cap let it assign three; the Breakfast exclusion list was too narrow (didn't cover breads, flatbreads, biscuits, plain sides), so savory non-breakfast items leaked into Breakfast.
**Rule:** Meal-slot classification prompts must (a) cap slots — "exactly one for most; two only when genuinely flexible; never three", and (b) define Breakfast by an ALLOW-list of genuine breakfast foods (eggs, oats, yogurt/smoothie, pancakes/waffles/French toast, breakfast pastries/wraps, cereal/granola) with an explicit DENY-list (breads, flatbreads like roti/naan, biscuits, sides, mains, soups, stews, curries, chili). Apply the same rules in BOTH `import-recipe` and `recipe-supply` classify so tags stay consistent. Consider a deterministic post-classification sanity check for obvious mismatches. When fixing existing bad tags, PATCH them directly — re-running classify only touches untagged (`meal_types=[]`) recipes, so already-mistagged rows are skipped.
**Applies to:** `supabase/functions/recipe-supply/index.ts` (classify mode), `supabase/functions/import-recipe/index.ts` (meal_types extraction), and any future recipe meal_type tagging. Pairs with [[L-036]] (every recipe path must set meal_types) and L-038 (the generator guardrail catches residual mis-tags at plan time).

### L-040: Free-tier Supabase projects auto-pause — edge deploys fail with "status 'INACTIVE'"; restore via Management API
**Bug:** `supabase functions deploy` failed with `unexpected deploy status 404: Cannot retrieve service for project qyablbzodmftobjslgri with currect status 'INACTIVE'` even though the access token validated fine (200 on `/v1/projects`).
**Root cause:** Supabase free-tier projects pause after ~1 week of inactivity. A paused project rejects deploys, DB connections, and edge invocations; the CLI error does not say "paused".
**Rule:** If any Supabase CLI/API call fails mentioning `INACTIVE`, restore the project first: `curl -X POST -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" https://api.supabase.com/v1/projects/<ref>/restore -d '{}'`, then poll `GET /v1/projects/<ref>` until `"status":"ACTIVE_HEALTHY"` (~1–3 min) before retrying. Check status BEFORE debugging tokens/auth.
**Applies to:** Any session deploying functions/migrations or hitting the prod DB after a period of project inactivity. Project ref lives in `supabase/.temp/project-ref`.

### L-041: Edge functions can exist in the repo but never be deployed — audit the deployed list, and check in-code auth before `--no-verify-jwt`
**Bug:** Three edge functions (`analyze-ratings`, `classify-restrictions`, `delete-account`) sat in `supabase/functions/` for months without ever being deployed — Taste Insights could never populate, restriction expansion always failed, and account deletion was broken. Nobody noticed because there is no error monitoring and the failures surfaced only as silent empty states (L-034 class). Two of the three also lacked in-code caller verification, so deploying them blindly with the repo-standard `--no-verify-jwt` would have opened cross-household writes.
**Root cause:** Deployment is a manual per-function CLI step with no drift check between `supabase/functions/*` and what the platform actually runs; and the `--no-verify-jwt` convention assumes every function does its own JWT + household-membership check, which nothing enforces.
**Rule:** When auditing or adding edge functions, diff the deployed list against the repo: `curl -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" https://api.supabase.com/v1/projects/<ref>/functions` vs `ls supabase/functions/`. Before deploying ANY function with `--no-verify-jwt`, verify it (a) resolves the caller via `adminClient.auth.getUser(token)` and (b) checks `household_members` membership for any household-scoped read/write. A function that was never deployed has also never been smoke-tested — invoke it once with a real user token before calling it done.
**Applies to:** `supabase/functions/*`, any session adding or auditing edge functions, and the deploy checklist.

### L-042: Node 25's built-in localStorage shadows jsdom's and breaks vitest
**Bug:** All theme.test.ts tests failed with `TypeError: localStorage.clear is not a function`. Node v25 ships a global `localStorage` that is a non-functional stub unless `--localstorage-file` is set; in the vitest jsdom environment it shadows jsdom's working implementation.
**Root cause:** Node runtime global takes precedence over the jsdom environment global; the stub has no `clear`/`setItem` methods.
**Rule:** `tests/setup.ts` defines a Map-backed `localStorage` on `globalThis` (mirroring the existing `matchMedia` mock). If storage-related tests fail with "not a function" after a Node upgrade, suspect runtime-global shadowing before blaming the test or source.
**Applies to:** `tests/setup.ts`, vitest runs after Node version changes.

### L-043: Supabase Management API returns secret DIGESTS, not values; per-household edge-fn work needs admin-minted sessions
**Bug:** Planned to read `ANTHROPIC_API_KEY` via `GET /v1/projects/<ref>/secrets` to run a cross-household backfill locally — the endpoint returns SHA-256 digests (64-hex), not plaintext, so the plan was impossible.
**Root cause:** The secrets endpoint is for existence/rotation checks, not retrieval; secret values are only available inside deployed functions via `Deno.env`.
**Rule:** For admin work that must run per-household through an edge function (e.g. `recipe-supply` classify), mint a session for a member of that household instead: `POST /auth/v1/admin/generate_link` (type `magiclink`, service key auth) → take `hashed_token` → `POST /auth/v1/verify` (`{type:'magiclink', token_hash}`, anon key) → use the returned `access_token` to invoke the function. Works for any household without exposing secrets.
**Applies to:** cross-household data backfills, admin scripts, any "run this AI function for every household" task.

### L-044: Never `taskkill //IM node.exe` on this machine — the Claude Code harness itself runs on node
**Bug:** Attempted to stop a dev server with a broad `taskkill //F //IM node.exe` — which, had the filter matched, would have killed the harness session mid-task.
**Root cause:** Vite, vitest, edge tooling AND the agent harness are all node processes; image-name kills are indiscriminate.
**Rule:** Kill dev servers by port, never by image name: `Get-NetTCPConnection -LocalPort <port> -State Listen` → `Stop-Process -Id (…OwningProcess)`. Same for any long-running local server.
**Applies to:** stopping `npx vite`, vitest watchers, preview servers on Windows.

### L-045: Unlayered CSS in global.css silently overrides ALL Tailwind utilities — `.paper > *` flattened every fixed overlay
**Bug:** BarcodeScanner, QuickScanMode, and AddInventoryItemModal used `fixed inset-0 z-50` but rendered in document flow at the bottom of the page (computed `position: relative; z-index: 1`), because they were direct children of the page's `.paper` div.
**Root cause:** Tailwind 4 puts utilities in a cascade `@layer`; the raw rules in `global.css` are unlayered, and unlayered CSS beats layered CSS regardless of specificity or source order. `.paper > * { position: relative; z-index: 1 }` (the grain-lift rule) therefore outranked the `fixed` utility on direct children. Modals nested deeper in the page were unaffected, which made the bug look component-specific.
**Rule:** Any raw rule in `global.css` that sets a property Tailwind utilities also set (position, z-index, color, display …) must either be scoped to exclude utility carriers (e.g. `.paper > *:not(.fixed)`) or moved into an `@layer`. When a Tailwind class "doesn't work", check computed styles for an unlayered override before touching the component.
**Applies to:** `src/styles/global.css`, any modal/overlay rendered as a direct child of a `.paper` page container.

### L-046: Deterministic post-pass repairs must honor new AI soft constraints
**Bug:** The new leftover→Lunch rule worked in Pass 2 (model placed the leftover's source recipe at Lunch with a 'Uses up leftover' rationale) but the plan that persisted had it replaced with "Slot-corrected to a Lunch recipe" — the deterministic meal_types guardrail that runs after all AI passes swapped it out, because leftover source recipes are almost always Dinner-tagged.
**Root cause:** generate-plan has deterministic repair layers (slot-type guardrail, rationale-preserving merge) that run AFTER the prompts; a behavior added only at the prompt level can be silently undone by them, and the failure only shows up in end-to-end output, not in the prompt or the model response.
**Rule:** When adding any new assignment behavior to generate-plan, grep for every post-pass mutation of `bestResult.slots` (guardrails, merges, corrections) and decide explicitly whether each one must exempt or preserve the new behavior. Validate with a real-catalog household (Sim Family), not claude-test — its 3-recipe catalog can't exercise slot competition.
**Applies to:** supabase/functions/generate-plan/index.ts, any future prompt-level planning rules.

### L-047: generate-plan's invoke stays open for the whole run — jobId arrives only at the end
**Bug:** The first pass-progress implementation polled the job via useGenerationJob(activeJobId), but activeJobId is set from the invoke response, which doesn't resolve until the run completes — so the UI showed pass 0 for the entire generation despite the edge function updating pass_count live in the DB.
**Root cause:** The generate-plan edge function creates the job row and then runs all passes inside the same request before responding. "Async generation" describes the DB job row, not the HTTP call: the client learns the jobId only when (or if — see gateway 502s) the request resolves.
**Rule:** Any client feature that needs live generation state must discover the running job independently — poll plan_generations by plan_id (latest row, status='running') while the mutation is pending. Never gate live-progress UI on the invoke response.
**Applies to:** src/hooks/usePlanGeneration.ts, PlanGrid generation UI, any future long-running edge function with a job row.

### L-048: PostgREST bulk inserts require identical keys on every row
**Bug:** A bulk INSERT into nutrition_targets with mixed rows (one with user_id, others with member_profile_id) failed with PGRST102 "All object keys must match".
**Root cause:** PostgREST builds one column list for a bulk insert from the first row's keys; rows with different key sets are rejected outright rather than null-filled.
**Rule:** When bulk-inserting rows that target either user_id or member_profile_id (or any optional-column split), include ALL columns on every row with explicit nulls.
**Applies to:** Any supabase .insert([...]) or REST bulk insert with per-row optional columns (nutrition_targets, food_logs, spend_logs).

### L-049: CSS text-transform breaks text matching in Playwright innerText checks
**Bug:** Two verification checks this session reported UI sections "not found" (`Auto-Draft Weekly Plan`, `Notifications`) even though they rendered fine — `innerText` returns the *rendered* text, and the `.eyebrow`/`.section-head` classes apply `text-transform: uppercase`, so `includes('Notifications')` missed `NOTIFICATIONS`.
**Root cause:** `element.innerText` reflects CSS text-transform; the editorial design system uppercases most labels and kickers.
**Rule:** When asserting on rendered text in this app, match case-insensitively (`/notifications/i`) or use `textContent` (which ignores text-transform). Prefer role/aria-based locators over text where possible.
**Applies to:** Any Playwright/browser_evaluate verification against pages using eyebrow/kicker/section-head/mono-uppercase styles.

### L-050: Regenerate database.gen.ts after EVERY migration, before tsc
**Bug:** After `supabase db push` applied migration 039 (reference_food_prices), tsc failed — `supabase.from('reference_food_prices')` typed the table as `never` because database.gen.ts still reflected the pre-039 schema. The client is typed from database.gen.ts, so any new table/column is invisible until the file is regenerated.
**Root cause:** `db push` changes the remote schema but does not touch the generated types; they're a separate artifact that must be regenerated in lockstep.
**Rule:** Immediately after any `supabase db push`, run `npx supabase gen types typescript --project-id qyablbzodmftobjslgri > src/types/database.gen.ts` and re-run tsc before writing code against the new schema. (Constraint-only migrations don't change types — those are exempt.)
**Applies to:** Every migration that adds/renames tables or columns; the deploy checklist.

### L-051: Name-based price matching must scope to the head noun, not "contains anywhere"
**Bug:** The reference-price matcher matched any whole-word occurrence of a key, so "chicken broth"→chicken, "corn starch"→corn, "rice vinegar"→rice, and "black pepper"→bell pepper — silently mispricing derivatives as their base commodity.
**Root cause:** A bare `\bKEY\b` contains-match has no notion of the head noun; a base word appearing as a prefix ("chicken" in "chicken broth") is a different ingredient, not a cheaper form of the same one.
**Rule:** For name→price matching, require the key to be the head noun: everything AFTER the matched key must be empty or only prep descriptors (a fixed stoplist), and drop collision-prone bare one-word aliases ("pepper"). Keep the Deno-inlined copy in `generate-plan` in sync with `src/utils/referencePrices.ts`.
**Applies to:** `src/utils/referencePrices.ts`, `supabase/functions/generate-plan/index.ts` (inlined matcher), any future fuzzy ingredient/product lookup.

### L-052: A skip-guard that counts any row blocks retries when rows are written up front
**Bug:** Auto-draft skipped a household when `plan_generations` had ANY row for the plan. Since `generate-plan` inserts its row as `status='running'` before doing work, a single failed run left a row that made every later day skip with "already generated" — the household permanently lost that week's draft.
**Root cause:** The guard conflated "an attempt exists" with "a successful result exists." Rows created optimistically at the start of an operation can't be used as proof of completion.
**Rule:** Gate idempotency/skip checks on a SUCCESSFUL terminal state (`status in ('done','partial')`), never on mere row existence, whenever the row is inserted before the work finishes.
**Applies to:** `supabase/functions/scheduled-tasks/index.ts`, any "already did this" guard against a table whose rows are written pre-completion.

### L-053: Browser-then-DB two-step subscribes can desync; roll back the first step on failure
**Bug:** `subscribeToPush` subscribed the browser first, then upserted the DB row. If the upsert failed, the browser stayed subscribed, so `getPushStatus` reported "subscribed" and the UI showed "Enabled" with no server row — permanently zero notifications, no retry path.
**Root cause:** Two independent side effects (browser subscription, DB row) with no compensating action when the second fails, and a status check that reads only the first.
**Rule:** When a flow performs an external side effect then persists it, roll back the side effect if persistence fails (`await subscription.unsubscribe()` before rethrow). Order teardown the opposite way (kill the live thing first, then delete its record).
**Applies to:** `src/lib/push.ts`, any subscribe/register-then-store or delete-then-unregister pair.

### L-054: Inline fixed-position modals get trapped under later z-index:1 siblings — portal to body
**Bug:** ResetWeekMenu's confirmation modal rendered `position:fixed; z-index:50` but the Generate/Batch-prep button bar painted and hit-tested ABOVE it — Playwright couldn't click "Clear meals" because the batch-prep button intercepted the pointer. TemplateManager's Save/Load modals had the same latent bug.
**Root cause:** PlanPage content wrappers compute `position:relative; z-index:1` (editorial paper styling), each creating a stacking context. A fixed z-50 element inside an EARLIER z-1 context paints below a LATER z-1 sibling context regardless of its own z-index — z-index only competes within the same stacking context.
**Rule:** Never render a fixed-position overlay inline inside page content in this app — always `createPortal(<overlay/>, document.body)`. When a click "should work" but an unrelated element intercepts it, check ancestor stacking contexts (`position`+`z-index`, `transform`, `filter`, `opacity<1`) before blaming the event handler.
**Applies to:** Every modal/overlay component under `src/components/**`; verifying clicks with Playwright on pages using the editorial paper wrappers.

### L-055: Derive weekday-from-day_index from the plan's weekStart DATE, never from week_start_day config
**Bug:** A plan started on a custom non-Sunday date showed day labels Sun–Sat while the dates ran Jul 22–28, and schedule chips/exceptions mapped to the wrong weekday. Same class as the generate-plan day_of_week/day_index conflation fixed earlier the same day — five UI components (DayPills, DayCard, DesktopPlanGrid, PlanGrid, DayScheduleModal) had the identical `(weekStartDay + dayIndex) % 7` pattern.
**Root cause:** `households.week_start_day` is a preference for computing the DEFAULT week start; a plan's `week_start` can be any date (NewWeekPrompt custom start). Mapping day_index→weekday through the config silently breaks whenever the two disagree.
**Rule:** Anywhere a day_index needs a weekday (labels, schedule lookups, day_of_week keys), use `dayOfWeekFor(weekStart, dayIndex)` from `src/utils/mealPlan.ts` (in Deno: `(new Date(weekStart+"T00:00:00Z").getUTCDay() + i) % 7`). `week_start_day` is only for getWeekStart/getOrderedDays (default-week + pattern-grid ordering). Grep for `weekStartDay +` before shipping any new week-rendering code.
**Applies to:** All plan-week rendering components, generate-plan, any future week-keyed feature (grocery-by-day, cook reminders).

### L-056: Supabase CLI v3 refuses production deploys from agent shells without `--yes`
**Bug:** `npx supabase functions deploy generate-plan ...` failed with `HostedMutationConsentRequiredError: Confirmation required ... This run can't ask because it is running in agent mode. Nothing was changed.`
**Root cause:** `npx supabase` resolved to CLI v3.1.0, which requires interactive consent for any hosted/production mutation and detects non-interactive agent shells.
**Rule:** When the user has approved a deploy (or the "always deploy" preference applies), pass `--yes` to `supabase functions deploy` / `db push`. Never add `--yes` to a mutation the user hasn't approved. Note also that `--project-ref` is deprecated in v3 in favour of `--remote=<ref>`.
**Applies to:** Every Supabase CLI command that changes the hosted project, run from harness tool calls.

### L-057: Parse-check edge functions before deploying — tsc/vitest don't cover them
**Bug:** Commit d6828cf added `const memberCount` inside a `generate-plan` block that already declared it. All 436 tests and `tsc -b` passed, the function deployed "successfully", and production returned `BOOT_ERROR` (plan generation down) until a later agent noticed the duplicate.
**Root cause:** `supabase/functions/**` sits outside the app tsconfig, there is no local Deno, and `supabase functions deploy` uploads without type-checking. The vitest edge-function tests read source as text, so nothing ever parsed the file. The post-deploy check only looked at the client bundle, not the function.
**Rule:** Before every `supabase functions deploy <fn>`, run `npx -y esbuild@0.24.0 supabase/functions/<fn>/index.ts --loader:.ts=ts --log-level=error > /dev/null && echo PARSE_OK` and deploy only on PARSE_OK. After deploying, probe it with `curl -s -X POST https://<ref>.supabase.co/functions/v1/<fn> -H "Content-Type: application/json" -d '{}'`. A validation error means it booted; `BOOT_ERROR` means roll back or fix immediately.
**Applies to:** Every edge-function edit and deploy, especially `generate-plan`.

### L-058: `result.data ?? []` on a safety-critical read fails open
**Bug:** `generate-plan` read `nutrition_targets` as `nutritionResult.data ?? []`. A failed read became "no targets", so a pregnant member's plan would skip every pregnancy safety layer silently. Separately, `MemberTargetsPage` fetched the target before `memberType` was known; the detail query key omits memberType, so a null fetched under the wrong column was cached and an adult saw (and could save) an empty profile.
**Root cause:** The `?? []` default treats an error and an empty result the same. A query key that omits an input the queryFn branches on lets a wrong-input result be cached under the right key.
**Rule:** For any read that switches on a safety rule (pregnancy, allergens, won't-eat), check `.error` explicitly and fail safe: apply the rule and record that the state was unknown. Never let a query run before every input its queryFn branches on has loaded when that input is not in the key: pass `undefined` for the id until it has, and render the loading state.
**Applies to:** `supabase/functions/generate-plan/index.ts` parallel reads; any hook whose queryFn branches on an argument not in `queryKeys.*`.

### L-059: A mandatory check must not be gated on an unrelated "did it improve" metric
**Bug:** Pregnant households' plans always came back "Not pregnancy-safety checked" with breakfasts/snacks empty. The forced safety re-check was only accepted if it reported no more violations than before; the model also lists non-safety notes ("no breakfast recipes"), so every re-check was discarded. Separately, the ~30-recipe AI shortlist picked zero Breakfast/Snacks recipes from a 133-recipe catalog, and the pregnancy-only swap pool (shortlist-only) then had nothing to fill those slots with.
**Root cause:** Reused the correction-pass acceptance rule (fewer violations) for a pass whose purpose is mandatory verification; and trusted an AI shortlist to cover every slot type.
**Rule:** Accept a mandatory verification pass on "it returned a usable answer", never on an unrelated quality metric. Any AI pre-filter that narrows a candidate pool must be topped up deterministically so every required category (slot type) has candidates. When narrowing a fallback pool for safety, check what it leaves for each category on a large real catalog.
**Applies to:** supabase/functions/generate-plan (shortlist, verify passes, guardrail pools); any multi-pass AI pipeline with a forced pass.

### L-060: Supabase CLI `db push` now defaults to the LOCAL stack — pass `--remote`
**Bug:** `npx supabase db push --yes` failed with `DbConnectError ... 127.0.0.1:54322` ("Target: local stack") even though the project is linked; the same command had pushed migration 041 earlier.
**Root cause:** A newer CLI changed the default target of `db push` to the local Docker stack; the linked project now needs an explicit flag.
**Rule:** Push migrations with `npx supabase db push --remote --yes` (token from `.env.local` per L-048/L-056). Read the "Target:" line in the output before trusting a push. For edge functions, also run `npx -y deno check <fn>/index.ts` before deploying — it catches out-of-scope variables that a syntax-only esbuild check (L-057) misses.
**Applies to:** Every migration push and edge-function deploy from agent shells.

### L-061: An edge-function deploy can fail silently in a loop — confirm "Deployed Functions."
**Bug:** Three `supabase functions deploy` calls in a `for` loop printed a JSON line starting `{"target":...` (an error object) instead of the usual success JSON; I read it as success, and an end-to-end test then ran the previous planner version and looked like a logic bug.
**Root cause:** Trimming output with `tail -1 | cut` hid the error, and nothing checked the result.
**Rule:** After every deploy, grep for `"message":"Deployed Functions."` and treat anything else as a failure; deploy functions one at a time. If an end-to-end result contradicts a passing local test of the same logic, suspect a stale deployment before the code.
**Applies to:** All `supabase functions deploy` calls from agent shells.


### L-062: Service-key reads across real households are blocked from agent shells
**Bug:** A read-only script that used `SUPABASE_SERVICE_ROLE_KEY` to list every household's schedule rows (to check how a rule change would affect real data) was denied by the harness as unauthorized access, mid-verification.
**Root cause:** The service key bypasses RLS, so a query with it reads other people's household data. The harness treats that as off limits unless the user has allowed it, even for a read-only check.
**Rule:** Do not plan a verification step that needs the service key against real households. Verify through the test accounts in the browser (sim-family / claude-test), and if a change's effect depends on real data you cannot see, say so in the report and tell the user what to look at. The sim harness (`scripts/sim-month.ts`) on the Sim Family household is the only place the service key is expected.
**Applies to:** Any pre-deploy data audit, backfill dry run, or "does anyone have rows like X" check.

### L-063: A live smoke test only proves the branches its fixture can reach
**Bug:** The planned live check for packed portions used Sim Family, which had one adult and two children. Marking that adult Packed resolves to "nobody home can cook", which takes the Eat path — the new packed-portion write and name lookup would never have run, and the test would have passed anyway.
**Root cause:** Chose the fixture by habit (L-046) without tracing which branch its roster reaches in the new logic.
**Rule:** Before a live validation, trace the fixture through the new code and name the row you expect to see (column and value). If the fixture cannot reach the new branch, change the fixture first. Sim Family now has a managed adult ("Sim Partner") so one adult can be away or packed while another cooks.
**Applies to:** Every Sim Family / claude-test validation of schedule, roster, or per-member logic.

### L-064: Adding fields to an AI JSON schema can push the reply past max_tokens — and a cut-off reply still "looks" like JSON
**Bug:** Discover returned "Invalid AI suggestion format" every time. Commit 8bfa17a added `display_amount`/`display_unit` to every generated ingredient; six recipes then needed about 10,000 output tokens against `max_tokens: 8192`. The reply was cut mid-recipe, the greedy `/\[[\s\S]*\]/` still matched up to an inner `]`, and `JSON.parse` threw. Asking for 2 worked, asking for 6 failed.
**Root cause:** Output size was never re-checked when the schema grew, `stop_reason` was ignored, and one long reply (62–77 s) also sat close to the free-tier edge worker's 150 s wall clock (a back-to-back run returned HTTP 546).
**Rule:** When a prompt's output schema grows, re-measure a full-size call (the largest count the UI sends) before shipping. Any function that asks for a list must (a) log `stop_reason === "max_tokens"`, (b) parse with `parseJsonObjects` from `_shared/jsonArray.ts`, which returns the complete items before a cut, and (c) split long lists into small parallel requests (`generateRecipeObjects` in recipe-supply: 2 recipes per call, ~29 s for six) rather than raising `max_tokens`. Reproduce AI-function bugs with a user-level login to a test account and vary the count.
**Applies to:** `supabase/functions/recipe-supply` (preview, discover), `create-recipe-from-suggestion`, `import-recipe`, `ingredient-units`, `parse-inventory`, and any prompt using `DISPLAY_UNIT_RULES`.

### L-065: A browser check that "nothing changed" must first prove the action ran
**Bug:** After deploying table-aware grocery quantities, a Playwright click on "Regenerate list" left every quantity identical to the baseline. The first reading was "no change"; the list's `generated_at` showed it had never regenerated — the button opens a Confirm step. A second attempt clicked Confirm before the dialog had rendered and again read the old list.
**Root cause:** Compared outputs without checking a signal that the action itself happened, and used a fixed short wait before a follow-up click.
**Rule:** For any before/after check, read a signal that only the action can change (`grocery_lists.generated_at`, a job row, a new id) before comparing results, and wait on the dialog or value itself rather than a fixed delay. After a frontend deploy, also unregister the service worker, clear caches and confirm the bundle hash, or the old client is what gets tested.
**Applies to:** Playwright verification of the grocery list (Regenerate has a Confirm step), plan generation, and any flow with a confirmation dialog.

### L-066: `\n` inside a heredoc patch script arrives as a real newline in this harness
**Bug:** Node patch scripts written through a quoted Bash heredoc silently failed to match source lines containing `"\n"`, and one replacement wrote a string literal broken across two lines into an edge function. The esbuild parse check (L-057) caught it before deploy.
**Root cause:** By the time the script file is written, `\n` in the heredoc body has become an actual newline, so both the search text and the replacement differ from what was typed. (Observed twice; where in the tool chain the unescaping happens was not traced.)
**Rule:** Never put text containing backslash escapes (`\n`, `\t`, regex escapes) through a heredoc-generated script. Use the Edit tool for those lines. Keep running the parse check after every scripted edit to an edge function.
**Applies to:** Any scripted multi-edit from the Bash tool on this machine, especially `supabase/functions/**`.

### L-067: Check the fixture's actual rows before calling a result a violation
**Bug:** A live run planned "Pork Chops with Creamy Mushroom Sauce" on request. I reported it as overriding a child's mushrooms won't-eat, wrote a code block for it, redeployed, and the dish was planned again — because Sim Family had no won't-eat entries at all. The entries exist only in the July seed script; the live rows had since been removed. The first "violation" was correct behaviour.
**Root cause:** Took fixture state from the seed script (`scripts/sim-month.ts`) instead of reading the household's current rows, then reported the conclusion to the user before checking.
**Rule:** Before treating a test result as a rule violation, read the rule's input rows from the fixture (won't-eats, restrictions, schedule, budget) with a user-level query. Seed scripts say what a fixture started as, not what it holds now. When a fix "does not work", check the fixture before the code. Sim Family's won't-eats were re-added on 2026-11-28 (Ada: mushrooms, Ben: peanuts allergy).
**Applies to:** Every live validation on Sim Family or claude-test that depends on per-household data.

### L-068: The grocery list counted the same stock once per recipe line
**Bug:** `subtractInventory` let two recipes naming the same ingredient each see the whole stock in the house, so the shopping list could under-buy (live: ground beef 0 -> 625 g to buy once fixed).
**Root cause:** Each aggregated ingredient line was checked against the full stock independently, and AI-generated recipes mint their own ingredient ids, so the same food arrives as several lines.
**Rule:** Any code that subtracts inventory from needs must consume the stock as it is claimed (track what remains per inventory item) and must be tested with two lines naming the same food. `buyCost` in `_shared/planBudget.ts` and `subtractInventory` must keep the same matching rules (id first, then exact name; "units" stock ignored).
**Applies to:** `src/utils/groceryGeneration.ts`, `supabase/functions/_shared/planBudget.ts`, anything else that nets needs against inventory.

### L-069: Cook completion logged $0 when prices had not loaded yet (flaky useCookCompletion cost test)
**Bug:** `tests/useCookCompletion.test.tsx` "cost calc" failed intermittently (`expected +0 to be close to 5`), in CI and under full-suite load. The same race was real in the app: `runCookCompletion` read `useFoodPrices().data ?? []`, so "Mark as cooked" tapped before prices finished loading logged a $0 (partial) spend.
**Root cause:** The hook priced from whatever was in the render closure and never waited for the queries. The test's `warmupPrices()` only waited for the fetch to be *called* plus 3 microtasks, not for the data to land in a re-render, so it passed only when the mock resolved fast.
**Rule:** A callback that computes from query data must not treat "not loaded yet" as "empty": await `query.refetch()` when `data` is undefined. Tests must wait on the data condition, not on a spy being called or a fixed number of microtask ticks, and a timing bug needs a deterministic regression test (here, a mock delayed 50 ms with no warmup).
**Applies to:** `src/hooks/useCookCompletion.ts`, any hook that reads `useFoodPrices`/`useReferencePrices` inside an async handler, tests that "warm up" queries.

### L-070: A budget given to the model as a prompt rule was not met
**Bug:** With a $12 weekly budget the planner returned a week that cost $23.28 to buy (worse than the $20.41 at $220), flagged `overBudget`, and the miss cost an extra correction pass (3 passes, `partial`, 95 s).
**Root cause:** The budget was only a prompt rule (candidate `buy_cost` plus rule 13). The model sums approximately and shares-stock effects are invisible to it, so nothing guaranteed the week fit; the code only reported the overage.
**Rule:** A numeric target (budget, calories, count) must be enforced by a deterministic pass that reuses the same cost function the report uses (`weekMealsFor` + `buyCost`), placed after every other mutation of `bestResult.slots` and before the Eat-slot fill. Evaluate trial assignments by running the real fill (`weekMealsFor`), not an approximation. Prompt rules are a nudge only. Pairs with L-038 and L-046.
**Applies to:** `supabase/functions/_shared/budgetFit.ts`, `supabase/functions/generate-plan/index.ts`, any future numeric constraint on a generated plan.

### L-071: Read which nutrient trips a warning before naming its cause
**Bug:** The user reported "3 members are below nutrition targets" on a new plan. From the code alone I blamed the card's one-serving-per-person assumption. On Sim Family every flag was carbs (59%, 83%, 73% of target) while calories passed for all three; sizing portions to each person's calories would have left all three near 64% carbs.
**Root cause:** `calcWeeklyGaps` flags any of four nutrients under 90%, and the collapsed card shows only a member count. I named a cause before printing the per-nutrient numbers. The Sim cookbook gets about 35% of its calories from carbs against targets near 55%, and the most carb-heavy week it can make reaches only 81 to 87%.
**Rule:** For any nutrition-gap report, first print each member's percent for all four nutrients, and check what the best possible week from that cookbook reaches (a script over `recipes` + `recipe_ingredients`, no planner run needed). Only then pick the fix. A warning the cookbook cannot clear is a question for the user (what counts as "below"), not a planner bug.
**Applies to:** `src/utils/nutritionGaps.ts`, `NutritionGapCard`, any planner pass that targets nutrition.

### L-072: `git add` with one bad path stages nothing, and the commit still goes through
**Bug:** A commit meant to carry 17 files held only one deletion. `git add a b c missing-path` failed with "pathspec did not match" (the path had already been removed with `git rm`), staged none of the others, and the `;`-chained `git commit` then committed what was staged earlier under the full message.
**Root cause:** `git add` is all-or-nothing on a bad pathspec, and chaining the commit with `;` ran it after the failure. The error line was hidden by a `grep -v` on the add's output.
**Rule:** Chain `git add ... && git commit ...` (never `;`), do not list a path already removed with `git rm`, and read `git show --stat HEAD` after every commit. If the commit is wrong and not pushed, add the files and `git commit --amend`.
**Applies to:** Every commit made from the agent shell, especially after `git rm`.

### L-073: A wait for something already on screen does not wait
**Bug:** After clicking Generate, a Playwright wait for the nutrition card returned in 3 seconds with the old numbers; the card stays on screen while a plan generates. I nearly read the old week as the result of the new run.
**Root cause:** The wait condition was true before the action, the same trap as L-026 and L-065.
**Rule:** After starting a planner run, wait on the run itself: poll `plan_generations` for a row newer than the click whose status is no longer `running`, then read the page. For any browser wait, pick a condition that is false before the action (the old value gone, a new timestamp).
**Applies to:** Live checks of generate-plan, grocery regeneration, any long-running action whose old result stays visible.

### L-074: A locked slot protected only by the prompt was overwritten by the planner
**Bug:** Two slots held by hand (locked, no meal in them) came back from a planner run filled with recipes, the hold wiped. The planner left locked slots out of the list of slots to fill and told the model not to assign them, but wrote whatever the model returned.
**Root cause:** The only thing keeping locked slots untouched was a prompt rule. A locked slot holding a meal looks done, so the model obeyed; an empty locked slot looks unfilled, so it filled it.
**Rule:** An invariant about what the planner may write is enforced in code on the model's output (`dropLockedAssignments`, `_shared/lockedSlots.ts`), never only in the prompt. When adding a slot state, run the real planner on it and read the rows back.
**Applies to:** `supabase/functions/generate-plan/index.ts`, any new slot state or lock-like flag.

### L-075: Vercel preview builds had no build variables, and preview addresses sit behind the Vercel login
**Bug:** A preview build of a branch would have had no Supabase URL or key, and a custom domain pointed at the preview still redirected to the Vercel login.
**Root cause:** The `VITE_*` variables were set for Production only. The project protects every deployment except the production domains; an alias or a domain assigned to a branch is still protected. Also, `vercel api /v9/...` fails in Git Bash ("Endpoint must start with /") because the shell rewrites the leading slash.
**Rule:** Before relying on a preview: check `vercel env ls` covers Preview for that branch (the branch must be pushed first), and check the address with a logged-out `curl` (200, not 302 to `vercel.com/sso-api`). Opening previews to people without the Vercel login is a protection setting, which is the account owner's decision: ask, do not route around it. Prefix `vercel api` calls with `MSYS_NO_PATHCONV=1`.
**Applies to:** `docs/preview.md`, any branch preview on Vercel, `vercel api` from Git Bash.

### L-076: A plan started on a custom date was invisible after a reload
**Bug:** A household whose weeks start on Sunday started a plan on Monday with the "Plan start date" field. The Plan page showed it until the next reload, then asked to start the week again; the Grocery and Today pages never saw it, so no grocery list could be made from that plan.
**Root cause:** The chosen start date lived only in the Plan page's state. Every page worked the current week out from the calendar and `week_start_day`, and looked for a plan with exactly that `week_start`.
**Rule:** Find the current plan by asking which plan covers the date (`fetchPlanWeekStart` / `usePlanWeekStart`), never by computing a week start from the calendar. When adding a page that needs "this week", use that hook. When copying or creating fixture data, check the plan shows on Plan, Grocery and Today after a reload.
**Applies to:** `src/hooks/useMealPlan.ts`, `PlanPage`, `GroceryPage`, `HomePage`, `useGenerateGroceryList`, any new page keyed by week.

### L-077: Rows visible only to their creator hid a duplicate from both parents
**Bug:** A two-adult household had the same child entered twice. Each adult had created one profile and could not see the other's, while the planner (service role) counted both, so meals and shopping were sized for an extra child and each adult's screens used a different roster from the planner's.
**Root cause:** `member_profiles` access was `managed_by = auth.uid()` and the hook filtered the same way: household data scoped to one person, in an app where everything else is scoped to the household.
**Rule:** Household data is scoped to the household: access rules use `household_id = get_user_household_id()` (with creator-or-admin for changes), and hooks filter by household, never by creator. When the server sees more rows than any one user's client does, that is a bug. Check any new table with a probe as two members of the same household.
**Applies to:** `supabase/migrations/` access rules, hooks in `src/hooks/` that filter by the current user, anything the planner reads with the service role.

### L-078: An access probe reported "allowed" for an insert that inserted nothing
**Bug:** A probe of new insert rules reported that an outsider could rate a recipe in another household. The rule was fine. The probe used `insert ... select ... from recipes where household_id = X limit 1` while acting as the outsider, who cannot see that household's recipes, so the select returned no rows, nothing was inserted, no error was raised, and the probe printed "allowed".
**Root cause:** "No error" was taken as "allowed". An insert that selects its rows under the same restricted role can be empty.
**Rule:** In an access probe, fetch the ids as the owner first and insert with `values (...)`, and count the rows the statement touched; zero rows is "nothing tested", not "allowed". Run every probe inside a transaction that is rolled back, and afterwards count what was left behind.
**Applies to:** any hand-written RLS probe (Management API SQL, `set local role authenticated`), especially `insert ... select` and `update ... where` forms.

### L-079: A retired model took the planner down, and the failure left no trace
**Bug:** On 2026-11-30 every Generate for a household of three or more people (or with dietary restrictions) ended in about 20 seconds with status "timeout" and an unchanged plan, on the live site too. The Messages API was answering 404: `claude-sonnet-4-5` had been retired that day. Batch prep and cook sequences for more than one recipe failed the same way.
**Root cause:** Model names were written into each function, nobody tracked their retirement dates, and the planner's main call ignored a failed response (`if (response.ok) {...}` with no else, and a bare `catch {}`), so a dead model looked like a slow one.
**Rule:** Model names live only in `supabase/functions/_shared/claudeModels.ts`. When changing one, check the retirement table in the claude-api skill and apply that model's migration notes: read the reply's text by block type (`replyText`), not `content[0]`, and send the model's own thinking setting (`modelParams`). Every model call records why it failed (`_debug_assignFailure` in the run's snapshot); a planner run that ends "timeout" in well under a minute is a failed call, so read that field before anything else.
**Applies to:** every edge function that calls the Messages API (`grep -rn "claude-" supabase/functions`), and any diagnosis of a `plan_generations` row with status "timeout".

### L-080: Pushing every small commit used up the day's Vercel deployments
**Bug:** On 2026-11-30 a push to `main` did not reach the live site. `vercel deploy --prod` answered "Resource is limited - try again in 1 day (more than 100, code: api-deployments-free-per-day)". The user was told a feature was live when the site was still one commit behind; the database and the planner function were already ahead of the site.
**Root cause:** The project is on Vercel's free plan, which allows 100 deployments a day. Every push to `main` builds the live site and every push to `next` builds a preview, and that day had well over a hundred pushes, most of them one small commit or a docs-only commit each.
**Rule:** Commit as often as you like, but push in batches: one push per finished piece of work, and fold docs-only commits into the next real push. After pushing, confirm the live bundle changed (fetch the site, find the new `assets/index-*.js`, grep it for a string from the change) before saying anything is live. If the bundle has not changed within a few minutes, check `npx vercel ls` and say plainly that it is not live yet. Deploying an edge function or a migration ahead of the site is fine only when the old site keeps working with it.
**Applies to:** every `git push` to `main` or `next`, and every report that says "live".

### L-081: Chat history sent as plain words taught the model to stop writing its JSON
**Bug:** On 2026-12-01 the recipe helper described new recipes in its reply but returned no drafts, twice in a row. The household saw "here are two more" with no cards.
**Root cause:** Past assistant turns were sent back as plain text with a note of their drafts' names ("(Drafts shown with this reply: …)"). After two such turns the model copied that form: words plus the note, no JSON. A plain-words reply was accepted as a valid answer with no drafts, so nothing flagged it.
**Rule:** When a function requires structured output, replay past assistant turns in that same structure (cut large parts down inside it, marked as omitted), never as prose. Do not add bracketed notes to stored assistant text that the model can echo. When a reply has no structure at all, ask once more for the structured form before accepting it as words.
**Applies to:** `supabase/functions/_shared/recipeChat.ts`, `recipe-chat`, `plan-chat`, and any future chat function that stores and replays its own turns.

### L-082: Stated which day the week starts on without reading the household's setting
**Bug:** On 2026-12-01 a household was told its plan week runs Sunday to Saturday, and schedule advice was given on that basis (which dinner feeds which lunch, which lunches have no leftovers). Its week starts on Monday. The advice about Sunday, Saturday and Monday was the wrong way round and had to be corrected.
**Root cause:** `member_schedule_slots.day_of_week` runs 0 = Sunday, and that was taken to be the plan's order too. The plan's first day is `households.week_start_day`; `meal_plans.week_start` shows it.
**Rule:** Before saying anything about the order of days in a household's week, read `households.week_start_day` (or the weekday of the current `meal_plans.week_start`). Lay out tables in that order. Schedule rows are by weekday; plan slots are by `day_index` from the week's first day.
**Applies to:** any advice or code that reasons about leftovers, "the night before", the first or last day of a week, or converts between `day_of_week` and `day_index`.

### L-083: A mutation awaited without a catch closed its confirmation whether or not it worked
**Bug:** A household member deleted a recipe twice and it came back both times. Nothing in the database blocked the delete and the same delete worked for a test household; the request most likely never arrived. The UI gave no sign: the confirmation row closed either way.
**Root cause:** `handleDelete` awaited `mutateAsync` and then closed the confirmation, with no error shown anywhere. A rejected request left an unhandled rejection and a UI that looked finished.
**Rule:** Every destructive action shows its failure where the person is looking: keep the confirmation open and render the mutation's error state. Never close a confirm step in code that runs only on success without also rendering `isError`.
**Applies to:** `src/pages/RecipesPage.tsx` and every delete or remove confirmation in the app.

### L-084: A test that reads the planner's source broke when a line moved into a shared file
**Bug:** On 2026-12-01, moving how a ready-meal meal is built out of `generate-plan/index.ts` into `_shared/houseFood.ts` failed `tests/pregnancySafety.test.ts`: it asserts that the planner's source contains the exact line that builds the item key (`const itemKey = ...` with the "ready:" prefix written out). The planner itself behaved the same.
**Root cause:** Several tests check `generate-plan/index.ts` by reading the file as text (the function cannot be run under vitest), so a behaviour-preserving edit can still fail them. Nothing at the edit site says a test depends on that wording.
**Rule:** Before changing or moving any line of `generate-plan/index.ts`, grep `tests/` for a distinctive piece of it (`grep -nE "toContain|toMatch" tests/pregnancySafety.test.ts` lists the asserted text). Keep an asserted line as it is, or change the assertion in the same change and say so.
**Applies to:** `supabase/functions/generate-plan/index.ts` and any test that reads a source file with `readFileSync`.

### L-085: `tsc --noEmit -p .` checks nothing in this repo
**Bug:** A missing import (`slotRecipeId` in HomePage.tsx) passed "the type check" and would have failed the Vercel build. A whole day of `npx tsc --noEmit -p .` runs had printed nothing because they checked nothing.
**Root cause:** The root `tsconfig.json` has `"files": []` and only `references`. Without `-b`, tsc compiles the empty root project and exits clean.
**Rule:** Type check the app with `npx tsc --noEmit -p tsconfig.app.json` (or `npx tsc -b`, as the build does). An empty result from `-p .` is not a pass.
**Applies to:** Every type check before a commit; any repo whose root tsconfig is references-only.

### L-086: "Today" taken from `toISOString()` is UTC's date, not the household's
**Bug:** After 7 pm Eastern the Today page showed tomorrow's meals under "Today's journal", logged the evening's food on tomorrow's date, and on the last evening of a week would have switched to next week's plan and list.
**Root cause:** `new Date().toISOString().slice(0, 10)` and hand-rolled `getUTC*` "todayString" helpers give the UTC calendar date. UTC is 4 to 5 hours ahead of Ontario.
**Rule:** For "today" in the client use `localToday()` from `src/utils/localDate.ts`. Use UTC methods only for arithmetic on a date string that is already a calendar date (`new Date(date + 'T00:00:00Z')`).
**Applies to:** Any client code that needs the current calendar date: plan week lookup, logs, spend, inventory dates, list generation.

### L-087: A day of one-push-per-change hit Vercel's deployment limit
**Bug:** On 2026-12-01, after about a hundred pushes to `main`, Vercel refused the next deployment ("Deployment rate limited — retry in 24 hours"). A fix that was pushed stayed off the live site, and an earlier push that evening was skipped without any error on the push itself.
**Root cause:** The free plan allows 100 deployments a day and every push to `main` is one. The check for "is it live" looked for a string in the bundle, which can pass on an older bundle that happens to contain it, so a skipped deployment is easy to miss.
**Rule:** In a long session, group small changes into one push. After a push, read the commit's Vercel status (`gh api repos/<owner>/<repo>/commits/<sha>/status`) and confirm the bundle name changed; a matching string alone is not proof. When the limit is hit, say so and leave it: upgrading the plan is the owner's decision, and nothing redeploys until the next push after the reset.
**Applies to:** Every push to `main` in this repo; any project deployed from git on a metered plan.

### L-088: A log's number is only servings when its unit says so
**Bug:** After food logs gained units (tbsp, g, ml), Close the day would have read "60 ml of milk" as 60 servings and offered to take 15 L out of the inventory.
**Root cause:** `closeDayLines` multiplied `servings_logged` by the inventory item's serving size without looking at `serving_unit`; the new unit picker changed what the number means and its other readers were not checked.
**Rule:** When changing what a stored number means (units, scale, per-what), grep every reader of that column first. Anything turning `food_logs.servings_logged` into an amount of food must go through `serving_unit` / `serving_grams` (`unitsForLog` in `src/utils/portionUnits.ts`).
**Applies to:** `food_logs.servings_logged` readers (`src/utils/closeDay.ts`, any future inventory or cost maths on logs).

### L-089: `useInsertFoodLog` lists its columns one by one
**Bug:** New `food_logs` columns (`serving_grams`, `serving_is_liquid`, `ingredient_grams`) were added to `InsertFoodLogParams` and passed by callers, but never reached the database on insert. Type check and tests passed; the browser test only read the row back after an update, which does write them.
**Root cause:** The insert in `src/hooks/useFoodLogs.ts` builds the row field by field instead of spreading the params, so a param it does not name is silently dropped.
**Rule:** When adding a `food_logs` column, add it to the explicit insert list in `useInsertFoodLog` as well as to the params type and the update mutation, and verify by reading the row back straight after the insert, before any edit.
**Applies to:** `src/hooks/useFoodLogs.ts`; any hook that maps params to columns by hand.

### L-090: A const used inside an earlier callback crashes at render, and neither tsc nor the unit tests see it
**Bug:** The recipe card (`RecipePeek`) crashed in production for about an hour for any recipe with a whole-count ingredient: "Cannot access 'breadSlices' before initialization". A `const` was inserted by script a few lines below a `flatMap` callback that reads it.
**Root cause:** Scripted edits anchor on nearby text, not on declaration order; a use-before-declaration inside a callback type-checks, and no test renders `RecipePeek` with real data. The change was shipped on unit tests alone.
**Rule:** After any edit to a component's body, open that component once in the browser on the Sim family before pushing, even when the change "is only maths". When adding a `const` to a component, place it above every closure that reads it.
**Applies to:** `src/components/plan/RecipePeek.tsx` and any component edited by anchor-based scripts.

### L-091: A typed amount stored relative to a number that moves comes back changed
**Bug:** 6 eggs and 3 slices typed for a cook came back as decimals. The swap amount was stored per making of the recipe (typed / cook scale); the cook scale later changed when a person's targets changed.
**Root cause:** A user's absolute input was normalised by a derived value (the plan's cook scale) without keeping that value, so it could not be restated.
**Rule:** When storing user input divided or multiplied by a derived number (scale, portions, targets), store the number alongside it (`plan_ingredient_swaps.at_scale`) or store the input as typed. Read swaps for a cook through `swapsForCook(swaps, scale)`. Update 2026-12-06: the household now wants swaps to scale with the cook when eaters change, so `swapsForCook` keeps amounts per making (no restating); `at_scale` stays recorded. Also: an inventory item's `unit_size` is the weight of one stock unit (a loaf), not of one "each" in a swap (a slice); do not set it on sliced or portioned goods.
**Applies to:** `src/utils/ingredientSwaps.ts`, `RecipePeek`, `MarkCooked`, `CloseDay`; any future per-cook input.

### L-092: Cook mode was never walked through from start to finish
**Bug:** Cook mode could not be used: (1) starting a session brought up "Resume cook session?" for the session just created; (2) a step with a duration could never be ticked off (the button stayed "Start timer"); (3) a recipe with no steps produced an empty session and a blank screen; (4) finishing took the unswapped recipe out of the inventory.
**Root cause:** The flow effect re-ran whenever the "latest session for this meal" query changed, which creating a session causes; the button label looked only at `duration_minutes`, never at `timer_started_at` or `is_active`; sessions were created from whatever steps had loaded, including none. Each piece had unit tests; nobody had cooked a recipe through in a browser.
**Rule:** A multi-step flow is verified by doing it end to end in a browser (start, every kind of step, finish, and the effect on inventory), on a recipe with steps and on one without. An effect that picks a screen from server state must stop once the user has chosen (a ref), or creating the thing it looks for will re-trigger it.
**Applies to:** `src/pages/CookModePage.tsx`, `src/hooks/useCookSession.ts`; any wizard-like page driven by queries.

### L-093: The inventory editor erased the serving weight of anything kept by count
**Bug:** A food added by count (rice crackers: 1 unit of 75 g, 5 servings) did not appear in "Log food or drink". Editing any counted item also wiped a serving weight set elsewhere.
**Root cause:** `servingFields()` in `AddInventoryItemModal` wrote `serving_grams: null` whenever the unit was `units`, and the food search lists only items with a serving weight.
**Rule:** A form must not null a column it does not show a field for. For counted items the serving weight is size of one / servings in one; keep what was saved when it cannot be worked out. Foods with calories but no serving weight are still loggable, by the serving only (`servingOnly`).
**Applies to:** `src/components/inventory/AddInventoryItemModal.tsx`, `src/components/food/FoodSearchOverlay.tsx`.

### L-094: An effect that fires on "time is up" must fire once, not on every render
**Bug:** Cook mode froze on the iPad mid-cook. Once a step's timer had run out and the step was not yet ticked, the page chimed and re-rendered about 20 times a second until it was reloaded.
**Root cause:** The timer effect depended on a Map and a callback rebuilt on every render, so it re-ran every render; with the time already up it called the completion handler each time, which set state (a fresh alert object) and caused the next render.
**Rule:** An effect that acts when a deadline has passed must record that it has acted (a ref keyed on the deadline, or clearing the deadline) before it sets any state, and must not depend on values rebuilt every render. Test the already-expired case: load the page with the deadline in the past and count the firings.
**Applies to:** `src/pages/CookModePage.tsx`, `src/components/cook/CookCornerTimer.tsx`, any countdown, reminder or "expired" effect.

### L-095: "Today" is the household's local day everywhere, never the UTC date
**Bug:** The "rate tonight's dinner" card never appeared in the evening. It looked for cooks dated with the UTC date, which from early evening local time is already tomorrow, while cooks and ratings are saved under the local date.
**Root cause:** One component built its own `todayUTC()` instead of using `localToday()`; it also asked only the person who recorded the cook, and was mounted in the desktop layout only.
**Rule:** Any date compared with `log_date`, `rated_at` or a plan day comes from `localToday()` / `todayString()`. Never build a date from `getUTC*` or `toISOString().slice(0, 10)` in the app. When a card is added to Today, add it to both the desktop and the mobile layout.
**Applies to:** `src/components/feedback/RateMealsCard.tsx`, `src/hooks/useRatings.ts`, `src/pages/HomePage.tsx`, any new "today's …" query.

### L-096: A scheduled call to an edge function needs a wait longer than the work, and per-person settings must reach every device
**Bug:** The close-the-day reminder did not arrive. The hourly job's call to the function gave up after pg_net's default 5 seconds in exactly the hours when there was something to send, and the phone's push subscription had no close-day hour because it was registered after the hour was chosen on another device.
**Root cause:** `net.http_post` was scheduled with no `timeout_milliseconds` (default 5000), and a quiet hour answers in under a second so the job looked healthy; settings kept per subscription row were only written to the rows that existed when they were chosen.
**Rule:** Every cron `net.http_post` to a function sets `timeout_milliseconds` (60000). Check `net._http_response` for `timed_out` after adding or changing a job, in an hour that has work. A setting that is one choice per person but stored per device row is copied to a new row when the device is registered.
**Applies to:** `cron.job` commands (`nourishplan-*`), `supabase/functions/scheduled-tasks`, `src/lib/push.ts`, `src/components/settings/NotificationsSection.tsx`.

### L-097: "Already done" must be asked of every day a thing could have been done on, not only today
**Bug:** The night after both mornings' overnight oats were made in one go, Prep tonight asked for the second morning's again.
**Root cause:** The cook was recorded for both planned meals (`spend_logs.slot_ids`), but the prep list only looked at cooks dated the day shown, so yesterday's cook for tomorrow's meal did not count.
**Rule:** When a record names what it was done for (a slot, an item), a check for "is this done" matches on that name across the days it could have been done, not on today's date. Test a thing done on day 1 for day 3 by looking at day 2.
**Applies to:** `src/components/plan/PrepAhead.tsx`, `src/pages/HomePage.tsx` (`cookRows`, `isMadeFor`, `madeEarlier`), any made-ahead or batch flow.

### L-098: A field the form sends must also be in the insert's own column list
**Bug:** A piece weight typed on a new inventory item ("one piece weighs 27.5 g") was never saved; it was only kept when an existing item was edited.
**Root cause:** `useAddInventoryItem` builds its insert from an explicit list of columns; `piece_grams` was added to the form and to the update path but never to the insert or its params type, and a conditional spread in the caller hid it from the type check.
**Rule:** When a column is added to a form, add it to every save path (insert and bulk insert, not only update) and to the params type, then save a new record in the browser and read the row back. Same family as L-089.
**Applies to:** `src/hooks/useInventory.ts` (both inserts), `AddInventoryItemModal.tsx`, any hook with an explicit insert column list.

### L-099: Look for an existing stock row before adding one
**Bug:** Asked to "add" a bag of No Name spaghetti, I inserted a new 2 kg inventory row, but stock already had an unbranded "Spaghetti" row (1.5 kg) for that same bag, so the pantry showed it twice.
**Root cause:** I took "add this" literally and inserted without first searching the household's stock for the same food name.
**Rule:** Before inserting an inventory row (or a price row), query the household's live stock and prices by name (ilike) and brand. If a match exists, update it and ask about the amount instead of inserting.
**Applies to:** Management API inserts into inventory_items / food_prices during label and price work; any "add this item" request.

### L-100: Every row of a bulk insert must name the same columns
**Bug:** Regenerating The List with one labelled item failed with "null value in column serving_micronutrients violates not-null constraint". The old items had already been deleted, so the list came back empty.
**Root cause:** Only the labelled row carried `serving_micronutrients`. supabase-js sends a bulk insert with a `columns=` list that is the union of every row's keys, so a row that leaves one out gets NULL, not the column default. The not-null column then refused it.
**Rule:** In a bulk `.insert([...])`, give every row the same keys. Spread an optional group of fields with a default that covers the not-null columns, e.g. `?? { serving_micronutrients: {} }`, never `?? {}`. After adding a not-null column with a default, check every bulk insert into that table.
**Applies to:** `useGenerateGroceryList`, `useBulkAddInventoryItems`, any `.insert(array)` where rows are built with conditional spreads.

### L-101: Regenerated database.gen.ts breaks unrelated files; hand-patch new columns
**Bug:** `npx supabase gen types typescript` produced Json typing that broke type-checking in useCookSession, useGenerateGroceryList, useInventory and errorReporting.
**Root cause:** The generator's current output types JSON columns differently from the checked-in file the code was written against.
**Rule:** Do not replace `src/types/database.gen.ts` wholesale. After a migration, add the new columns by hand to the table's Row, Insert and Update types, and run `npx tsc --noEmit -p tsconfig.app.json`.
**Applies to:** Any migration that adds columns.

### L-102: Function logs come from the `logs` endpoint with a `source` filter
**Bug:** Log queries failed. The `analytics/endpoints/logs.all` endpoint returns 410, and `function_edge_logs` / `function_logs` "do not exist" as tables.
**Root cause:** Supabase replaced it with `GET /v1/projects/{ref}/analytics/endpoints/logs`, which takes ClickHouse SQL on a single `logs` table. The range can be at most 24 hours.
**Rule:** Query `FROM logs WHERE source = 'function_edge_logs'` (calls: `log_attributes['request.pathname']`, `['response.status_code']`, `['execution_time_ms']`) or `source = 'function_logs'` (console output in `event_message`), or `postgres_logs` for database errors. Pass `iso_timestamp_start`/`iso_timestamp_end` no more than 24 h apart, and step back a day at a time. Logs older than about a day are gone. A function that returns `{success:false}` with status 200 leaves no trace in the call logs, so reproduce the failure instead.
**Applies to:** Debugging edge functions or database errors through the Management API.

### L-103: Moving the browser clock forward signs the test session out
**Bug:** Testing a date-dependent notice with Playwright's `page.clock.install` / `setSystemTime` five days ahead landed on `/auth`; the notice could not be seen.
**Root cause:** Supabase compares the stored access token's expiry with the page's clock; days ahead, the token is expired and the refresh fails, so the app signs out.
**Rule:** Do not move the browser clock past the session's expiry to test date logic. Put the date rule in a pure function with a unit test, and check the screen on a real date (or mock the data so today qualifies). If the clock was moved, set it back and sign the Sim user in again.
**Applies to:** Playwright tests that use `page.clock`, any date-dependent UI (reminders, week boundaries).

### L-104: Writes to a new column get 503 until the API's schema cache reloads
**Bug:** Right after migration 119 added `households.appliances`, saving it from the app failed with HTTP 503 ("Could not save"), although reading the column worked.
**Root cause:** PostgREST had not reloaded its schema cache after `db push`, so the PATCH with the new column was refused.
**Rule:** After a `db push` that adds or changes columns, run `notify pgrst, 'reload schema'` before testing writes; a 503 on a table right after a migration means the cache, not RLS.
**Applies to:** `supabase/migrations/`, any first test of a new column.

### L-105: A Playwright route mock outlives a script that throws
**Bug:** A faked `read-meal-photo` reply from an earlier test answered a later "real" test, which looked like a pass.
**Root cause:** The test script threw before its `page.unroute(...)` line, and the Playwright page keeps routes between scripts.
**Rule:** Start any test that must hit the real server with `await page.unrouteAll({ behavior: 'ignoreErrors' })`, and confirm with `waitForResponse` on the real URL; put unroute in a `finally`.
**Applies to:** Playwright MCP scripts that use `page.route`.

### L-106: Two data-modifying CTEs on the same row — only one applies
**Bug:** One SQL statement with two `with a as (update ... where id=X), b as (update ... where id=X)` CTEs changed a recipe line's per-100 g values but silently dropped its new quantity.
**Root cause:** Postgres runs all data-modifying CTEs against the same snapshot; when two of them update the same row, only one update takes effect and no error is raised.
**Rule:** Never update the same row from two CTEs in one statement. Put every change to a row in a single UPDATE, or run separate statements, and read the row back afterwards.
**Applies to:** Ad-hoc data fixes through the Management API (`run.mjs`), migrations, any multi-CTE UPDATE.

### L-107: No sub-minute pg_cron jobs on this project
**Bug:** A pg_cron job scheduled every `10 seconds` (cook timer backups) slowed the whole database within minutes. Tiny REST requests took 1-7 s instead of 0.1 s, other cron runs went from about 50 ms to 3.6 s, and a Management API query timed out. The job only ran one `exists` check and seldom called anything.
**Root cause:** Each pg_cron run starts a background worker and connection. Every 10 seconds was too much for this small instance, even with a guarded command.
**Rule:** Never schedule pg_cron more often than once a minute here. For second-level timing, run a once-a-minute job, guarded so it calls the edge function only when work is due in the coming minute. That function waits for each due time itself (see scheduled-tasks `timers`). After adding any cron job, compare REST latency and `cron.job_run_details` durations before and after.
**Applies to:** `cron.schedule`, scheduled-tasks, any polling or scheduled work in Supabase.

### L-108: An automatic price must never delete a price saved for a store
**Bug:** Recording items as bought (and any bulk add to the stock with a purchase price) wrote a no-store price under the food's id, then deleted every other price for the same food name stored under a different key. A store price saved by name (`name:caesar dressing` at Superstore) was wiped each time, and stray no-store prices appeared (the chicken and grape tomato ones cleaned up by hand on 2026-12-09).
**Root cause:** The "newest price wins" clean-up in `useBulkAddInventoryItems` matched on food name and key only, not on store, so it treated a store's saved price as a stale duplicate of the automatic one.
**Rule:** Any clean-up of `food_prices` triggered by an automatic write must be limited to rows of the same store (the automatic ones are `store = ''`). Saved store prices are only ever changed by an explicit save. When testing a price-saving flow, check the row still exists after the whole flow finishes, not just after the save call.
**Applies to:** `src/hooks/useInventory.ts` bulk add, `GroceryPage` Record as bought, any future code that writes or prunes `food_prices`.

### L-109: A test run piped into grep does not gate a commit
**Bug:** `npx vitest run | grep ... ; git add ... && git commit` committed a change with two failing tests: the commit chain only saw the exit status of `grep`, which succeeded on the "FAIL" lines.
**Root cause:** The test command's exit code was swallowed by the pipe, and the commit was not chained on the tests at all.
**Rule:** Gate a commit on the test command itself: `npx vitest run > .tmp/vitest.log 2>&1 && git commit ...` (then grep the log), or check the summary for "failed" before committing. Never chain `git commit` after a piped test run.
**Applies to:** Every commit made from a tool call in this repo.

### L-110: Never give a table a second foreign key to a table it embeds by name
**Bug:** Migration 127 added `meal_plan_slots.cook_servings_meal_id references meals(id)`. Every `meal_plan_slots` read that embeds `meals(...)` then failed with PGRST201 (two relationships, ambiguous), and the Plan and Today pages showed an empty week. Worse, the error comes back as HTTP 300, which browsers cache: after the key was dropped (migration 128) the browser kept replaying the cached 300 and the page stayed empty.
**Root cause:** PostgREST picks an embed's relationship from the foreign keys; a second one to the same table makes every unhinted `meals(...)` ambiguous. And supabase-js used the browser's default HTTP cache.
**Rule:** A column that only remembers another row's id for comparison stays a plain uuid, with no foreign key, when the table already links to that table and is embedded by name. Before adding any foreign key, grep for `<table>(` embeds of the target. The Supabase client now fetches with `cache: 'no-store'` (src/lib/supabase.ts): keep it.
**Applies to:** `supabase/migrations/`, any PostgREST embed, `src/lib/supabase.ts`.

### L-111: An insert rule that says "yourself, as admin" must also say "into a household that is yours to start"
**Bug:** (Audit 2026-12-10.) `household_members` let any signed-in user insert themselves as admin of ANY household id ("creator inserts self as admin" checked only `user_id = auth.uid()` and `role = 'admin'`). Every signed-in user could also list every open invite, token and household id included, and join a household that had one without the token. Three edge functions (`verify-nutrition`, `search-usda`, `search-cnf`) answered anyone on the internet, one of them spending AI credits.
**Root cause:** Each rule checked who the caller was, not which household the row was for. The functions were written before the caller check became standard and deployed with `--no-verify-jwt`.
**Rule:** A policy `with check` must tie the row to a household the caller may act in, never only to the caller. Joining and other multi-step membership changes go through a security-definer function that checks the secret (the invite token); the tables behind it stay unreadable. Every edge function checks its caller in code (`isSignedIn` in `_shared/signedIn.ts`, or the household membership check) unless it is cron-only with the internal secret. Never `with check (true)` on an update.
**Applies to:** `supabase/migrations/` (132), `supabase/functions/*/index.ts`, `src/hooks/useHousehold.ts`.

### L-112: A page's first download is the entry file plus everything it imports, and the first load after a deploy is slow
**Bug:** (Audit follow-ups, 2026-12-10.) After splitting the app by page I reported the first download as 115 kB compressed, reading only `index-*.js` from the build output; the entry also pulled in the Supabase client and other shared files, so the real figure was about 215 kB. Minutes later the live site looked broken ("0 recipes", requests taking 7 s): the service worker was re-caching all 50 files of the new deploy, and pages show zero counts while their data loads.
**Root cause:** The bundler moves shared code between the entry and side files from one version to the next, so one file's size says little. And a check made in the first seconds after a deploy measures the service worker's cache refresh, not the app.
**Rule:** Measure first-load size as the entry file plus its static imports (or compare whole-build totals), never one file. After a deploy, reload twice and wait for the data before judging a live page; check the database directly before believing an empty page.
**Applies to:** `src/App.tsx` (lazy pages), `vite.config.ts`, any live check after a deploy.

### L-113: Bring in a content-security-policy in report-only mode first, and keep scripts out of the page
**Bug:** None; a precaution that worked. The page had one inline script (the theme, before first paint), which a `script-src 'self'` policy would have blocked.
**Root cause:** A policy that is wrong blocks fonts, the database or the service worker for every user at once.
**Rule:** New or changed policy goes out as `Content-Security-Policy-Report-Only`, is checked on every page of the live site (a `securitypolicyviolation` listener plus a deliberate probe to prove it is active), and only then is enforced. No inline `<script>` in `index.html`: put it in `public/` (see `public/theme-init.js`). A new outside address the browser calls (an API, a font, an image host) must be added to the policy in `vercel.json`.
**Applies to:** `vercel.json`, `index.html`, `public/`, any new third-party call from the browser.

### L-114: In a patch script, String.replace treats `$'`, `$&` and `` $` `` in the replacement as patterns
**Bug:** (2026-12-10.) A patch script put `const tag = '$np_rows$'` into a file with `s.replace(old, new)`. The `$'` in the new text was read as "the rest of the file after the match", so the file came out with its tail duplicated mid-line and would not parse.
**Root cause:** `String.prototype.replace` with a string replacement expands `$$`, `$&`, `` $` ``, `$'` and `$n`. SQL dollar-quoting and shell text often contain them.
**Rule:** When the replacement text can contain `$`, use `s.split(old).join(new)` or a replacer function (`s.replace(old, () => new)`), or make the change with the Edit tool. After any patch script, `node --check` the file (or run tsc) before going on. And never chain `git commit` after a patch script with a plain newline: join them with `&&`, so a failed patch stops the commit.
**Applies to:** every `$TMPDIR/*.mjs` patch script.

### L-115: Look in `scripts/` and `docs/` for an existing tool before writing one
**Bug:** (2026-12-10.) Asked to set up nightly backups, I wrote a new backup and restore tool in the private repo, scheduled it and took copies, then found `scripts/backup-db.mjs` and `docs/backup.md` already did it better (login records included, row-by-row verify). The new tool, its copies and its schedule were thrown away.
**Root cause:** I checked the database and the private repo's `tools/`, not the app repo's `scripts/` and `docs/`.
**Rule:** Before writing any operational tool (backup, import, export, migration helper), `ls scripts docs` and `grep -ril <topic> scripts docs ../nourishplan-private` first. Extend what is there.
**Applies to:** `scripts/`, `docs/`, `../nourishplan-private/tools/`.

### L-116: USDA's food search randomly answers "400 Bad Request" from its nginx front server
**Bug:** (2026-12-10.) The first food search often took about 10 s: `search-usda` gave up after USDA answered 400, the app retried, and the retry could fail the same way. Measured: about one USDA request in three came back as a bare nginx `400 Bad Request` page, and the identical request worked a moment later.
**Root cause:** A 400 normally means our request is wrong, so the function treated it as final. Here it is USDA's front server misbehaving, not the query.
**Rule:** Retry USDA 400s whose body is the nginx HTML page (and 429 / 5xx) a couple of times with a short wait; treat other 400s as final. When an outside API fails, return what it said (with any key stripped) so the failure can be read from the browser.
**Applies to:** `supabase/functions/search-usda`, and any other call to `api.nal.usda.gov`.

### L-117: To check phone size in Claude in Chrome, open a popup from a real click
**Bug:** (2026-12-10.) `resize_window` to 390x844 reported success but the window stayed 1,123 px wide (Chrome will not shrink it), and `window.open` from a script was popup-blocked.
**Root cause:** Chrome keeps a minimum width for normal windows, and only allows a popup from a user gesture.
**Rule:** Add a temporary button to the page with `onclick = () => window.__phone = window.open(path, 'np_phone', 'popup,width=390,height=844')`, click it with the `computer` tool, then drive and measure `window.__phone` from the opener (same site). Check `document.documentElement.scrollWidth > innerWidth` on each page. Remove the button and close the popup afterwards.
**Applies to:** phone-layout checks of the live site.

### L-118: The Supabase server can take 5–20 s per request when the app opens; pages must not wait on it
**Bug:** (2026-12-10.) The Plan page took 10–35 s to show the week. Every one of its ~38 requests waited seconds, even lookups that run in a few ms in the database (checked with `explain analyze` and `pg_stat_statements`). A reload straight after was fast (0.1 s per request), so it showed most on the first open after a quiet spell. The app also waited for `getUser()` before starting any other load.
**Root cause:** The free-tier server box is slow under a burst of requests (not the database: it is 41 MB, 99.99 % cache hits, nothing waiting). The cause on the box could not be read: its metrics need a dashboard sign-in.
**Rule:** Show what was loaded last time at once and refresh behind. The query cache is kept in IndexedDB (`src/lib/queryPersist.ts`, 48 h, dropped on sign-out; only JSON-safe data). It is kept across deploys: **raise `PERSIST_BUSTER` whenever a query's data changes shape** (field renamed or removed, array becomes object), or the page briefly gets the old shape. The app also starts from the sign-in saved in localStorage instead of waiting for `getSession()` to renew an expired token. Do not put server round trips in front of the first render: the sign-in check runs alongside, and only a 4xx from it signs out. Measure a slow page in the browser with `performance.getEntriesByType('resource')` (start and duration per request) before blaming queries.
**Applies to:** `src/App.tsx`, `src/contexts/AuthContext.tsx`, any new query whose data is not plain JSON (a Map, Set or Date is not kept on the device).

### L-119: A `sticky` (or `absolute`) child of a `.paper` page comes out `position: relative`
**Bug:** (2026-12-10.) The Save bar on "Which meals need a side" had Tailwind's `sticky bottom-0` but scrolled away with the list.
**Root cause:** `src/styles/global.css` has `.paper > *:not(.fixed) { position: relative; z-index: 1; }`, which beats the `sticky` utility class.
**Rule:** For a direct child of a `.paper` page that must be sticky or absolute, set `position` in the inline `style` (or nest it one level deeper). Check with `getComputedStyle(el).position` in the browser, not by reading the class list.
**Applies to:** every page whose root has the `paper` class.

### L-120: A Supabase select returns at most 1,000 rows, with no error
**Bug:** (2026-12-10.) The Cookbook's Vegan filter showed 10 of the 73 vegan recipes. `useRecipeFacts` read `recipe_ingredients` for all recipes with `.in('recipe_id', ids)`: the household has 3,103 ingredient rows, the server sent the first 1,000, and the other recipes had no ingredients, so searching by ingredient had been missing them too.
**Root cause:** PostgREST's `max_rows` (1,000 on this project) cuts a response short silently.
**Rule:** A query over a whole household's child rows (ingredients, items, logs) must either fetch one row per parent with the children embedded (`recipes.select('id, recipe_ingredients(...)')`) or page with `.range()` until a short page. A week's worth is fine; a cookbook's or a year's is not.
**Applies to:** any `.from(<child table>).in(<parent id>, allParentIds)` in `src/hooks/`.

### L-121: A card opened over a page must read the live data, not a copy taken when it opened
**Bug:** (2026-12-11.) On the Today page, changing one person's servings on a meal's recipe card saved, but the open card kept showing the old figure. Its portions, servings and slot were copied into state when the card opened. The slot copy also had no `meal_id`, so "change servings" saved from Today would have been stored against no meal and never applied.
**Root cause:** `HomePage` stored `peekPortions`, `peekScale` and a cut-down `peekSlot` in `useState` at click time; the Plan page already worked them out on each render from the slot id.
**Rule:** For a panel opened over a page, keep only the id in state and work out everything it shows from the current query data on each render (as `PlanGrid` and now `HomePage` do). Never pass a hand-built partial row where the component reads more fields than you copied.
**Applies to:** `RecipePeek` and any other panel fed from a page's query data.

### L-122: A green Vercel deploy is not a green CI run
**Bug:** (2026-12-11.) GitHub's CI workflow failed on 24 pushes from 2026-07 to 2026-12-11, emailing a "run failed" notice each time, while every deploy went out fine. All 1,082 tests passed; Vitest failed the run on one unhandled rejection: `AuthContext.signOut` awaited `queryPersister.removeClient()`, which throws `indexedDB is not defined` in the test environment (and in browsers without device storage), so sign-out could also stop before clearing the session.
**Root cause:** After each push only the Vercel commit status was checked; a local `npx vitest run` printed "1 error" under all-passing counts and it was read as a pass.
**Rule:** After pushing, check the CI run too (`gh run list --limit 3`), not only the Vercel status. Treat Vitest's "Errors N" line as a failure even when every test passed.
**Applies to:** every push to main; `src/contexts/AuthContext.tsx` and anything else awaiting device storage.

### L-123: A typed amount must come back as typed while the cook is the same size
**Bug:** (2026-12-11.) Stacy changed the pulled pork's bacon to 5 slices on the recipe card; it came back as "using 4.9 Bacon". The swap stores the amount per making of the recipe (typed ÷ cook scale, with `at_scale` kept, L-091), and the card multiplied it back by the current cook scale. The plan's cook scale had moved from 0.627 to 0.614: portions are sized from each person's targets across the whole week, so any change to the week shifts every cook a little.
**Root cause:** Showing `with_amount × scale` ignored `at_scale`, so a 2% drift in a derived number changed a number the person typed; counted units were also shown to a tenth ("4.9" slices).
**Rule:** Show a typed swap amount as `with_amount × at_scale` while the cook scale is within 5% of `at_scale` (`cookAmount` in `RecipePeek`); only beyond that does it follow the cook. Show counted units ('each') to the nearest half, never tenths.
**Applies to:** `RecipePeek` (`cookAmount`, `wholeCook`, the edit box's starting value); any new place that shows a swap's amount for a cook.

### L-124: Matching every stock item against every ingredient must stay cheap: edge functions have a CPU limit
**Bug:** (2026-12-13.) Generating a plan failed ("Edge Function returned a non-2xx status code"; runs stuck at "running"; logs: "Thread killed by timeout manager"). The planner matched 29 "use this up" items against 3,066 recipe ingredients with `usesStockItem`, which re-ran the regex name clean-up (`packPlain`, `stockName`, `nameWords`) on both names for every one of ~100,000 pairs: 0.6 s on a fast Mac, past the CPU limit on Supabase.
**Root cause:** A matcher written and tested on single pairs was put inside an items × recipes × ingredients loop; tests passed because they never ran at household scale. It grew as more items were marked "use this up".
**Rule:** Name clean-up helpers in `_shared/foodNames.ts` cache their results (`remembered`), and pair matchers bail out early on cheap checks (no word in common). Before putting a matcher in a loop over all recipes, time it on the real household's data (export it with run.mjs, time it in a throwaway vitest file) and keep it well under 100 ms.
**Applies to:** `generate-plan` (use-up candidates), `plan-chat`, the Recipes page's stock matching, and any new loop over stock × recipes.

### L-125: A stand-in list only works if brand products in the house match its names
**Bug:** (2026-12-13.) "Only what we have" counted only 19 of 321 recipes as covered. Corn Starch in the house never matched "cornstarch" in recipes. ReaLemon Lemon Juice never stood in for lime juice, though lemon juice was in the same close-swap group.
**Root cause:** `houseMatches` compared each close swap's stockName (sorted words, "juice lemon") with `isSameProduct`, which expects a food name as written. So only stock whose stockName was exactly the swap's ever matched; brand products never did. Spelling gaps ("corn starch") had no group at all.
**Rule:** When matching a close swap against house products, use its name as written (`closeSwapLabel`). After changing stand-ins or name matching, run the coverage check: every OKC recipe against the real stock, tallying the top shortages. Single-pair tests miss names the house actually uses.
**Applies to:** `_shared/foodSwaps.ts`, `_shared/planBudget.ts` (houseMatches), generate-plan and plan-chat.

### L-126: A receipt's total must be copied from its TOTAL line, never added up
**Bug:** (2026-12-13.) A $169.52 Costco trip showed as $199.68 of grocery spend. The scan logged $167.20: each item's shelf price added up, without the three instant savings or the tax. A second scan two minutes later, of the tissues and salsa, logged another $32.48.
**Root cause:** The small model read the receipt. It summed the lines it saw instead of copying the printed total, and the prompt never explained Costco's savings lines ("0000401429 / 1781166 4.00-"), which name the item number they apply to. The modal logged whatever total came back, with no way to correct it, and did not notice the shop was already logged that day.
**Rule:** Receipt photos go to LARGE_MODEL. The prompt says to copy the TOTAL line (null if it isn't in the photo), and that a savings line naming an item number belongs to that item. The total is editable before it's logged, and it starts unticked when a grocery spend is already logged for today.
**Applies to:** `parse-inventory`, `BulkAddInventoryModal`, and any other screen that records spend from a photo.
**Also (same day):** the trip was actually logged from the Grocery page's reader (`read-cart-screenshot` + `matchReceipt`), not the Inventory scan. "SALSA" and "KS FACIAL" fell below the match score against "Tostitos Medium Salsa" and "Kirkland Signature Ultra Soft Facial Tissues", so they were added as new lines. The originals were then ticked as well, and that logged the $32.48 a second time. Both readers now follow the rule above. A line whose plain name sits wholly inside a list item's name scores 0.9, and the receipt's tax (TOTAL less lines) is logged with the trip. Before fixing a "wrong spend", find the spend row's source by its timestamps (grocery_items.updated_at, inventory created_at) rather than assuming which screen made it.

### L-127: The copy of the data on the device was treated as fresh for 5 minutes after a reload
**Bug:** (2026-12-13.) "My web browser isn't seeing the changes." After I corrected spend and lists in the database, a reload still showed the old figures (the HST still "to buy"). Meal ideas the user had added still showed in the list.
**Root cause:** PersistQueryClientProvider restores the cache from the device, and with `staleTime` at 5 minutes, restored queries count as fresh, so nothing was read again. The ideas list was never invalidated after an Add (on purpose, to keep the check), so its persisted copy kept the added ideas. Separately, marking an idea as added was a second client request after the recipe was written, and it was lost once when the page moved on.
**Rule:** After the cache is restored, invalidate everything (`onSuccess={() => queryClient.invalidateQueries()}`) so the saved copy shows at once and is replaced by what's saved. A list kept on screen deliberately is invalidated with `refetchType: 'none'`, not left alone. Follow-up writes that must happen belong in the database (a trigger), not in a second request from the page.
**Applies to:** `src/App.tsx`, every hook that skips invalidation to keep UI state, `recipe_ideas` (migration 139).

### L-128: The planner suggested dishes the cookbook already had under another name
**Bug:** (2026-12-13.) Meal ideas piled up as near-copies: "Trail Mix" beside "Trail Mix with Dates", four kinds of "Hummus and Vegetables", "Greek Yogurt with Mixed Berries" beside the berries-and-granola recipe. Ideas also came in one long list with no meal.
**Root cause:** Ideas were only skipped when the name matched exactly, and the planner was never asked which meal an idea was for.
**Rule:** Judge an idea against the cookbook the way the planner judges food: one name is the other's with words left out, and everything the idea names is in the recipe (name or ingredients), stand-ins counted (`_shared/ideaMatch.ts`, used by both the planner and the Recipes page). An idea that adds a food the recipe lacks is a new version and stays. Ideas carry `meal_type` (migration 140); the planner returns `mealType`.
**Applies to:** `supabase/functions/_shared/ideaMatch.ts`, `generate-plan` (suggestedRecipes), `src/hooks/useRecipeIdeas.ts`, `src/components/recipe/MealIdeas.tsx`.

### L-129: "What we have" built every recipe around the same few sauces and old pantry goods
**Bug:** (2026-12-13.) Discover on "What we have" kept making Thousand Island, sauerkraut, Tahini Sauce with Herbs, bacon and multigrain-bread recipes, often named after the sauce.
**Root cause:** Every parallel request got the whole stock in one list sorted by date. The top of that list was sauces and long-life goods years past a best-before date (gelatine 2018, malt vinegar 2019, hoisin), so every request anchored on the same first few items.
**Rule:** Sort the stock before asking: sauces and seasonings only support a dish (and never name it); only fresh food due within the week counts as use-soon; each request features its own foods and is told what the others feature (`_shared/pantryPick.ts`). Never give parallel requests the same ordered list and expect variety. Count a protein once however many kinds are stocked (three tins of tuna made three tuna-salad suggestions in one batch) and give each recipe its own. Cooked meat frozen in portions is stored as a leftover or ready meal but is an ingredient (`isCookedIngredient`): don't drop every leftover from an ingredient list.
**Applies to:** `supabase/functions/recipe-supply` (and any prompt built from inventory sorted by `expires_at`).

### L-130: Dog treats were filed as fridge food, so recipes thought there was lamb
**Bug:** (2026-12-13.) "Why does it think we have lamb?" Costco's PET TREAT (Dog Delights Chewy Lamb Sticks) went from the grocery list into the fridge, and "What we have" suggested lamb meatballs.
**Root cause:** The grocery categoriser only knew "pet food", "dog food", "cat food" and "cat litter" as household supplies; a treat named after a meat was filed by the meat.
**Rule:** Pet treats and chews are household supplies (`Household` keywords), and the recipe builder drops pet items whatever their storage (`PET` in `_shared/pantryPick.ts`). Match pet words with what follows ("dog treats"), never bare "dog", or hot dogs become supplies.
**Applies to:** `src/utils/groceryGeneration.ts` CATEGORY_KEYWORDS, `supabase/functions/_shared/pantryPick.ts`.

### L-131: The pregnancy "re-check" re-planned the whole week and pushed the planner past its time limit
**Bug:** (2026-12-13.) "Why does the pregnancy safety check take so long?" With someone pregnant, every plan sat on "Extra safety check for pregnancy" for a minute or more; one run went to pass 5, was cut off at the 150 s platform limit, and left next week empty with its job stuck on "running".
**Root cause:** The mandatory check was a full correction pass: the model re-assigned all 28 slots (about 4,000 tokens out) just to re-check safety, though unsafe recipes were already kept out of the candidates and a rule filter repaired any that slipped through. It could start as late as 100 s in, so correction passes after it ran past the limit.
**Rule:** A safety review sends only what was chosen and asks only for what is wrong (ids back, `max_tokens` 1024), then lets the deterministic repair act on the answer (`pregnancyUnsafeIds.add`). Never re-generate a whole result to verify one property of it.
**Applies to:** `supabase/functions/generate-plan` (pregnancy review before passes 3–5), `GenerationProgressBar`.

### L-132: The same recipe was lunch and dinner on one day, then the next day's lunch
**Bug:** (2026-12-13.) "It gave me the same thing lunch dinner and the next lunch": Ramen Noodle Bowl on Wednesday lunch and dinner, then Thursday lunch as leftovers (six times in the week).
**Root cause:** On "Only what we have" only 9 of 293 recipes were covered by the house, so the twice-a-week cap found nothing to swap in, and no rule said one day's meals must differ. Later swaps (pregnancy filter, budget, stock) never looked at the day either.
**Rule:** After every other swap and before the eat-slot fill, a recipe appears once per day (dinner keeps it); with "Only what we have" a replacement must leave the house no shorter. Note `smallCatalog` counts the whole cookbook, not the recipes the house covers, so the repeat cap assumes a choice the pool may not have.
**Applies to:** `supabase/functions/generate-plan` (same-day guardrail).

### L-133: iPhone zoomed in whenever a box was tapped
**Bug:** (2026-12-13.) "Can we have it so it stops zooming in on the iPhone?"
**Root cause:** iOS Safari zooms the page when an input, select or textarea under 16px gets focus, and most boxes use `text-sm` (14px) or smaller.
**Rule:** On touch screens (`pointer: coarse`) form controls are at least 16px (global.css). Never fix this with `maximum-scale=1` or `user-scalable=no` in the viewport tag: that takes pinch-zoom away.
**Applies to:** `src/styles/global.css`, any new form control.

### L-134: Shopping mode reuses the page's grouping and toggle
**Idea:** (2026-12-13.) "Shopping mode with a much more compact list."
**Rule:** `ShoppingMode` takes the Grocery page's `categories` and `handleToggle` rather than grouping or ticking on its own, so the aisle/store/recipe choice and the undo/pantry logic stay one code path. With grouping by recipe an item shows under two sections: count it once for totals (by id).
**Applies to:** `src/components/grocery/ShoppingMode.tsx`, `src/pages/GroceryPage.tsx`.

### L-135: A slow model answer left the plan spinning for ever
**Bug:** (2026-12-13.) "New plan is taking a long time again." The job sat at pass 2 for over 5 minutes, status "running", nothing saved.
**Root cause:** The shortlist and assign calls in generate-plan had no time limit. When the large model was slow, the platform killed the function at 150 s before it could write a status, so the job stayed "running" and the page kept waiting.
**Rule:** Every model call in an edge function has an `AbortSignal.timeout` that ends before the platform limit with room for the DB writes. In generate-plan the assign call stops at 70 s into the run and retries on the small model until 105 s; the shortlist stops at 25 s; reviews end by `VERIFY_ABORT_AT_MS`.
**Applies to:** `supabase/functions/generate-plan/index.ts`, any new model call in an edge function.

### L-136: "Plan generation failed" was the daily limit, counting the wrong jobs
**Bug:** (2026-12-13.) "I'm getting plan generation failed." The planner refused with "Maximum 10 generations per 24 hours" after only 2 plans had finished.
**Root cause:** The limit counted every plan_generations row: 6 recipe-step jobs (kind 'steps') and 2 failed runs used up the 10. The page then showed a generic "Plan generation failed" because PlanGrid's catch treated the refusal like a gateway 502.
**Rule:** The plan limit counts kind 'plan' rows that did not end in error or timeout. A refusal from the function (`success: false`) is thrown as `GenerationRefused`, and its message is shown as is.
**Applies to:** `supabase/functions/generate-plan` (rate limit), `src/hooks/usePlanGeneration.ts`, `src/components/plan/PlanGrid.tsx`.

### L-137: Pressing Generate again started a second plan over the first
**Bug:** (2026-12-13.) "It stopped and then when I started again it was partially done … it wasn't showing the first plan anymore." Two runs went at once, and both were cut off.
**Root cause:** PlanGrid followed a run only while its own request was open. After a reload, or the phone putting the app away, the page showed the Generate button again, and the server happily started a second run.
**Rule:** The page picks up a `running` job under 160 s old (each job once), and generate-plan returns a running job for the same plan instead of starting another. Each run writes `_stages` (seconds at each stage) to its job row as it goes, so a run the platform kills still shows where it was: read it before guessing where the time went.
**Applies to:** `src/components/plan/PlanGrid.tsx`, `supabase/functions/generate-plan/index.ts`.

### L-138: "Only what we have" on Suggest alternatives is judged live, on any week
**Ask:** (2026-12-13.) Suggest alternatives must not offer recipes needing shopping after an Only-what-we-have plan, "a toggle", and "available even if you don't have the use only what we have".
**Rule:** The switch is always shown. It checks the recipes of the slot against the inventory now, with the planner's own `buildStock` / `shortOf` (each recipe alone, scale 1, leftovers and ready meals excluded) and the always-on-hand basics. It starts ticked only when the week's latest run had `onlyWhatWeHave`. recipe_ingredients is read with `.range` pages because a read stops at 1000 rows.
**Applies to:** `src/components/plan/SwapSuggestions.tsx`.

### L-139: A side picked from the house's food comes off stock at Close the day
**Ask:** (2026-12-13.) "Link sides to stock", "I'm trying to have the shoestring fries be done with this meal", "we're using up the nuggets".
**Rule:** slot_sides keeps `inventory_item_id` and `servings_each` (migration 141) when picked from "A food we have". `closeDayLines` lists it ticked under Snacks and ready meals, servings each times the people eating minus `not_for`. For sides and logged ready meals, when less than a serving would be left, all of it is taken (`allIfScrapLeft`).
**Applies to:** `src/utils/closeDay.ts`, `src/components/plan/CloseDay.tsx`, `src/components/plan/SideEditor.tsx`, `src/hooks/useSlotSides.ts`.

### L-140: The database went unhealthy after a heavy day; a restart through the Management API cleared it
**Ask:** (2026-12-13.) "things don't look good."
**Rule:** When every query times out, check `GET /v1/projects/{ref}/health?services=db&services=rest&services=auth` before chasing app bugs. Status page fine + db unhealthy = our instance. A restart (`POST /v1/projects/{ref}/restart`, with the user's OK) took about 5 minutes to bring db, rest and auth back.
**Applies to:** operations.

### L-141: A ready meal's amount is set on its card, like a recipe's servings
**Ask:** (2026-12-13.) "I want to be able to set the amount we use before we close the day like how we change on a recipe."
**Rule:** The house-food card ("view nutrition", `HouseFoodNutritionCard`) has "change amount" and "all of it", saved to the slot's `cook_servings` / `cook_servings_meal_id`, the recipe card's own columns. `closeDayLines` takes a set amount first, ticked, over logged or planned servings.
**Applies to:** `src/components/plan/HouseFoodNutrition.tsx`, `src/utils/closeDay.ts`.

### L-142: A side from the house has its own amount, set on its name
**Ask:** (2026-12-13.) "it should be on today page too, linked on the name" and "I have to be able to do it on the added stuff too".
**Rule:** On Today, a ready meal's name opens `HouseFoodNutritionCard` in a dialog. A side with `inventory_item_id` renders through `SideName` (Today, PlanCell, SlotCard); "change amount" takes servings for the whole meal and saves `servings_each` = total / people having it, with its macros scaled to match. The dialog stops click, pointer and double-click events, because portals bubble React events up to the plan card.
**Applies to:** `src/components/plan/SideAmount.tsx`, `src/pages/HomePage.tsx`, `src/utils/houseFood.ts`.

### L-143: Changing or adding an ingredient shows what the house has, with "use it all"
**Ask:** (2026-12-13.) "we need the use this up when we're changing and adding ingredients, or at least to see how much is in the inventory."
**Rule:** In RecipePeek, once the typed food is in the inventory, the note gives every package of it together ("you have 4.25 kg (4250 g)"), and "use it all" sets the amount to all of it in g or ml for the whole cook (typedAmount divides by the cook's scale).
**Applies to:** `src/components/plan/RecipePeek.tsx`.

### L-144: A planner-added side goes when its meal is changed to one that does not need it
**Ask:** (2026-12-13.) "if you change a meal to something that doesn't need a carb and/or veg that should not stay on the calendar."
**Rule:** Trigger `drop_unneeded_planner_sides` (migration 142) runs after an update of `meal_plan_slots.meal_id`. It deletes the slot's `picked_by_planner` sides whose `side_kind` the new main's `needs_side` does not cover ('both' keeps both, null counts as 'none'). Sides added by hand stay. Every meal-changing mutation must also invalidate `['slot-sides']`.
**Applies to:** `supabase/migrations/142_drop_unneeded_planner_sides.sql`, `src/hooks/useMealPlanTemplates.ts`.

### L-145: Leftovers kept in the inventory can be planned by hand
**Ask:** (2026-12-13.) "why can't i add the salsa verde ready meals?" It was a frozen pack saved with `is_leftover` true, and `houseFoods` left out every leftover.
**Rule:** `houseFoods` (picker and plan chat) includes inventory leftovers as kind 'leftover', for Lunch and Dinner unless `ready_meal_slots` says otherwise. Close the day finds a planned or added item by its own id with `heldItem`, which keeps leftovers in; matching recipe ingredients by name (`itemFor` / `inStock`) still leaves leftovers out.
**Applies to:** `supabase/functions/_shared/houseFood.ts`, `src/utils/closeDay.ts`, `src/components/plan/PlanGrid.tsx`.

### L-146: Suggest alternatives works for snacks, with foods from the house
**Ask:** (2026-12-13.) "can we have suggest for snacks?"
**Rule:** SwapSuggestions also lists up to three `houseFoods` that suit the slot, ranked by calories and protein against the current meal (a house item's values come from its `ready:` meal item), screened by name for won't-eat and pregnancy. Choosing one goes through `useAssignInventoryItem`. In PlanGrid, a Snacks slot gets the button when empty or leftovers too (`emptySlot` prop when there is no row). Any test rendering SwapSuggestions must mock `useAssignInventoryItem`.
**Applies to:** `src/components/plan/SwapSuggestions.tsx`, `src/components/plan/PlanGrid.tsx`, `src/utils/swapCandidates.ts`.

### L-147: A leftover pack's nutrition is its recipe's, a serving
**Ask:** (2026-12-13.) Snack suggestions for Thursday's protein-ball pack matched nothing: the pack's meal item had 0 calories.
**Rule:** Inventory leftovers have no `serving_calories`; use `macrosById.get(leftover_from_recipe_id)` for them. A leftover suits the slots its recipe's `meal_types` name. For a Snacks slot, ready meals come after snacks. A planned leftover pack still counts 0 calories in the day's totals (its meal item is written from `serving_*`), which is not fixed yet.
**Applies to:** `src/components/plan/SwapSuggestions.tsx`, `supabase/functions/_shared/houseFood.ts` (`readyMealItemRow`).

### L-148: A leftover pack with no nutrition takes a serving of its recipe
**Ask:** (2026-12-13.) "Yes, fix it" (planned leftover packs counted 0 kcal in the day's totals).
**Rule:** Trigger `fill_leftover_serving` (migration 143), before insert or update of is_leftover / leftover_from_recipe_id / serving_calories on inventory_items: when a leftover has `serving_calories` null, it fills `serving_*` from its recipe's ingredients ÷ servings, and `serving_grams` when empty. Values typed on the pack win. Every path that writes a `ready:` meal item (picker, planner, plan chat) then gets real values. The migration also refilled planned meal items stuck at 0.
**Applies to:** `supabase/migrations/143_leftover_pack_nutrition.sql`.

### L-149: "change amount" on a recipe card keeps the ingredient and changes how much
**Ask:** (2026-12-13.) "there's still no way to just change the amount of the ingredient you already have without having to change the ingredient."
**Rule:** Each ingredient has "change amount" (the amount only, with what the house has and "use it all") and "use something else" (the old swap form). An amount change is saved as a swap to the same food (the inventory's name when the house has it), so the cook, grocery list and Close the day follow it. A swap is shown as an amount change when `with_name` is the same food (`stockName`), "now 150 g this week", not struck through.
**Applies to:** `src/components/plan/RecipePeek.tsx`.

### L-150: An ingredient saved with no nutrition takes the household's values for that food
**Ask:** (2026-12-13.) "the nutrition for the tuna salad sandwich is off too" / "we'll need to do it for all the other recipes."
**Rule:** The recipe writer (recipe-supply, create-recipe-from-suggestion) gave 0 per 100 g for ingredients named after things in the house ("ReaLemon Lemon Juice", "Farmer's Market Spinach"), so Classic Tuna Salad Sandwich came to 77 kcal. Trigger `fill_missing_ingredient_nutrition` (migration 144), before insert on recipe_ingredients, fills a 0 from `ingredient_nutrition_guess`: the same name (or its part before a comma) in another of the household's recipes, else an inventory label (`serving_*` ÷ `serving_grams`). Salt, water, ice, baking soda and sweetener stay 0. Both prompts now ask for real values for store names too. After filling, refresh the recipe `meal_items` (per-serving values) of the recipes changed.
**Applies to:** `supabase/migrations/144_fill_missing_ingredient_nutrition.sql`, `supabase/functions/recipe-supply/index.ts`, `supabase/functions/create-recipe-from-suggestion/index.ts`.

### L-151: Sides added to a meal are logged with it
**Ask:** (2026-12-13.) "the added foods like the fries need to be available in the log."
**Rule:** `LogMealModal` takes the slot's `sides` (Today and the Plan both pass them) and lists the ones not in `not_for` for this person, ticked, with − / + in half portions (1 = the planned amount; a side from the house shows servings_each × portions). Each ticked side is its own food_logs row: `item_type 'side'`, `meal_id` null (a meal_id would add to the main's servings in Close the day), per-serving values from slot_sides. "Log all planned" logs them too, at 1 portion. `closeDayLines` skips `item_type 'side'` logs: the planned side already comes out of stock.
**Applies to:** `src/components/log/LogMealModal.tsx`, `src/utils/closeDay.ts`, `src/components/plan/CloseDay.tsx`.
Also (same day, "I want to see it in the place where I can just press the plus one in the log"): `DailyLogList` lists each side not logged yet under "Planned (not logged)" with its own + (`unloggedSides` / `onLogSide`, built in HomePage from the day's unskipped slots, `not_for`, and the side logs by slot and name), logged straight away at 1 portion through `sideLogRow`. "Log all planned" logs the same list.
And: `LogMealModal` leaves out a side this person already logged today (an `item_type 'side'` log with the slot and name), read through `useFoodLogs`; a side logged by its + and then the meal through the window had gone in twice.
And ("I can't remove ingredients from the recipes now"): splitting "change" hid "Leave out" inside "use something else". Each ingredient's links are now "change amount · use something else · leave out"; a way to do something must not move behind another tap without saying so.

### L-152: Foods the house has under one name are shown package by package, with the brand
**Ask:** (2026-12-13.) "can we see brands on the stuff we have in the inventory when we're using something else? I want to see the difference between our spaghettis"
**Rule:** In RecipePeek's house matches, a chip shows the brands under that name ("Spaghetti · No Name / Antonio Amato"), and once a food is chosen each package is listed (`peek-stock-packages`): brand, what is left, and its label per serving when saved. A swap still stores only the name (`with_name`), so which package gets used is not recorded.
**Applies to:** `src/components/plan/RecipePeek.tsx`.
Then ("Yes, add it"): migration 145 adds `plan_ingredient_swaps.with_item_id` (on delete set null). With two packages by the name, RecipePeek lists them as choices ("Tap the one to use"), and the swap saves the one picked. `applyIngredientSwaps` carries it as `inventory_item_id` on the line; `itemFor` (Close the day) and `computeFifoDeductions` (cook mode, Mark as cooked, through `FifoNeed.item_id`) take that package first; `swappedServing`'s `nutritionOf(name, itemId)` uses its label. The card and cook mode show "Spaghetti (Antonio Amato)".

## L-153 A meal made on a day chosen earlier in the week (2026-12-13)
Asked: "I want to make the oat claws on monday". Migration 146 adds `meal_plan_slots.make_on_day` (plan day index); a chosen day also sets `make_day_before = true`, so every "made ahead?" check (cookedOn, startLine, CloseDay's earlier cook rows) holds without change. Only code that needs the *day* reads it: `makeDayOf` in prepAhead.ts (thaw's cook day), `prepNotices` (shows from the chosen day until it is eaten, "made today" / "planned for Monday and not made yet"), and the evening digest (no "prep tonight" for a slot with a chosen day). "The day before" is still stored as make_on_day null + make_day_before true. RecipePeek's checkbox became a "Make it" select; it needs `weekStart` to name days.

## L-154 Next week's slots shifted by 7 must shift make_on_day too (2026-12-13)
Asked: "why is it saying prep is needed for banana oat claws today?" (Sunday). HomePage's `aheadSlots` adds next week's slots with `day_index + 7` so Prep and Thaw can look across the week's end, but left `make_on_day` at 0, so Monday's oat claws read as this week's Monday, past and "not made yet". Any field that is a plan day index must move with `day_index` when weeks are joined.
Then ("Keep, fix wording"): a prep notice two days out (`tonight: false`) said "made tonight, for Tue breakfast" under "Can be prepped ahead now". It now names its own night: "made Monday night (or tonight, if easier), for Tue breakfast"; a started one says "start it Monday night".

## L-155 Recents in the logging search (2026-12-13)
Asked: "can we see a recents in the search for logging?". `useRecentFoods` (useFoodLogs.ts) reads the member's last 90 days of food logs (food, usda, cnf, off, inventory, side; not meals, water or recipes), newest first, one per name and brand, 15 at most. Its key `['food-logs', household, 'recent', member]` sits under the food-logs prefix, so a new log refreshes it. FoodSearchOverlay shows them as "Recent" on the Search tab (log mode only), filtered by what is typed; + logs a copy on the day shown with slot null, and a side comes back as item_type 'food' so Close the day takes it from the house. Test mocks of useFoodSearch must return a stable object, or SearchTab's "new results" check loops.

## L-156 Ate out (2026-12-13)
Asked: "for something I ate away from the house, should I make sure to use a generic food so it doesn't come out of the inventory?" Generic names don't help: closeDayLines matches hand logs by name, then by stockName. Migration 147 adds `food_logs.ate_out`; closeDayLines skips those hand logs. Set from a switch at the top of FoodSearchOverlay (applies to everything logged from it, recents too) and on the entry's edit window (not for planned meals or sides); the entry shows "ate out".
Then ("why don't i have the recents when I look to log for others in the family?"): the others had 2 to 6 food logs in 90 days, so their Recent list was all but empty. `useRecentFoods` now reads the household's recent food logs and lists the member's own first, then the rest of the family's, one per food.

## L-157 Swapping two meals must move their settings with them (2026-12-15)
Asked: "I swapped lunch and dinner today but the servings didn't change for the people eating". PlanGrid's executeSwap put each meal into the other slot with `useAssignSlot`, whose upsert wipes the slot's meal settings (fill_source, leftover link, extra portions) and leaves lock, sides and hand-set servings behind. Tuesday's pulled pork (leftovers of Monday's slow cooker) moved to lunch as a fresh cook (x0.3 from 2:45 am) and Monday's batch dropped from x0.8 to x0.4. Migration 148 `swap_plan_slots(a, b)` swaps every meal-attached column in one step (meal, lock, override, fill, leftover link, extra/freezer portions, make day, cook and member servings), moves slot_sides, repoints other slots' leftover links, clears links and planner "leftover" marks that end up before their cook, and clears a make_on_day later than the new day. A slot keeps only its place and what belongs to the place (who eats, packed lunches, skips, meals away). When adding a column to meal_plan_slots, decide which side it is on and add it to swap_plan_slots if it belongs to the meal.

## L-158 Row security rules must call their functions once, not per row (2026-12-15)
Supabase emailed that the project was using up its Disk IO budget. The database charts showed the cause: the free server's ~400 MB of memory was full and about 395 MB had spilled to swap on disk. Disk reads and writes were low; the swapping was what used the budget. The heaviest queries were recipe lists with ingredients (~1.4 s, ~16,000 buffer reads each): 73 RLS policies called `get_user_household_id()` (and a few `auth.uid()`) bare, so Postgres ran the household lookup for every row checked, about 3,600 times for one list. Migration 149 wraps every call as `(select get_user_household_id())`, which runs once per query (276 ms -> 97 ms for the test list); a rollback dry run counted the rows one user can see in all 49 tables before and after, with no difference. **Rule:** in a policy, always write `(select get_user_household_id())`, `(select get_user_household_role())` and `(select auth.uid())`, never the bare call. Migration 150 trims pg_cron's run log (never cleared: 26,000 rows since July), keeps three days with a nightly purge job, and makes the every-2-minutes notes job call the function only when a note is waiting. Check memory and swap first in Observability -> Database (Supabase dashboard) when this email comes; the policy snapshot from before 149 is in nourishplan-private/undo-log/2026-12-15-policies-before-149.json.
Then: after the restart, the live app briefly showed "Create a Household" (/setup). AuthGuard (App.tsx) sent anyone without household data to /setup, and a failed household read (database restarting, no connection) left the data empty, the same as having no household, so someone could have made a second household during the outage. AuthGuard now shows "Can't reach NourishPlan right now" with Try again when the household query fails and nothing is cached, and retries every 15 seconds. **Rule:** a failed read is never "nothing there"; never route on an empty result without checking `isError`.
Then ("see if there's anything else you can do to improve this"), three more drains: (1) Migration 151: recipe_ingredients, meal_items and meal_plan_slots policies used a correlated `EXISTS (... where parent.id = row.parent_id ...)`, run once per row even with the functions wrapped; rewritten as `parent_id IN (select the ids my household owns)`, which Postgres builds once and hashes (cookbook with ingredients: 12,800 buffer reads / 81 ms -> 2,055 / 12 ms). Dry run for all 12 users compared the ids each can see in the three tables: identical. **Rule:** a policy on a child table is `parent_id in (select id from parent where ...)`, not a correlated EXISTS. (2) `useRecipes` selected `*`: 950 kB for 389 recipes, 655 kB of it `instructions`, on most pages and again on every app open. It now selects RECIPE_LIST_COLUMNS (everything but instructions; a compile-time check fails when database.gen.ts gains a recipes column the list lacks) and returns `RecipeSummary`; steps come from useRecipe / useRecipeSteps for one recipe or `useRecipeInstructions(ids)` for a few (Today's start-by line). (3) The Plan page opened a Realtime `postgres_changes` channel through useMissingIngredients -> useGroceryItems; while any such channel is open Realtime polls the database's change log about once a second (2,760 polls in 44 minutes). `useGroceryItems(listId, { live: false })` skips the channel; only the Grocery page and cook mode keep one. **Rule:** never subscribe to postgres_changes from a hook that pages other than the one needing live updates also use.
(4) Migration 152 `recipe_macros(household)`: useRecipeMacros downloaded every ingredient of every recipe (3,624 rows, 452 kB, ~750 ms) to add up per-serving macros on the device; the function returns `{recipe_id: [calories, protein, fat, carbs]}` (32 kB). Checked against the old sum for all 389 recipes: largest difference 5e-13. Measured after all four: the server answers API requests one after another (12 parallel tiny requests came back 55 ms apart), so a page's load time is roughly the sum of its requests; one Plan page load is 38 requests. **Rule:** for totals over a whole table, add them up in SQL and send the totals; count requests per page before adding another query to a page.

## L-159 A meal not rated on its day is asked about the next day (2026-12-16)
Asked: "Can we be prompted again to rate meals the next day if we didn't the first?" useUnratedCookedMeals only asked about meals whose day was today, so a meal skipped at dinner was never asked about again. The day logic moved to `src/utils/ratingDue.ts` (`dueRatingDays`, tested in tests/ratingDue.test.ts): a meal eaten yesterday (cooked yesterday, or made ahead and logged yesterday) is asked about today too, once; a rating given on the meal's day or later, or 4 stars or more ever, settles it (`ratingSettles`). The card heading says "yesterday's" / "yesterday's and today's" and, when it mixes days, yesterday's rows say "yesterday". Cooks are read from three days before yesterday, and food logs for both days.

## L-160 A child's reactions are kept apart from the star ratings (2026-12-16)
Asked for "a separate rating system for us to mark how Alex likes meals that won't impact the plan too much. It's mostly data for us." Stars in recipe_ratings (including ones given for a member profile) feed the planner's averages and favourite tier, generate-plan's per-member ratings, recipe-supply's new-recipe picks, analyze-ratings' AI tags and the Insights list, so a few "wouldn't eat it" ratings for a toddler would push family favourites out of the plan. Migration 153 adds `child_meal_reactions` (child, recipe, day eaten, loved / some / refused / skipped, note; one row per child, recipe and day, upserted). Today asks "How did Alex do?" for the same due meals as the stars (`fetchDueMeals` in useRatings.ts, shared); the recipe page shows each child's record and marks today; Insights has "Alex at the Table". **Rule:** nothing that plans or suggests meals reads child_meal_reactions; if the planner is ever given it, add it as a light tie-breaker hint only, and say so to the family first.

## L-161 A question about one person must check that person was at the meal
**What happened:** Alex's "How did Alex do?" card asked about a lunch Alex was away for (daycare), because it reused the household-wide "what was cooked" lookup used by the star ratings.
**Rule:** Anything that asks about one person and a meal (reactions, ratings for a profile, per-person logs) filters by that person's schedule status for the day (the week's exception first, then the usual week), plan_slot_skips, and member_servings of 0. Use `childWasAtMeal` / `fetchDueMealsWithSlots` rather than the bare recipe list.

## L-162 Notifications left no record, so "I'm not getting all of them" could not be checked (2026-12-17)
**What happened:** Stacy felt some notifications were missing. The cron jobs had all run, but pg_net keeps responses only ~6 hours and sendPush only returned counts, so earlier days' sends, failures and skips (no morning text, day already closed) could not be traced.
**Rule:** Every push goes through `sendPush` in `_shared/push.ts`, which writes `push_log` (migration 154: sent / gone / error with the push service's reply). A notification that is due but not sent calls `logSkippedPush` with why. The daily tick purges rows older than 30 days. To check a missed one: `select at, title, outcome, detail, push_service from push_log where household_id = … order by at desc`.

## L-163 A phone's push address can go dead while Apple still accepts sends to it (2026-12-17)
**What happened:** Stacy's iPhone stopped showing notifications. Her one push_subscriptions row (made 2026-12-02) still got "sent" from web.push.apple.com, for the 8 am push and for a test, but nothing reached the phone. The app only saved a device's address when notifications were turned on in Settings, and Settings only re-pointed a row whose endpoint matched, so a new address on the phone was never saved.
**Rule:** `PushLinkKeeper` (in AppShell) calls `keepPushLinked` on every app open: with permission granted, the device's current subscription is upserted (made again if missing, for someone who has notifications on), unless notifications were turned off on that device (`push-turned-off` in localStorage). A "sent" in push_log is not proof of delivery; to test a device, use the scheduled-tasks `test-push` task with its subscription id.

## L-164 Fitting portions to targets hid a multiplier; recipes are sized by the meal instead (2026-12-18)
**What happened:** "1 serving" for a parent was really 1.71 written servings at every meal, because recipes as written averaged 68% of a meal. Relabelling it as a family serving left single meals between 58% and 158% of their target, and decimals in the log.
**Rule:** In a household where everyone with targets has a `portion_fraction` (a parent 1, a child ½), recipes are counted in meal-sized servings (`mealSizedServings` in `_shared/recipeServings.ts`): `recipes.servings` is numeric and takes halves (never `parseInt` it), `written_servings` keeps the written yield (the piece count for a recipe made as pieces: use `piecesPerServing`). Per-serving values saved elsewhere follow by trigger (migration 157: `meal_items`, `cooked_grams_per_serving`); anything new that stores a per-serving value of a recipe must follow too. New recipes are sized by `sizeRecipeByMeal` in the importers; re-run `tools/rebase-recipes.ts` (private repo) after a change of targets.

## L-165 A main's serving left a guessed gap for a side nobody planned; sides are chosen on the recipe instead (2026-12-18)
**What happened:** Meal-sized servings left 230 kcal for "a carb" and 115 for "a veggie" on 85 mains, but no side was ever on the plan, so those meals read short. A fixed gap is also never the household's actual bun or rice.
**Rule:** A recipe's usual sides live in `recipe_sides` (migration 158) and are put on its meal by a trigger on `meal_plan_slots` (`add_usual_sides`), as `slot_sides` rows with `from_usual`; never insert them from the app or the planner, and never delete `from_usual` rows when re-planning (they leave with the meal). A side with `by_share` is eaten by share: count it with `sidePeople` (shares, not people) wherever a side is logged, bought or taken out of the inventory. `mealSizedServings` takes the sides' real calories (`sideCalories`); re-run `tools/rebase-recipes.ts` after changing usual sides in bulk. `set_config(..., true)` lasts the whole transaction, so reset it at the end of the function that set it. A component rendered in tests without a QueryClient (SlotCard, PlanCell) must not gain a data hook: put the hook in the leaf that needs it (`HouseSideName`).

## L-166 A test plan after re-sizing showed three old faults: a 15-serving bag "made whole", a snack counted twice, stale meal calories (2026-12-18)
**What happened:** Generating next week's plan gave two parents 7½ servings each of chicken strips (the rule for a box of Kraft Dinner made the whole 15-serving bag); a snack read 351 kcal because the planner found the recipe's meal by name, picked the made batch's ready meal with the same name and added the recipe to it; and a rice bowl read 346 kcal where the recipe is 502, because a meal's saved values were written once and never followed a later nutrition fix. Leftover extras also gave "make 4.17".
**Rule:** `houseServings` makes whole containers only when that lands within a third of what the meal wants; otherwise each eater takes servings rounded to the half. A recipe's meal is the meal holding that recipe and nothing else (planner and `useGetOrCreateMealForRecipe`), never a meal found by name. Meal copies follow `recipe_ingredients` by trigger (migration 159) as well as `recipes.servings` (157): do not refresh `meal_items` by hand. With set shares, servings to make with extra or freezer portions round up to the next half. After any change to portions or recipe sizes, run a real plan (`plan-test.mjs` in the private tools, on a week the household agreed to) and read `portion-audit.ts` line by line.

## L-167 Ready meals were sized to fill the meal without looking at the house's stock (2026-12-18)
**What happened:** With "Only what we have", a soup lunch read 9 servings each (10 cans, 2 in the house), drumsticks 9 with 6 in the house, and the planner's note said "uses 2 of 4" for a meal that ate 7 servings, because it counted one serving a person. One-each items went the other way: a 100 kcal oatmeal packet or a 50 kcal soup packet each was planned as a dinner. A later week also planned with food this week still had to eat. The test tool once read the previous run's row as its own result.
**Rule:** How much of a house food a meal takes lives in `_shared/houseServings.ts`, used by the app's `weekPortions` and the planner alike. `weekPortions` takes `servings_left` on each house item and draws the week's meals from it in eating order (`settledDays`: past and closed days neither draw nor are capped); a week still to come first takes off what the week before has left to eat (`useNutritionGaps`, and the planner before its fill). `fillEatSlots` gets `servingsFor` → `{ want, least }`: a ready meal is placed only when what the house has left reaches `least` (two thirds of the meal for food shared out, one for everybody for things eaten whole, and at lunch and dinner at least a third of the meal's calories). A tool that waits for a job must only accept a row created after it started.

## L-168 Regenerate on next week's grocery list rebuilt this week's; amount labels could not be the grams they stood for (2026-12-19)
**What happened:** The Grocery page shows this week or next, but `useGenerateGroceryList` took no week and always used the plan covering today. On the next-week view "Regenerate list" rebuilt this week's list (clearing its ticks) and left next week's empty. Separately, 12 recipe labels could not be their grams ("1 can (796 ml)" for 240 g of beans, "1.75 kg" for 793 g of chicken): the AI's unit rules gave 796 ml as the only can example.
**Rule:** A mutation behind a page that can show two weeks takes the week on screen as its argument (`generateMutation.mutate(weekStart)`); never work the week out again from today inside it. A display amount saved by a function goes through `sanitizeDisplayUnit(raw, grams)`, which drops a label that cannot be the weight (`displayFitsGrams`). Stock matching reads a name both ways round (`turnedRound`: "Oil - Sesame", "Miso Paste, White") and drops a leading "Spices," heading; a branded match tops up a same-name item that is not enough.

## L-169 Meals put on the plan by hand had no house stand-ins, so the grocery list asked for foods a stand-in covered (2026-12-19)
**What happened:** Only generate-plan saved the close stand-ins (`swapsOf` → `plan_ingredient_swaps`, `auto: true`), so a meal placed by hand listed white onion to buy with yellow onions in the house. The first fix then swapped light red kidney beans for black beans although dark red kidney beans were in stock: one wide bean group treats every bean as equally near.
**Rule:** The grocery list works out the stand-ins for every recipe on the plan before it counts (`missingStandIns` in `src/utils/houseStandIns.ts`) and saves the missing ones as the week's auto swaps; an ingredient that already has a swap row is never touched. In `CLOSE_GROUPS` a narrower group goes above the wide one (kidney beans before all beans): the first group listed is tried first. A product whose name carries kind words ("Large Flake … Grain Oats") is not matched by a close group: it is the same food under another name, so it is named in `foodNames.ts` (`lessHeading` reads large flake and old-fashioned oats as "rolled oats"). The list makes broth from bouillon as the planner does (`brothKind` / `bouillonKind`), after the broth in the house is used. Bouillon is always counted as the broth it makes with water (`brothPerBouillonGram`: a sachet a cup, a cube two, loose powder 50 times its weight), in the planner, the list and the cook deduction (`computeFifoDeductions`), never gram for gram. A count item's weight of one comes from `gramsOfOne` (its own `unit_size` first), not from the saved price alone.

## L-170 A suggestion list under a text box at the bottom of a page fell behind the phone's footer bar (2026-12-20)
**What happened:** "Using something else" on a plan issue opens a `SuggestInput` at the very bottom of the Plan page. Its list hung below the box at z-index 30, under the fixed `TabBar` (z-40), so the foods offered could not be tapped. On the recipe card, a swap's amount left blank silently kept the recipe's weight, and a swap could not be given a new amount without taking it off first.
**Rule:** A list drawn under a control must check the room below it: `SuggestInput` opens upward when the box is within the list's height of the bottom of the visual viewport (keyboard included) less the footer bar, and sits at z-index 45, above the `TabBar` and below modals (z-50). On the recipe card a default that is applied silently gets a visible control ("same amount" fills the box with the recipe's weight for the cook, and stays a weight whatever food is picked next), and a saved swap's amount is changed in place with `useUpdatePlanIngredientAmount`, which keeps its food, `rule_id` and `auto`. The live site refuses to be framed and Chrome's window would not resize, so a phone layout cannot be checked from the desktop Chrome tab: check the rule in a test instead.

## L-171 The recipe helpers were sent only the first 200 foods in the house, so the spice rack and the tins were never seen (2026-12-20)
**What happened:** `recipe-edit` and `suggest-recipe-changes` cut the inventory names at 200, and `recipe-chat` cut its inventory at 120. The house holds 283 ingredient names, and the list arrives soonest-to-expire first, so the foods with no expiry date were the ones dropped: every spice, the tinned beans and tomatoes, flour, pasta, rice. The helper then said a food was not in the house, or offered something to buy.
**Rule:** A cap on a list sent to a model is a guard against abuse, not a size the real data may reach: set it well above what a household holds (`MAX_INVENTORY = 600`), and when a helper "does not see" something, count the real rows against every `slice` on the way before looking at the prompt.

## L-172 "Ask for this recipe to be deleted" was saved with the rating and shown nowhere (2026-12-20)
**What happened:** The tick on a low rating wrote `recipe_ratings.delete_requested` and a system note, but no screen read the column: the recipe showed as "Feedback to work in" with only the stars, and a request with 4 or 5 stars and no text would not have shown at all.
**Rule:** A column a form writes must be read by the screen that acts on it, in the same change. Both readers of open feedback (`RecipesPage` and `RecipeSuggestions`) select `delete_requested`, count it as open feedback on its own, and say it in words ("Asked to delete").

## L-173 A new kind of recipe (Beverage) is listed in many places, and the kind filters showed recipes that were not that kind (2026-12-20)
**What happened:** Adding the Beverage kind meant finding every place the kinds that are not a meal were written out by hand: the builder, the side settings, the usual sides, "which meals need a side", the Recipes filter, the add-to-a-meal form, `generate-plan`, `plan-chat`, and four functions that each keep their own list of valid `meal_types` (`_shared/recipeProposals.ts`, `import-recipe`, `create-recipe-from-suggestion`, and the prompts in `recipe-supply` and `recipe-chat`). The Recipes filter also counted a recipe with nothing picked as fitting any chip, so Dessert or Side would have listed it too.
**Rule:** On the client, ask `isNotAMeal()` / `NOT_A_MEAL_TYPES` (`src/utils/recipeSupply.ts`) and never write the list out again. A new kind also goes in: the filter in `generate-plan` that drops recipes before planning, the catalogue in `plan-chat`, each function's valid list and prompt, and `tests/beverageKind.test.ts`. A drink with alcohol is judged by `containsAlcohol` (beverages only) and starts left off (`slot_sides.not_for`) for children and anyone pregnant; the pregnancy rules for food are a separate list and were not widened.

## L-174 "Use something else" on the grocery list failed for a recipe added as a course (2026-12-20)
**What happened:** The list item "Greek Yogurt Plain" was for Vegetarian Borscht, which was on Monday as a course (`slot_sides`), not as a meal. `useSwapGroceryItem` looked for the item's recipes only through `meal_plan_slots`, found none, and threw "The recipes for this item are not on the plan"; the screen said only "That could not be changed. Try again."
**Rule:** A recipe is on a plan three ways: as a meal (`meal_plan_slots` → `meal_items`), as a course, side or drink (`slot_sides.recipe_id`), and as something else to make (`plan_extras.recipe_id`). Anything that asks "which recipes are on this plan" reads all three, as `useGenerateGroceryList` does. Also: a Beverage with a meal picked as well is still a meal (`isDrinkOnly` in `src/utils/recipeSupply.ts`); only a drink with no meal is kept out of Generate.

## L-175 Grocery line combining was built and taken out the same day; its table and column are still in the database (2026-12-20)
**What happened:** One line for one thing to buy ("Greek yogurt", "Plain Greek Yogurt") and "Combine with…" / "Split" on the Grocery page went live in `ba96154`, with a rework of "Use something else" on top (`c691a2c`). Stacy asked for the old way back, then for the combining to go as well; both were reverted. Migration 163 had already been applied, and one line had been combined by hand on the live list.
**Rule:** `grocery_same_as` and `grocery_items.combined_from` (migration 163) exist in the database and in `database.gen.ts` and nothing reads them: do not build on them or drop them without Stacy asking. The list is filed by food id, then exact name, as before. Do not bring line combining or the swap rework back unasked; the code is in git at `ba96154` and `c691a2c`.
**Also:** a script that reads `.env.local` for a test password is refused by the permission check here, like reading the file. To check a new table's member policies without signing in, run the statements through `run.mjs` in one transaction as the test user (`set_config('request.jwt.claims', ...)`, `set local role authenticated`) and roll it back.

## L-175 The grocery list split a food it was short of into "have" and "buy" lines (2026-12-20)
**What happened:** With 200 g of a 2 kg bag of frozen berries in the freezer and 234 g needed, the list showed "Already have 200 g" and "Buy 34 g" as two lines. Nobody buys 34 g of berries, and a food is one thing to buy; the same happened to yogurt (29 g had, 1.2 kg to buy) and beets.
**Rule:** `subtractInventory` gives a food that is partly in the house ONE line to buy, for what is short, carrying `covered_grams` and `total_needed_grams`; the generator writes `inHouseNote()` ("200 g in the house of 234 g") on it. Only a food fully in the house goes to "Already have".

## L-176 Changing a list line's amount kept the old cost, and could rewrite the saved price (2026-12-20)
**What happened:** Stacy changed the berry line from 34 g to the 2 kg bag she has to buy; the cost stayed $0.15, the price of 34 g, because the form's cost field still held it. On a hand-added line (lemons, 1 → 2) the same Save would also have stored "2 for $1" as the lemons' saved price.
**Rule:** In `GroceryItemEdit`, a change of the amount alone (cost, name and unit untouched) scales the line's cost with the amount and saves no price. Only a cost the person types is a new price.

## L-177 On the last day of a week, the thaw card missed what was changed on next week's meals (2026-12-20)
**What happened:** On Sunday, Stacy added bacon to Monday's scrambled eggs, and "Take out of the freezer" never asked for the frozen bacon. The Today page passes next week's meals to the thaw card as days 7 to 13, but the card read only this week's plan's ingredient changes and courses, so next week's "add bacon" was never seen.
**Rule:** Anything that joins next week's slots onto this week's (thaw, prep ahead, cook lists) must also read next week's `plan_ingredient_swaps` and `slot_sides` (days +7), and apply each plan's swaps only to its own slots: the same recipe can be in both weeks with different changes. `ThawNotices` takes `nextPlanId`; ingredients and slots carry `plan_id`.

## L-178 Every food added with its label was still queued for a label lookup (2026-12-20)
**What happened:** After Stacy split her bacon into a fridge pack and two freezer packs, both new packs showed "Looking up label…" though they carried the label. In `queue_label_lookup()` the skip test `not (serving_calories is null or nutrition_source = 'estimate')` is NULL when `nutrition_source` is null, so labelled food fell through to 'pending'. A lookup that finds a web label replaces the household's own.
**Rule:** In SQL, compare a nullable column with `is not distinct from` / `is distinct from`, never `=`, inside `not (...)` or `or` chains (migration 165).

## L-179 Freezer servings from a cook were treated as a bought ready meal (2026-12-20)
**What happened:** "Put 3 servings in the freezer" saved the pasta with no recipe on it and an estimated label, so it was looked up online, found nothing, and sat in "Needs checking". Also, the thaw card asked for 400 g of bacon kept in 500 g packs, offering "Move 400 g" (0.8 of a pack) or all of it.
**Rule:** Anything cooked at home carries `leftover_from_recipe_id`; the label badge and "Needs checking" skip it. Thaw amounts for items in `units` with a known `unit_size` are whole packs, rounded up (`packsFor`), and such packs in the fridge count against what the meals need.

## L-180 Deep-frying oil counted as eaten, so fried recipes were sized as 15 to 25 meals (2026-12-20)
**What happened:** "Classic Battered Fried Cod" was written with 2 L of canola to fry in. All 1,920 g counted toward its nutrition (17,000 kcal), so meal-sized servings made it 25.5 servings and Monday's cook came out at about a tenth of the recipe: fractions of a fillet and spoonfuls of flour. Two fish-and-chips recipes were 15 and 15.5 servings for the same reason.
**Rule:** Migration 166 (`count_frying_oil_absorbed`, after insert on `recipe_ingredients`): in a recipe that fries, oil of 250 g or more (or named for frying) counts only what soaks in, 10% of the weight of the rest of the recipe, by scaling its per-100 g nutrition. The written amount stays for shopping. A recipe fixed by hand needs its servings and its `meal_items` per-serving values recomputed together: the servings trigger scales meal_items by old/new servings and assumes the totals did not change.

## L-181 "Regenerate list" forgot the lines marked "We have it" (2026-12-22)
**What happened:** "We have it" only set a generated row's note to `inventory-covered`. Regenerate deletes every generated row and works the list out again from the plan and the stock, so a food the household had said it has, but that is not in the stock, came straight back as something to buy. Found when a regenerate on the live list undid three marks made minutes earlier.
**Rule:** Anything the household says on a generated row has to be stored where a regenerate can read it before it deletes. The mark is `grocery_items.marked_have` (migration 170), set by "We have it" and cleared by "Need it"; `useGenerateGroceryList` reads the marked rows first and `keepsHaveMark` keeps the mark for the same food when the week needs no more of it than was marked. "Need it" on a row the generator put under "Already have" is still forgotten by a regenerate. Before pressing Regenerate on a household's real list to test something, look at what was changed on it by hand in the last hour.

## L-182 Idle every-minute jobs made the server write 11.5 GB a day (2026-12-28)
**What happened:** Supabase warned about Disk IO again (Nov 30, Dec 8, Dec 15, Dec 28). L-158 had cut memory use and trimmed pg_cron's log, but pg_cron still wrote that log on every run. `archive_timeout` is 120 s and `archive_mode` is on: if anything at all was written, the server closes a 16 MB log segment, pads it with zeros, writes it out and ships it. Three jobs running every one or two minutes meant 720 segments a day: 10,614 in 14.8 days (170 GB) for 106 MB of real changes. Each run also opened a new connection.
**Fix:** Migration 175. The timers, labels and notes jobs are inactive until a row needs them: a trigger (`cron_wake`) switches the job on, and the job's own last statement (`cron_match_work`) switches it off when nothing is waiting; the hourly job checks all three as a safety net. A job switching itself off shows as "job canceled" in cron.job_run_details; that is normal. Live channels (`useLiveRows`) close after the page has been hidden for a minute.
**Rule:** No pg_cron job runs every few minutes around the clock. Start it from the row that needs it, and let it switch itself off. To check: `select archived_count, stats_reset from pg_stat_archiver` (a quiet hour should add 2 or 3, not 30). The memory and swap charts are only in the Supabase dashboard.

## L-183 New recipes did not clear their food from "no recipe uses" (2026-12-28)
**What happened:** Stacy added four soy milk drinks for the "Barista Soy" carton and it stayed on the list. The recipes say "Barista Soy Milk", and `usesStockItem` needs both names to end on the same word. Fusilli ("fusilli pasta"), bouillon ("vegetable broth"), "Balsamic Vinegar of Modena", "… Peppers 2.5lb Bag" and "Butternut Squash Chunks" were missed the same way.
**Rule:** Pack wording belongs in `packPlain`. After changing it, compare old and new over every stock name and ingredient name in the household, and read each new pair: the first try made plain "pepper" match sweet peppers. Discover opened from a food ("Uses up X") tells the model to write that ingredient's name exactly. Also: never put every recipe id in an `.in('id', …)` request (17,000 characters at 440 recipes); filter by household. App updates wait while a window (`aria-modal`) is open.
**Also:** some foods go by two names with no shared last word (Chipotle Powder and "ground chipotle chile", Graham Crackers and "Graham Wafer Crumbs"). Those pairs are in `SAME_FOOD` in `foodNames.ts`: add only the same food there, never a stand-in, with a test for the nearest wrong one.
**And:** a jar of soup base makes broth like bouillon does (`bouillonKind`, 6 g a cup). `brothPerBouillonGram` took any pack kept by count as one cube, so a 597 g jar would have made two cups: over 30 g is a jar, counted by weight.
**Stand-ins:** when Stacy says one food can count as another (sugar free syrup for maple syrup), it goes in `HOUSE_STAND_INS` (foodNames.ts), one way only. `standsInFor` / `standInsAmong` then use it in all four places: the no-recipe list, the grocery list, the planner and what a cook takes out, always after the real food. Dip pouches ("… Sauce pouch") count as their sauce there too.
**Not everything needs a recipe (Stacy, 2026-12-28):** snacks, drinks, seasonings, sauces and baking supplies are left off the no-recipe list unless marked "use this up". A drink marked not for cooking (`eat_as_is`) shows as Drink and is never planned as a snack (`isDrinkName`, houseFood.ts).
**Again (2026-12-28, evening):** new matching rules (stand-ins, SAME_FOOD, bouillon) ran their regexes on every pair and a plan was cut off after its meals were saved. Every per-name test in `foodNames.ts` now runs once per name (`remembered`, `sharesPair`, `askedForms`/`productForms`): every recipe against the stock went from 355 to 106 ms. After any new matching rule, time it on the real household before deploying, not only the tests.

## L-184 The same few recipes filled the week (2026-12-28)
**What happened:** Mutter Paneer was on three meals, bean pasta twice, and sliders the day after sliders; 8 of 14 meals said "Swapped to fit the budget". The household's own list items came to $101.38 of a $100 budget, dog bags included, so the meals had $0 and every slot was swapped for the cheapest recipe. The chicken on the list was paid for in that sum but not known as food: its shop name was over the 40 characters `plannableListName` allows. The limit of two counted neither leftovers nor locked meals.
**Rule:** Only food on the list comes out of the meals' budget (`listedFoodCost`), and listed food with a cost is in the stock the meals are costed against (`paidListedFood`), so nothing is paid twice. Repeats are decided in one place (`planRepeats.ts`): a main meal is cooked once a week and comes back once as leftovers, counting locked meals and food frozen from a recipe. Every search that swaps recipes gets `usedElsewhere` and `avoidRepeats`, and the budget fit gets `preference`, or it always lands on the same cheapest recipes.

## L-185 Different recipes, the same meal over and over (2026-12-28)
**What happened:** After L-184 no recipe repeated, but one week had a chicken stir fry, a Thai chicken stir fry and a Thai chicken curry on three nights running, with cereal planned as a lunch. The planner compared dish names only, two stir fries were allowed, and a ready meal saved without its meals was offered at lunch and dinner.
**Rule:** What makes two meals "the same kind" lives in `mealVariety.ts`: main meat or fish (from the ingredients), cuisine (from the name) and dish (`dishKind.ts`). The same meat is dinner at most twice and never two nights running; a cuisine likewise. The check (`varietyClash`) goes to every step that can swap a meal (the variety guardrail, both fits, the pregnancy filter, the same-day step): a step added later must take it too, or it brings the sameness back, as the protein fit did with repeats. It is a preference: with nothing varied free, the meal stays. A small cookbook (the test family has 10 dinners, 3 of them chicken) will still show chicken three times.

## L-186 The recipe helper could not see most saved recipes (2026-12-28)
**What happened:** Stacy asked the helper for "the chicken shawarma but with breast" and it said no such recipe was saved. It was sent 150 recipe names of 456, in no order, and never any recipe's ingredients or steps.
**Rule:** A cap sized for a small cookbook hides most of a big one: when a helper is given a list, check the cap against the household's real count. The helper now gets every saved name, and the recipes the message is about in full (`savedRecipesNamedIn`, recipeChat.ts). Test a helper change end to end with `claude-test` in Test Household (password in nourishplan-private/test-accounts.env), not in Stacy's own conversation.

## L-187 The planner favoured the few recipes already cooked and rated (2026-12-28)
**What happened:** Stacy wants every recipe tried, but the prompt asked for 50% "favorite" (rated 4 or more), 30% "liked" and 20% "novel" meals. With 12 of 256 dinners ever cooked, 80% of the week came from those 12. The Recipe Mix panel that set the shares was not on any page, though the guide described it.
**Rule:** Ratings play no part in Generate Plan (Stacy, 2026-12-28, "right now": ask before bringing them back). Whose turn a recipe is comes from `recipePreference` (planRepeats.ts): never cooked first, anything cooked or on a plan in the last 8 weeks waits, the rest rotate weekly. Every pool the planner replaces a meal from is sorted by it (`poolForSlot`), and the protein fit takes a never-cooked recipe first (`tryFirst`). Ratings still steer Discover.

## L-188 Notes written when a plan is made go stale when its meals change (2026-12-28)
**What happened:** The swaps note under the plan kept naming recipes Stacy had taken off the week, because it printed `constraint_snapshot` as saved at generation.
**Rule:** Anything shown from `plan_generations.constraint_snapshot` that names a recipe or slot must be checked against the week's current slots and sides before it is drawn (`HouseSwapsNote` `plannedRecipes`).

## L-189 Moving a meal lost its leftovers mark, so its ingredients were asked for twice (2026-12-31)
**What happened:** Wednesday's lunch was the leftovers of Tuesday's shawarma. After a swap the two were separate cooks: closing Tuesday took out half the recipe and closing Wednesday asked for the rest. `swap_plan_slots` updated `meal_id` while the `sync_leftover_slots` trigger was live, so followers took the other meal; leftovers put ahead of their meal were unmarked; and moving to an empty slot or "Replace" went through assign + clear, which never kept the mark.
**Rule:** Every move of a meal goes through `swap_plan_slots` or `move_plan_slot` (migration 176), never assign + clear. A trigger on `meal_plan_slots.meal_id` must check `nourishplan.moving_meals`. Try changes to them with the nine cases on the Sim Family plan inside a DO block that ends in `raise exception`, so everything rolls back.

## L-190 A reminder sent once is not a reminder the next day (2026-12-31)
**What happened:** The 10 pm "Close the day" notification went out, was missed, and next morning nothing said Wednesday was still open: the only check was for the current date at the chosen hour.
**Rule:** Something that stays undone must show in the app until it is done or set aside, not only in a one-time notification. Yesterday left open shows on the Today page (`UnclosedDayCard`) and in the morning notification (`morningMessage`); "Not needed" is the done mark `close-day:<date>`, read by both.

## L-191 A shop went into the inventory under the list's names, not the products' (2026-12-31)
**What happened:** "flank steak" was an inside round steak, "yogurt 2%" was the 0% one, "Sodastream syrup" was Pepsi Zero. The review before recording had amounts and prices to correct but no name, and a receipt that was read gave its amount and price to the item and dropped the product's name. The wrong names then brought wrong labels.
**Rule:** The review names the product (`BoughtName`), and a receipt line's name goes in through `nameFromLine`. `food_id` stays when the name changes, so recipes still find the food. A product that is not the listed one takes neither the label nor the size filled in for that one (`isTheListed`).
**Also:** never `files.map(prepareReceiptImage)`: the second argument is quarter turns, so the 2nd and 3rd photo were read on their side. Use `prepareReceiptImages`.

## L-192 A used-up spice stayed off the rack after it was bought again (2026-12-31)
**What happened:** Garlic powder and Italian seasoning were marked used up, bought and recorded, and still counted as not on hand: only a tap on the jar switched `on_hand` back.
**Rule:** Adding stock calls `refillJars`. A rack jar keeps its plain name in `food_name` with the brand in `brand`: `isBasicFor` does not see through "No Name Garlic Powder".

## L-193 A child was given two slices of bacon and the adults one (2026-12-31)
**What happened:** `wholeCounts` raised Alex's 0.8 to 1, then gave the odd slice to the largest remainder, which was still that 0.8.
**Rule:** Someone raised to one is out of the sharing of odd ones. A smaller share never gets more pieces than a larger one.
**Also:** eggs given as 6 "large" were split (3¾ eggs), because only an empty unit or a listed one was a count. Sizes count in `roundsWhole` (`isSizeUnit`), not in `isWholeCount`, which decides what leaves the stock.

## L-194 Two adults with the same portion were given different numbers of eggs (2026-12-31)
**What happened:** The cook was rounded first (3.75 eggs to 4) and then shared out, so somebody got the odd one. The user: "Greg and I should match."
**Rule:** Count each person's whole pieces from their own servings (`wholeCounts`), and cook the sum (`cookedIngredient` with a `dishTable`). Every place that shows or takes out a cooked amount goes through `cookedIngredient`: the recipe card, cook mode, Mark as cooked, Close the day. An amount typed for the week is kept. Something cut up (a cauliflower, breasts for a crowd) stays a share.
