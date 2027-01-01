import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "../../access-actions";
import { rosterIdentity } from "../../roster/data";
import { attendanceDate } from "../../../saved-attendance";
import { indiaDate } from "../../../preview";
import { loadOvertime } from "./data";
import OvertimeDesk from "./workspace";

export default async function OvertimePage({ searchParams }: { searchParams: Promise<{ day?: string | string[] }> }) {
  const actor = await rosterIdentity();
  if (!actor) redirect("/");
  const { day } = await searchParams;
  const today = indiaDate(), selected = attendanceDate(day) && day <= today ? day : today;
  const snapshot = await loadOvertime(actor.id, selected);
  return (
    <main className="wrap space-y-6 py-6">
      <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Saved workspace">
        <div className="flex flex-wrap gap-x-5">
          <Link className="text-link inline-flex min-h-11 items-center" href={`/attendance?day=${selected}`} prefetch={false}>Daily attendance</Link>
          <Link className="text-link inline-flex min-h-11 items-center" href={`/attendance/month?month=${selected.slice(0, 7)}`} prefetch={false}>Monthly attendance</Link>
          <Link className="text-link inline-flex min-h-11 items-center" href={`/attendance/comp-off?day=${selected}`} prefetch={false}>Comp-off register</Link>
        </div>
        <form action={signOut}><button className="primary min-h-11">Sign out</button></form>
      </nav>
      <header className="space-y-2">
        <p className="font-semibold">HR workspace · Saved records</p>
        <h1 className="text-3xl font-bold">Overtime register</h1>
        <p>Record one reviewed, completed same-day interval per employee. This tracks minutes only, not pay or compensatory leave.</p>
      </header>
      {snapshot ? <OvertimeDesk key={selected} day={selected} today={today} initial={snapshot} /> :
        <p className="problem" role="alert">Could not load saved overtime. Verify the staging migration and reload.</p>}
    </main>
  );
}
