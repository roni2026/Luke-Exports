import Link from "next/link";
import { redirect } from "next/navigation";
import { isAttendanceMonth } from "../../../attendance-month";
import { indiaDate } from "../../../preview";
import { signOut } from "../../access-actions";
import { rosterIdentity } from "../../roster/data";
import { loadGrid } from "./data";
import AttendanceGrid from "./workspace";

export default async function AttendanceGridPage({ searchParams }: {
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const actor = await rosterIdentity();
  if (!actor) redirect("/");
  const { month } = await searchParams, current = indiaDate().slice(0, 7);
  const selected = isAttendanceMonth(month) && month <= current ? month : current;
  const snapshot = await loadGrid(actor.id, selected);
  return (
    <main className="wrap space-y-6 py-6">
      <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Saved workspace">
        <div className="flex flex-wrap gap-x-5">
          <Link className="text-link inline-flex min-h-11 items-center" href={`/attendance?day=${snapshot?.through ?? `${selected}-01`}`} prefetch={false}>Daily attendance</Link>
          <Link className="text-link inline-flex min-h-11 items-center" href={`/attendance/month?month=${selected}`} prefetch={false}>Monthly attendance</Link>
        </div>
        <form action={signOut}><button className="primary min-h-11">Sign out</button></form>
      </nav>
      <header className="space-y-2">
        <p className="font-semibold">HR workspace · Saved records</p>
        <h1 className="text-3xl font-bold">Attendance month-grid import</h1>
        <p>Review and save attendance statuses for several dates in one open month. Blank cells leave existing records unchanged.</p>
      </header>
      {snapshot ? <AttendanceGrid key={selected} initial={snapshot} month={selected} current={current} /> :
        <p className="problem" role="alert">Could not open the month grid. Verify the staging migration and reload.</p>}
    </main>
  );
}
