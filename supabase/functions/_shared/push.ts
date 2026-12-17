// Web push sender shared by scheduled/notification functions.
// VAPID keys come from function secrets; expired subscriptions are pruned.
import webpush from "npm:web-push@3.6.7";

export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  household_id?: string | null;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  /** A kitchen timer's notifications: the device keeps them up and clears them together. */
  timerId?: string;
}

let configured: boolean | null = null;

function ensureConfigured(): boolean {
  if (configured !== null) return configured;
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const subject = Deno.env.get("VAPID_SUBJECT");
  if (!publicKey || !privateKey || !subject) {
    configured = false;
    return false;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  configured = true;
  return true;
}

/**
 * Sends one payload to every subscription. Subscriptions the push service
 * reports gone (404/410) are deleted so dead endpoints don't accumulate.
 */
export async function sendPush(
  // deno-lint-ignore no-explicit-any
  adminClient: any,
  subscriptions: PushSubscriptionRow[],
  payload: PushPayload,
): Promise<{ sent: number; removed: number; errors: number }> {
  if (!ensureConfigured() || subscriptions.length === 0) {
    return { sent: 0, removed: 0, errors: 0 };
  }

  let sent = 0;
  let errors = 0;
  const gone: string[] = [];
  const outcomes: PushLogRow[] = [];

  await Promise.all(subscriptions.map(async (sub) => {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
      );
      sent++;
      outcomes.push(logRow(sub, payload.title, "sent", null));
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      const said = `${status ?? "no status"}: ${String((err as { body?: string }).body ?? (err as Error).message ?? "").slice(0, 300)}`;
      if (status === 404 || status === 410) {
        gone.push(sub.id);
        outcomes.push(logRow(sub, payload.title, "gone", said));
      } else {
        errors++;
        outcomes.push(logRow(sub, payload.title, "error", said));
      }
    }
  }));
  await writeLog(adminClient, outcomes);

  if (gone.length > 0) {
    await adminClient.from("push_subscriptions").delete().in("id", gone);
  }
  return { sent, removed: gone.length, errors };
}

interface PushLogRow {
  subscription_id: string;
  household_id: string | null;
  title: string;
  outcome: "sent" | "gone" | "error" | "skipped";
  detail: string | null;
  push_service: string | null;
}

function logRow(sub: PushSubscriptionRow, title: string, outcome: PushLogRow["outcome"], detail: string | null): PushLogRow {
  let service: string | null = null;
  try {
    service = new URL(sub.endpoint).host;
  } catch {
    // An endpoint that is not a URL: logged without its service
  }
  return { subscription_id: sub.id, household_id: sub.household_id ?? null, title, outcome, detail, push_service: service };
}

// deno-lint-ignore no-explicit-any
async function writeLog(adminClient: any, rows: PushLogRow[]): Promise<void> {
  if (rows.length === 0) return;
  // The record is a help, never a reason for a notification to fail
  try {
    await adminClient.from("push_log").insert(rows);
  } catch {
    // ignored
  }
}

/** A notification that was due and was not sent, with why (nothing to say, the day closed already). */
// deno-lint-ignore no-explicit-any
export async function logSkippedPush(adminClient: any, sub: PushSubscriptionRow, title: string, why: string): Promise<void> {
  await writeLog(adminClient, [logRow(sub, title, "skipped", why)]);
}
