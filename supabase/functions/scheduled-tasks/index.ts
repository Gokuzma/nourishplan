// Daily scheduled tick (pg_cron → pg_net → this function).
// A. Auto-draft: for households with auto_draft_enabled whose next week
//    starts tomorrow, create the meal_plan row and run generation, then
//    push "draft ready" to household subscriptions.
// B. Leftover expiry: push a nudge for unexpired leftovers that expire
//    today or tomorrow.
// Auth: x-internal-secret must match the INTERNAL_FN_SECRET function secret.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { logSkippedPush, sendPush, type PushSubscriptionRow } from "../_shared/push.ts";
import { isSameFood, labelColumns, lookUpLabel, type LabelItem } from "../_shared/labelLookup.ts";
import { addDays, eveningText, morningMessage, morningText, weekStartOf, type DigestIngredient, type DigestSlot, type DigestStock } from "../_shared/dailyDigest.ts";

interface ForceOptions {
  householdId?: string;
}

function addDaysStr(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

serve(async (req) => {
  const internalSecret = Deno.env.get("INTERNAL_FN_SECRET");
  if (!internalSecret || req.headers.get("x-internal-secret") !== internalSecret) {
    return new Response(JSON.stringify({ success: false, error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const body = await req.json().catch(() => ({}));
  const force = (body as { force?: ForceOptions }).force;

  const adminClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Labels for food added without one (migration 137). Run every minute by
  // pg_cron while anything is pending: a few items a run, oldest first. An item
  // left 'working' by a run that died is tried again after ten minutes.
  if ((body as { task?: string }).task === "labels") {
    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    const stale = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: queued } = await adminClient
      .from("inventory_items")
      .select("id, household_id, food_name, brand, quantity_remaining, unit, unit_size, unit_size_unit, serving_grams, serving_unit, serving_description, serving_calories, nutrition_source, serving_micronutrients, label_lookup")
      .or(`label_lookup.eq.pending,and(label_lookup.eq.working,label_lookup_at.lt.${stale})`)
      .order("label_lookup_at", { ascending: true })
      .limit(3);
    const items = (queued ?? []) as (LabelItem & { serving_micronutrients: Record<string, number> | null })[];
    if (items.length > 0) {
      await adminClient.from("inventory_items")
        .update({ label_lookup: "working", label_lookup_at: new Date().toISOString() })
        .in("id", items.map((i) => i.id));
    }
    const results = await Promise.all(items.map(async (item) => {
      // The same food bought before, with a label the household saved
      const { data: earlier } = await adminClient
        .from("inventory_items")
        .select("food_name, brand, serving_grams, serving_unit, serving_description, serving_calories, serving_fat_g, serving_carbs_g, serving_fiber_g, serving_sugar_g, serving_protein_g, serving_sodium_mg, serving_micronutrients")
        .eq("household_id", item.household_id)
        .neq("id", item.id)
        .ilike("food_name", item.food_name)
        .not("serving_calories", "is", null)
        .not("serving_grams", "is", null)
        .is("nutrition_source", null)
        .order("updated_at", { ascending: false })
        .limit(10);
      const past = (earlier ?? []).find((row) => isSameFood(row as LabelItem, item));
      let update: Record<string, unknown> | null = null;
      if (past) {
        update = {
          serving_grams: past.serving_grams,
          serving_unit: past.serving_unit,
          serving_description: past.serving_description,
          serving_calories: past.serving_calories,
          serving_fat_g: past.serving_fat_g,
          serving_carbs_g: past.serving_carbs_g,
          serving_fiber_g: past.serving_fiber_g,
          serving_sugar_g: past.serving_sugar_g,
          serving_protein_g: past.serving_protein_g,
          serving_sodium_mg: past.serving_sodium_mg,
          serving_micronutrients: past.serving_micronutrients ?? {},
          nutrition_source: null,
          label_source: "earlier purchase",
          label_lookup: "done",
        };
      } else if (apiKey) {
        const found = await lookUpLabel(item, apiKey);
        // An estimate never replaces numbers the item already has
        if (found && (found.kind === "label" || item.serving_calories == null)) {
          const { micros, ...columns } = labelColumns(item, found.label);
          update = {
            ...columns,
            serving_micronutrients: { ...(item.serving_micronutrients ?? {}), ...micros },
            nutrition_source: found.kind === "label" ? null : "estimate",
            label_source: found.source,
            label_lookup: found.kind === "label" ? "done" : "none",
          };
        }
      }
      // Only while still waiting: a label the household typed meanwhile wins
      const { error } = await adminClient.from("inventory_items")
        .update({ ...(update ?? { label_lookup: "none" }), label_lookup_at: new Date().toISOString() })
        .eq("id", item.id)
        .eq("label_lookup", "working");
      if (error) console.error("[scheduled-tasks] label update failed:", item.id, error.message);
      return update ? (update.label_lookup as string) : "none";
    }));
    return new Response(JSON.stringify({ success: true, labels: results }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // ---- Hourly: the reminders each person chose an hour for ----
  // The day's plan in the morning, what to prep and thaw in the evening, and
  // closing the day.
  // Notes left on a household's board since the last run: sent to the others in the
  // household who asked to be told. Runs every couple of minutes; a note goes out once.
  // One test notification to one device, to tell a phone that is not showing them
  // from one the push service never reached. Recorded in push_log like any other.
  if ((body as { task?: string }).task === "test-push") {
    const subscriptionId = (body as { subscriptionId?: string }).subscriptionId;
    const { data: subs } = await adminClient
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth, household_id")
      .eq("id", subscriptionId ?? "");
    const result = await sendPush(adminClient, (subs ?? []) as PushSubscriptionRow[], {
      title: "Test notification",
      body: "If you can see this, NourishPlan's notifications reach this phone.",
      url: "/today",
    });
    return new Response(JSON.stringify({ success: true, ...result }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  if ((body as { task?: string }).task === "notes") {
    const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data: notes } = await adminClient
      .from("household_notes")
      .select("id, household_id, written_by, body, is_system")
      .is("pushed_at", null)
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .limit(50);
    let sent = 0;
    for (const note of notes ?? []) {
      // Marked first: a note is never sent twice, even if sending fails part way
      await adminClient.from("household_notes").update({ pushed_at: new Date().toISOString() }).eq("id", note.id);
      const { data: subscriptions } = await adminClient
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth, user_id, household_id")
        .eq("household_id", note.household_id)
        .eq("notes_on", true);
      // deno-lint-ignore no-explicit-any
      const others = (subscriptions ?? []).filter((sub: any) => sub.user_id !== note.written_by);
      if (others.length === 0) continue;
      let author = "Someone";
      if (note.written_by) {
        const { data: profile } = await adminClient.from("profiles").select("display_name").eq("id", note.written_by).maybeSingle();
        if (profile?.display_name) author = profile.display_name;
      }
      const text = String(note.body ?? "").slice(0, 160);
      const result = await sendPush(adminClient, others, note.is_system
        ? { title: "NourishPlan", body: `${author} ${text}`, url: "/" }
        : { title: `Note from ${author}`, body: text, url: "/" });
      sent += result.sent;
    }
    return new Response(JSON.stringify({ success: true, notes: (notes ?? []).length, sent }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // Kitchen timers on a device that may be locked: that device is sent a
  // notification when the timer ends and every 15 seconds after, until it is
  // stopped in cook mode (its row deleted), for five minutes at most. Run once a
  // minute, only when a timer ends within the minute or is ringing; this run
  // waits for and sends whatever falls in the coming minute.
  if ((body as { task?: string }).task === "timers") {
    const runStart = Date.now();
    const windowEnd = runStart + 58 * 1000;
    const RING_FOR = 5 * 60 * 1000;
    const EVERY = 15 * 1000;
    await adminClient.from("cook_timer_alarms").delete().lt("fire_at", new Date(runStart - RING_FOR).toISOString());
    const { data: alarms } = await adminClient
      .from("cook_timer_alarms")
      .select("id, user_id, endpoint, label, title, url, fire_at, last_sent_at")
      .lte("fire_at", new Date(windowEnd).toISOString())
      .limit(50);
    // deno-lint-ignore no-explicit-any
    const sends: { at: number; alarm: any }[] = [];
    for (const alarm of alarms ?? []) {
      const fire = Date.parse(alarm.fire_at);
      const last = alarm.last_sent_at ? Date.parse(alarm.last_sent_at) : 0;
      for (let at = fire; at <= fire + RING_FOR && at <= windowEnd; at += EVERY) {
        // One that came due since the last run goes now; older ones are past
        if (at < runStart - EVERY || at <= last + EVERY - 5 * 1000) continue;
        sends.push({ at: Math.max(at, runStart), alarm });
      }
    }
    sends.sort((a, b) => a.at - b.at);
    let sent = 0;
    for (const { at, alarm } of sends) {
      const wait = at - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      // Stopped meanwhile: nothing more for it
      const { data: still } = await adminClient.from("cook_timer_alarms").select("id").eq("id", alarm.id).maybeSingle();
      if (!still) continue;
      await adminClient.from("cook_timer_alarms").update({ last_sent_at: new Date().toISOString() }).eq("id", alarm.id);
      const { data: subscriptions } = await adminClient
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth")
        .eq("endpoint", alarm.endpoint)
        .eq("user_id", alarm.user_id);
      const result = await sendPush(adminClient, subscriptions ?? [], {
        title: `${alarm.title}: timer done`,
        body: alarm.label ? `${alarm.label}. Open to stop it.` : "Open to stop it.",
        url: alarm.url,
        timerId: alarm.id,
      });
      sent += result.sent;
    }
    return new Response(JSON.stringify({ success: true, alarms: (alarms ?? []).length, sends: sends.length, sent }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  if ((body as { task?: string }).task === "close-day") {
    const { data: reminders } = await adminClient
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth, household_id, close_day_hour, morning_hour, evening_hour, time_zone")
      .or("close_day_hour.not.is.null,morning_hour.not.is.null,evening_hour.not.is.null");
    const sent = { closeDay: 0, morning: 0, evening: 0 };
    const closedCache = new Map<string, boolean>();
    const textCache = new Map<string, string | null>();

    // A day's planned meals for a household, as the notifications read them
    const slotsOn = async (householdId: string, weekStartDay: number, date: string): Promise<DigestSlot[]> => {
      const weekStart = weekStartOf(date, weekStartDay);
      const { data: plan } = await adminClient.from("meal_plans").select("id").eq("household_id", householdId).eq("week_start", weekStart).maybeSingle();
      if (!plan) return [];
      const dayIndex = Math.round((new Date(date + "T00:00:00Z").getTime() - new Date(weekStart + "T00:00:00Z").getTime()) / 86400000);
      const { data: slots } = await adminClient
        .from("meal_plan_slots")
        .select("id, slot_name, slot_order, fill_source, leftover_of_day, is_placeholder, make_day_before, make_on_day, meals(name, meal_items(item_type, item_id))")
        .eq("plan_id", plan.id)
        .eq("day_index", dayIndex);
      // deno-lint-ignore no-explicit-any
      return (slots ?? []).map((slot: any) => ({
        id: slot.id,
        day_index: dayIndex,
        week_start: weekStart,
        slot_name: slot.slot_name,
        slot_order: slot.slot_order ?? 0,
        fill_source: slot.fill_source,
        leftover_of_day: slot.leftover_of_day,
        is_placeholder: !!slot.is_placeholder,
        make_day_before: !!slot.make_day_before,
        make_on_day: slot.make_on_day ?? null,
        meal_name: slot.meals?.name ?? null,
        // deno-lint-ignore no-explicit-any
        recipe_id: (slot.meals?.meal_items ?? []).find((item: any) => item.item_type === "recipe")?.item_id ?? null,
        // deno-lint-ignore no-explicit-any
        ready_item_id: (slot.meals?.meal_items ?? []).find((item: any) => String(item.item_id ?? "").startsWith("ready:"))?.item_id.replace("ready:", "") ?? null,
      }));
    };
    const weekStartDayOf = async (householdId: string): Promise<number> => {
      const { data } = await adminClient.from("households").select("week_start_day").eq("id", householdId).maybeSingle();
      return data?.week_start_day ?? 0;
    };
    const morningFor = async (householdId: string, date: string): Promise<string | null> => {
      const key = `m:${householdId}:${date}`;
      if (!textCache.has(key)) textCache.set(key, morningText(await slotsOn(householdId, await weekStartDayOf(householdId), date)));
      return textCache.get(key) ?? null;
    };
    const eveningFor = async (householdId: string, date: string): Promise<string | null> => {
      const key = `e:${householdId}:${date}`;
      if (textCache.has(key)) return textCache.get(key) ?? null;
      const weekStartDay = await weekStartDayOf(householdId);
      const tomorrow = await slotsOn(householdId, weekStartDay, addDays(date, 1));
      const dayAfter = await slotsOn(householdId, weekStartDay, addDays(date, 2));
      const recipeIds = [...new Set([...tomorrow, ...dayAfter].map((slot) => slot.recipe_id).filter((id): id is string => !!id))];
      // Frozen packs of leftovers the meals are: taken out like the meat (store-bought frozen food is not)
      const packIds = [...new Set([...tomorrow, ...dayAfter].map((slot) => slot.ready_item_id).filter((id): id is string => !!id))];
      let text: string | null = null;
      if (recipeIds.length > 0 || packIds.length > 0) {
        const since = addDays(date, -3);
        const none = Promise.resolve({ data: [] });
        const [prepRes, ingredientsRes, inventoryRes, cooksRes, marksRes, packsRes] = await Promise.all([
          recipeIds.length > 0 ? adminClient.from("recipes").select("id").in("id", recipeIds).eq("prep_ahead", true) : none,
          recipeIds.length > 0 ? adminClient.from("recipe_ingredients").select("recipe_id, ingredient_type, ingredient_id, ingredient_name").in("recipe_id", recipeIds) : none,
          adminClient.from("inventory_items").select("id, food_id, food_name, storage_location").eq("household_id", householdId).is("removed_at", null).neq("storage_location", "household").gt("quantity_remaining", 0).eq("is_leftover", false),
          // Made ahead already (both mornings' oats in one go): recorded against the meals it was for
          adminClient.from("spend_logs").select("slot_ids").eq("household_id", householdId).eq("source", "cook").gte("log_date", since).not("slot_ids", "is", null),
          // Ticked off on the Today page: the thaw taken out, the prep started
          adminClient.from("household_done_marks").select("key").eq("household_id", householdId).gte("created_at", since),
          packIds.length > 0 ? adminClient.from("inventory_items").select("id, food_id, food_name, storage_location").in("id", packIds).eq("is_leftover", true).is("removed_at", null).gt("quantity_remaining", 0) : none,
        ]);
        text = eveningText({
          tomorrow,
          dayAfter,
          // deno-lint-ignore no-explicit-any
          prepAheadRecipeIds: new Set((prepRes.data ?? []).map((recipe: any) => recipe.id as string)),
          ingredients: (ingredientsRes.data ?? []) as DigestIngredient[],
          inventory: (inventoryRes.data ?? []) as DigestStock[],
          // deno-lint-ignore no-explicit-any
          madeSlotIds: new Set((cooksRes.data ?? []).flatMap((row: any) => (row.slot_ids ?? []) as string[])),
          // deno-lint-ignore no-explicit-any
          doneKeys: new Set((marksRes.data ?? []).map((row: any) => row.key as string)),
          packs: (packsRes.data ?? []) as DigestStock[],
        });
      }
      textCache.set(key, text);
      return text;
    };

    // Closed already, or set aside on the Today page as not needed ("close-day:<date>")
    const closedOn = async (householdId: string, date: string): Promise<boolean> => {
      const key = `${householdId}:${date}`;
      if (!closedCache.has(key)) {
        const [closings, marks] = await Promise.all([
          adminClient.from("day_closings").select("id", { count: "exact", head: true }).eq("household_id", householdId).eq("day", date),
          adminClient.from("household_done_marks").select("id", { count: "exact", head: true }).eq("household_id", householdId).eq("key", `close-day:${date}`),
        ]);
        closedCache.set(key, (closings.count ?? 0) + (marks.count ?? 0) > 0);
      }
      return closedCache.get(key) ?? false;
    };

    // A look at what would be sent for one household on one date, sending nothing
    const preview = (body as { preview?: { householdId: string; date: string } }).preview;
    if (preview) {
      return new Response(JSON.stringify({ success: true, morning: await morningFor(preview.householdId, preview.date), morningWithYesterday: morningMessage(await morningFor(preview.householdId, preview.date), !(await closedOn(preview.householdId, addDays(preview.date, -1)))), evening: await eveningFor(preview.householdId, preview.date) }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    for (const sub of reminders ?? []) {
      // The hour and date where the person is
      let localHour: number;
      let localDate: string;
      try {
        const parts = new Intl.DateTimeFormat("en-CA", { timeZone: sub.time_zone || "UTC", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
        const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
        localHour = Number(part("hour"));
        localDate = `${part("year")}-${part("month")}-${part("day")}`;
      } catch {
        continue;
      }
      try {
        if (localHour === sub.morning_hour) {
          // Yesterday left open is said to those who asked to be reminded to close the day
          const yesterdayOpen = sub.close_day_hour != null && !(await closedOn(sub.household_id, addDays(localDate, -1)));
          const message = morningMessage(await morningFor(sub.household_id, localDate), yesterdayOpen);
          if (message) sent.morning += (await sendPush(adminClient, [sub as PushSubscriptionRow], { ...message, url: "/today" })).sent;
          else await logSkippedPush(adminClient, sub as PushSubscriptionRow, "Today's plan", "nothing to say for the day");
        }
        if (localHour === sub.evening_hour) {
          const text = await eveningFor(sub.household_id, localDate);
          if (text) sent.evening += (await sendPush(adminClient, [sub as PushSubscriptionRow], { title: "For tomorrow", body: text, url: "/today" })).sent;
          else await logSkippedPush(adminClient, sub as PushSubscriptionRow, "For tomorrow", "nothing to get ready for tomorrow");
        }
        if (localHour === sub.close_day_hour) {
          const closed = await closedOn(sub.household_id, localDate);
          if (closed) await logSkippedPush(adminClient, sub as PushSubscriptionRow, "Close the day", "the day was closed already");
          if (!closed) {
            sent.closeDay += (await sendPush(adminClient, [sub as PushSubscriptionRow], {
              title: "Close the day",
              body: "Take what was eaten today out of the inventory. It takes a minute.",
              url: "/today",
            })).sent;
          }
        }
      } catch (error) {
        console.error("reminder failed", sub.id, error);
      }
    }
    return new Response(JSON.stringify({ success: true, closeDayPushes: sent.closeDay, morningPushes: sent.morning, eveningPushes: sent.evening }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const todayDow = now.getUTCDay();

  const summary = {
    // Drafts are QUEUED here; generation runs in the background after this
    // response returns, so success/failure lands in client_errors, not here.
    draftsQueued: [] as { householdId: string; weekStart: string }[],
    skipped: [] as { householdId: string; reason: string }[],
    leftoverPushes: 0,
  };

  const background = (p: Promise<unknown>) => {
    const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(p);
    else p.catch(() => {});
  };

  // The notification record keeps 30 days
  await adminClient.from("push_log").delete().lt("at", new Date(Date.now() - 30 * 86400000).toISOString());

  // ---- A. Auto-draft ----
  const { data: households } = await adminClient
    .from("households")
    .select("id, week_start_day")
    .eq("auto_draft_enabled", true);

  for (const hh of households ?? []) {
    const daysUntil = (hh.week_start_day - todayDow + 7) % 7;
    const isForced = force?.householdId === hh.id;
    // Draft the day before the new week starts
    if (!isForced && daysUntil !== 1) continue;

    const weekStart = addDaysStr(todayStr, daysUntil === 0 ? 7 : daysUntil);

    const { data: admin } = await adminClient
      .from("household_members")
      .select("user_id")
      .eq("household_id", hh.id)
      .eq("role", "admin")
      .limit(1)
      .maybeSingle();
    if (!admin) {
      summary.skipped.push({ householdId: hh.id, reason: "no admin" });
      continue;
    }

    // Find or create the plan row (mirrors useCreateMealPlan)
    let { data: plan } = await adminClient
      .from("meal_plans")
      .select("id")
      .eq("household_id", hh.id)
      .eq("week_start", weekStart)
      .maybeSingle();
    if (!plan) {
      const { data: created, error: createErr } = await adminClient
        .from("meal_plans")
        .upsert(
          { household_id: hh.id, week_start: weekStart, created_by: admin.user_id },
          { onConflict: "household_id,week_start", ignoreDuplicates: false },
        )
        .select("id")
        .single();
      if (createErr || !created) {
        summary.skipped.push({ householdId: hh.id, reason: "plan create failed" });
        continue;
      }
      plan = created;
    } else if (!isForced) {
      // Plan exists — don't clobber a week the household already worked on
      const { count: filled } = await adminClient
        .from("meal_plan_slots")
        .select("id", { count: "exact", head: true })
        .eq("plan_id", plan.id)
        .not("meal_id", "is", null);
      if ((filled ?? 0) > 0) {
        summary.skipped.push({ householdId: hh.id, reason: "already planned" });
        continue;
      }
      // Only skip on a SUCCESSFUL prior generation. generate-plan inserts its
      // row as 'running' up front, so counting any row would permanently block
      // retries after a single transient failure (the household loses the week).
      const { count: goodGens } = await adminClient
        .from("plan_generations")
        .select("id", { count: "exact", head: true })
        .eq("plan_id", plan.id)
        .in("status", ["done", "partial"]);
      if ((goodGens ?? 0) > 0) {
        summary.skipped.push({ householdId: hh.id, reason: "already generated" });
        continue;
      }
    }

    const planId = plan.id;
    // Generation runs 1-2 minutes; do it after responding, then notify.
    background((async () => {
      try {
        const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/generate-plan`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-internal-secret": internalSecret,
          },
          body: JSON.stringify({
            householdId: hh.id,
            planId,
            weekStart,
            priorityOrder: [],
            triggeredBy: admin.user_id,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!data?.success) throw new Error(data?.error ?? `generate-plan HTTP ${res.status}`);

        const { data: subs } = await adminClient
          .from("push_subscriptions")
          .select("id, endpoint, p256dh, auth")
          .eq("household_id", hh.id);
        await sendPush(adminClient, (subs ?? []) as PushSubscriptionRow[], {
          title: "Your draft plan is ready",
          body: `Next week's meal plan (week of ${weekStart}) has been drafted — review and adjust.`,
          url: "/plan",
        });
      } catch (err) {
        await adminClient.from("client_errors").insert({
          user_id: admin.user_id,
          household_id: hh.id,
          source: "edge:scheduled-tasks",
          message: `auto-draft failed: ${err instanceof Error ? err.message : String(err)}`,
          context: { weekStart, planId },
        });
      }
    })());
    summary.draftsQueued.push({ householdId: hh.id, weekStart });
  }

  // ---- B. Leftover expiry nudges ----
  const dayAfterTomorrowStr = addDaysStr(todayStr, 2);
  const { data: leftovers } = await adminClient
    .from("inventory_items")
    .select("household_id, food_name, expires_at")
    .eq("is_leftover", true)
    .is("removed_at", null)
    .gt("quantity_remaining", 0)
    .gte("expires_at", todayStr)
    .lt("expires_at", dayAfterTomorrowStr);

  const byHousehold = new Map<string, { food_name: string; expires_at: string }[]>();
  for (const item of leftovers ?? []) {
    const list = byHousehold.get(item.household_id) ?? [];
    list.push(item);
    byHousehold.set(item.household_id, list);
  }

  for (const [householdId, items] of byHousehold) {
    const { data: subs } = await adminClient
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("household_id", householdId);
    if (!subs || subs.length === 0) continue;

    const first = items[0];
    const expiresToday = first.expires_at.slice(0, 10) === todayStr;
    const bodyText = items.length === 1
      ? `${first.food_name} expires ${expiresToday ? "today" : "tomorrow"} — plan it for lunch?`
      : `${items.length} leftovers expire in the next two days — use them up before they turn.`;
    const result = await sendPush(adminClient, subs as PushSubscriptionRow[], {
      title: "Leftovers ready to eat",
      body: bodyText,
      url: "/today",
    });
    summary.leftoverPushes += result.sent;
  }

  return new Response(JSON.stringify({ success: true, ...summary }), {
    headers: { "Content-Type": "application/json" },
  });
});
