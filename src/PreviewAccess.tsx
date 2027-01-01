import { useState } from "react";
import { CodeXml, LockKeyhole, LogOut, UserRound } from "lucide-react";
import { Brand, Card } from "./PortalUI";
import type { Company } from "./Panels";

export type Role = "HR" | "Dev";
export type Entry = {
  id: string;
  time: string;
  role: Role;
  action: string;
  type: "Activity" | "Error";
};

export function SignIn({
  company,
  enter,
  locked,
}: {
  company: Company;
  enter: (role: Role) => void;
  locked: boolean;
}) {
  const [role, setRole] = useState<Role>("HR");
  return (
    <main className="grid place-items-center min-h-dvh p-4">
      <section className="card access">
        <Brand {...company} />
        <h1>{locked ? "Screen locked" : `${role} sign in`}</h1>
        {!locked && (
          <div className="role-switch">
            <button aria-pressed={role === "HR"} onClick={() => setRole("HR")}>
              <UserRound size={17} />
              HR
            </button>
            <button aria-pressed={role === "Dev"} onClick={() => setRole("Dev")}>
              <CodeXml size={17} />
              Dev
            </button>
          </div>
        )}
        <div className="stack-form">
          <label>
            Email
            <input type="email" readOnly value={`${role.toLowerCase()}@example.test`} />
          </label>
          <label>
            Password
            <input type="password" readOnly value="preview" />
          </label>
          <button className="primary" onClick={() => enter(role)}>
            <LockKeyhole size={16} />
            {locked ? "Unlock preview" : `Preview as ${role}`}
          </button>
          <p className="muted">
            Demo only. Sign-in is not connected and does not accept credentials.
          </p>
        </div>
      </section>
    </main>
  );
}

function timestamp(value: string, timeZone: string) {
  return new Date(value).toLocaleString("en-GB", {
    timeZone,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
export default function DevPreview({
  entries,
  exit,
  record,
}: {
  entries: Entry[];
  exit: () => void;
  record: (action: string, error?: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("All");
  const visible = entries.filter(
    (e) =>
      (type === "All" || e.type === type) &&
      [e.action, e.role, e.id].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(visible, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "preview-log.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    record("Exported preview log");
  };
  return (
    <main className="wrap py-10">
      <div className="flex justify-between items-center mb-5">
        <h2>
          <CodeXml />
          Developer console
        </h2>
        <button className="text-link" onClick={exit}>
          Sign out
          <LogOut size={16} />
        </button>
      </div>
      <Card
        title="Session log"
        action={
          <button className="text-link" onClick={download}>
            Download JSON
          </button>
        }
      >
        <div className="p-5">
          <p className="muted">
            Preview only. These entries are kept in memory for this tab and cleared on refresh.
          </p>
          <div className="flex flex-wrap items-center gap-4 my-4">
            <input
              className="filter max-w-xs"
              type="search"
              placeholder="Find action, role or ID"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select aria-label="Log type" value={type} onChange={(e) => setType(e.target.value)}>
              {["All", "Activity", "Error"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <button className="text-link ml-auto" onClick={() => record("Diagnostic test", true)}>
              Add test error
            </button>
          </div>
          <div className="overflow-auto">
            <table className="w-full text-left whitespace-nowrap">
              <thead>
                <tr>
                  {["ID", "Type", "Role", "Action", "India", "Maldives"].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id}>
                    <td>{row.id}</td>
                    <td>{row.type}</td>
                    <td>{row.role}</td>
                    <td>{row.action}</td>
                    <td>{timestamp(row.time, "Asia/Kolkata")}</td>
                    <td>{timestamp(row.time, "Indian/Maldives")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visible.length && <p className="p-4">No matching entries.</p>}
          </div>
        </div>
      </Card>
    </main>
  );
}
