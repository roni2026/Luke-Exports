import App from "../App";
import { cookies } from "next/headers";
import Link from "next/link";
import { audit, configured, currentIdentity, sessionCookie } from "./access";
import { signOut } from "./access-actions";
import AccessForm from "./access-form";
import { LukeMark, lukeExports } from "../brand";

const indiaTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium",
});
const maldivesTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Indian/Maldives", dateStyle: "medium", timeStyle: "medium",
});

export default async function Page() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!configured()) return (
    <main className="wrap py-10">
      <h1 className="mb-3 flex items-center gap-3 text-2xl font-bold"><LukeMark />{lukeExports.name}</h1>
      <p>Staff sign-in is not configured. Contact your administrator.</p>
    </main>
  );
  const identity = await currentIdentity(token);
  if (!identity) return <AccessForm />;
  if (identity.role === "hr") {
    audit("workspace_view", identity.id);
    return (
      <>
        <aside className="wrap flex flex-wrap items-center justify-between gap-3 py-3">
          <p>The dashboard below is a fictional preview. It does not show saved roster data.</p>
          <Link href="/roster" prefetch={false} className="primary min-h-11">Open saved staff roster</Link>
        </aside>
        <App signOutAction={signOut} />
      </>
    );
  }

  audit("console_view", identity.id);
  const { data, error } = await identity.db.from("logs")
    .select("id,at,type,level,event_code,request_id")
    .order("at", { ascending: false }).order("id", { ascending: false }).limit(100);
  const reference = error ? audit("console_read_failed", identity.id, true) : null;
  return (
    <main className="wrap py-10">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <LukeMark />
          <div><p className="font-semibold">{lukeExports.name}</p><h1 className="text-2xl font-bold">Developer console</h1></div>
        </div>
        <form action={signOut}><button className="primary min-h-11">Sign out</button></form>
      </header>
      <section className="card p-5">
        <h2 className="mb-2 text-lg font-semibold">Recent access and error events</h2>
        <p className="mb-4">Latest 100 events. Refresh the page to check for new entries.</p>
        {reference ? <p role="alert">Could not load events. Reference: {reference}</p>
          : !data?.length ? <p>No events recorded yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead><tr>{["Event", "Level", "India", "Maldives", "Reference"].map((label) => (
                  <th className="p-2" key={label} scope="col">{label}</th>
                ))}</tr></thead>
                <tbody>{data.map((row) => (
                  <tr key={row.id}>
                    <td className="p-2">{row.event_code.replaceAll("_", " ")}</td>
                    <td className="p-2">{row.level}</td>
                    <td className="p-2">{indiaTime.format(new Date(row.at))}</td>
                    <td className="p-2">{maldivesTime.format(new Date(row.at))}</td>
                    <td className="p-2">{row.request_id}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
      </section>
    </main>
  );
}
