import "server-only";
import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";

export const sessionCookie = "peopledesk-access";
export const sessionSeconds = 15 * 60;
export type Role = "hr" | "dev";
type EventCode = "login_hr" | "login_dev" | "login_denied" | "logout_hr" | "logout_dev"
  | "workspace_view" | "console_view" | "console_read_failed" | "session_check_failed"
  | "roster_view" | "roster_read_failed" | "roster_save_failed" | "roster_private_read_failed"
  | "roster_lifecycle_failed" | "roster_media_failed" | "roster_document_download";

export function configured() {
  try {
    const url = new URL(process.env.SUPABASE_URL ?? "");
    return url.protocol === "https:" && !!process.env.SUPABASE_ANON_KEY
      && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  } catch {
    return false;
  }
}

export function client(token?: string, writer = false) {
  return createClient(
    process.env.SUPABASE_URL!,
    (writer ? process.env.SUPABASE_SERVICE_ROLE_KEY : process.env.SUPABASE_ANON_KEY)!,
    {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        fetch: (input, init) => fetch(input, {
          ...init,
          cache: "no-store",
          signal: init?.signal
            ? AbortSignal.any([init.signal, AbortSignal.timeout(4000)])
            : AbortSignal.timeout(4000),
        }),
      },
    },
  );
}

export async function membership(token: string) {
  const db = client(token);
  const { data: { user }, error: authError } = await db.auth.getUser(token);
  if (authError || !user) return { identity: null, unavailable: !!authError && (!authError.status || authError.status >= 500) };
  const { data, error } = await db.from("app_users").select("id,role,is_active")
    .eq("id", user.id).eq("is_active", true).maybeSingle();
  const identity = data && (data.role === "hr" || data.role === "dev")
    ? { id: user.id, role: data.role as Role, db }
    : null;
  return { identity, unavailable: !!error };
}

export async function currentIdentity(token: string | undefined) {
  if (!token) return null;
  const result = await membership(token);
  if (result.unavailable) audit("session_check_failed", null, true);
  return result.identity;
}

export function audit(code: EventCode, userId: string | null, error = false) {
  const requestId = crypto.randomUUID();
  after(async () => {
    try {
      const result = await client(undefined, true).from("logs").insert({
        type: error ? "error" : "activity",
        level: error ? "error" : "info",
        user_id: userId,
        request_id: requestId,
        module: code.startsWith("roster_") ? "roster" : "phase-1",
        message: code,
        event_code: code,
      });
      if (result.error) console.error("Audit insert failed", requestId);
    } catch {
      console.error("Audit insert failed", requestId);
    }
  });
  return requestId;
}
