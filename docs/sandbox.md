# The sandbox household

A copy of the real household for trying changes on realistic data without
touching the real one. Sim Family stays as the fixed test fixture; the sandbox
is for the people who use the app to play in.

- **Login:** `sandbox-family@nourishplan.test`. The password is generated on
  first run and kept in `.env.local` as `SANDBOX_FAMILY_PASSWORD` (not in git,
  not to be pasted into chat).
- **Make or refresh it:** `node scripts/copy-household.mjs <source-household-id> "<member name to sign in as>"`.
  Every run empties the sandbox and copies again, so anything done in the
  sandbox is lost on refresh. It is a one-way copy: nothing flows back.
- **Copied:** household settings, people (the named member becomes the sandbox
  login, everyone else a managed profile), targets, schedule, restrictions,
  won't-eat list, custom foods, recipes and ratings, meals, inventory, saved
  prices, the two latest grocery lists, the two latest weeks of the plan.
- **Not copied:** food logs, cook sessions, spending, planner runs, invites.
- **Safety:** the script refuses to touch a household unless its only member is
  the sandbox login and its name starts with "Sandbox". It prints row counts
  only. Reading a real household this way needs that household's go-ahead
  (L-062); the household the sandbox was made from gave it on 2026-11-30.
- Planner runs in the sandbox count against the sandbox's own 10 a day.
