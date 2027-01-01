"use client";

import { useState } from "react";
import { privateGroups, type PrivateGroup, type PrivateProfile as Profile } from "../../roster-private";
import { readPrivateProfile } from "./actions";

function Fields({ keys, values }: { keys: readonly string[]; values: Record<string, string> }) {
  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {keys.map((field) => (
        <div className="min-w-0" key={field}>
          <dt className="font-semibold">{field}</dt>
          <dd className="break-words">{values[field] || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function PrivateProfile({ id }: { id: string }) {
  const [group, setGroup] = useState<PrivateGroup>();
  const [profile, setProfile] = useState<Profile>();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  async function open(next: PrivateGroup) {
    setGroup(next);
    setMessage("");
    setProfile(undefined);
    setPending(true);
    try {
      const result = await readPrivateProfile(id);
      if ("message" in result) setMessage(result.message);
      else setProfile(result.profile);
    } catch {
      setMessage("Private fields could not be loaded. Try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="mt-8 border-t border-slate-200 pt-5" aria-label="Private employee information">
      <div className="subtabs">
        {(Object.keys(privateGroups) as PrivateGroup[]).map((name) => (
          <button key={name} className="min-h-11" aria-pressed={group === name}
            disabled={pending} onClick={() => void open(name)}>{name}</button>
        ))}
        {group && <button className="min-h-11" disabled={pending}
          onClick={() => { setGroup(undefined); setProfile(undefined); setMessage(""); }}>Hide private fields</button>}
      </div>
      {pending && <p role="status">Loading private fields…</p>}
      {message && <p role="alert" className="problem">{message}</p>}
      {profile && group && (
        <div className="space-y-4">
          {profile.legacy && <p className="notice">This employee also has legacy records. They are not shown or changed here.</p>}
          {group === "Salary"
            ? (profile.pay.length ? profile.pay.map(({ effective, fields }, index) => (
              <details className="rounded-lg border border-slate-200 p-4" key={effective} open={index === 0}>
                <summary className="mb-3 min-h-11 cursor-pointer font-semibold">Effective {effective}</summary>
                <Fields keys={privateGroups.Salary} values={{ ...fields, "Effective Date": effective }} />
              </details>
            )) : <p>No imported salary history.</p>)
            : <Fields keys={privateGroups[group]} values={group === "Bank" ? profile.bank : profile.statutory} />}
        </div>
      )}
    </section>
  );
}
