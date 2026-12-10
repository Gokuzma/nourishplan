import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Whether the request comes from a signed-in user of the app. For functions
 * that need no household (a food search, a nutrition check) but must not
 * answer the open internet: they spend the project's API quotas and credits.
 */
export async function isSignedIn(req: Request): Promise<boolean> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return false;
  const adminClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user }, error } = await adminClient.auth.getUser(token);
  return !error && !!user;
}
