"use client";

import { useActionState } from "react";
import { signIn } from "./access-actions";

export default function AccessForm() {
  const [error, submit, pending] = useActionState(signIn, "");
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <section className="card w-full max-w-md p-6 sm:p-8">
        <p className="mb-2 font-semibold">PeopleDesk</p>
        <h1 className="mb-2 text-2xl font-bold">Staff sign-in</h1>
        <p className="mb-5">Sign in with the account your administrator created for you.</p>
        <form className="stack-form" action={submit}>
          <label>Account type
            <select name="role" className="min-h-11" defaultValue="hr">
              <option value="hr">HR workspace</option>
              <option value="dev">Developer console</option>
            </select>
          </label>
          <label>Email
            <input className="min-h-11" name="email" type="email" autoComplete="username" maxLength={254} required />
          </label>
          <label>Password
            <input className="min-h-11" name="password" type="password" autoComplete="current-password" maxLength={1024} required />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary min-h-11" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
        </form>
      </section>
    </main>
  );
}
