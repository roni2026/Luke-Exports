import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "../../access-actions";
import { rosterIdentity } from "../../roster/data";
import { indiaDate } from "../../../preview";
import { attendanceDate } from "../../../saved-attendance";
import { loadCompOff } from "./data";
import CompOffDesk from "./workspace";

export default async function CompOffPage({ searchParams }: { searchParams: Promise<{ day?: string | string[] }> }) {
  const actor = await rosterIdentity();
  if (!actor) redirect("/");
  const { day } = await searchParams;
  const today = indiaDate(), selected = attendanceDate(day) && day <= today ? day : today;
  const snapshot = await loadCompOff(actor.id, selected);
  const links = [
    ["/leave", "Saved leave"],
    [`/attendance?day=${selected}`, "Daily attendance"],
    [`/attendance/overtime?day=${selected}`, "Overtime"],
    [`/attendance/month?month=${selected.slice(0, 7)}`, "Monthly attendance"],
  ];
  return (
    <main className="wrap space-y-6 py-6">
      <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Saved workspace">
        <div className="flex flex-wrap gap-x-5">{links.map(([href, title]) =>
          <Link key={href} href={href} className="text-link inline-flex min-h-11 items-center" prefetch={false}>{title}</Link>)}</div>
        <form action={signOut}><button className="primary min-h-11">Sign out</button></form>
      </nav>
      <header className="space-y-2">
        <p className="font-semibold">HR workspace · Saved records</p>
        <h1 className="text-3xl font-bold">Comp-off register</h1>
        <p>Record reviewed half-day or full-day credits for worked off days. The totals here show earned credits; check Saved leave for the unbooked balance and whole-day requests. Credits don’t expire automatically.</p>
      </header>
      {snapshot ? <CompOffDesk key={selected} day={selected} today={today} initial={snapshot} /> :
        <p className="problem" role="alert">Could not load comp-off credits. Verify the staging migration and reload.</p>}
    </main>
  );
}
