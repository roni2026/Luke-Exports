"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { audit, client, configured, membership, sessionCookie, sessionSeconds } from "./access";

export async function signIn(_: string, form: FormData): Promise<string> {
  if (!configured()) return "Sign-in has not been configured.";
  const email = form.get("email");
  const password = form.get("password");
  if (typeof email !== "string" || typeof password !== "string"
    || !email.trim() || email.length > 254 || !password || password.length > 1024) {
    return "Enter a valid email and password.";
  }
  const db = client();
  const token = await db.auth.signInWithPassword({ email: email.trim(), password }).then(
    ({ data }) => data.session?.access_token,
    () => undefined,
  );
  const identity = token ? (await membership(token).catch(() => null))?.identity : null;
  if (!token || !identity) {
    if (token) await db.auth.signOut({ scope: "local" }).catch(() => undefined);
    const id = audit("login_denied", null, true);
    return `Could not sign in. Check your credentials or contact your administrator. Reference: ${id}`;
  }
  (await cookies()).set(sessionCookie, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", maxAge: sessionSeconds,
  });
  audit(identity.role === "hr" ? "login_hr" : "login_dev", identity.id);
  redirect(identity.role === "hr" ? "/roster" : "/");
}

export async function signOut() {
  const store = await cookies();
  const token = store.get(sessionCookie)?.value;
  store.delete(sessionCookie);
  if (token && configured()) {
    const { identity } = await membership(token);
    if (identity) audit(identity.role === "hr" ? "logout_hr" : "logout_dev", identity.id);
    await client(undefined, true).auth.admin.signOut(token, "local").catch(() => undefined);
  }
  redirect("/");
}
