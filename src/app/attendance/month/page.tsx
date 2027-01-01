import Link from "next/link";
import { redirect } from "next/navigation";
import { isAttendanceMonth } from "../../../attendance-month";
import { indiaDate } from "../../../preview";
import { signOut } from "../../access-actions";
import { rosterIdentity } from "../../roster/data";
import { loadAttendanceMonth } from "./data";
import MonthlyAttendance from "./workspace";

export default async function AttendanceMonthPage({ searchParams }: {
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const actor = await rosterIdentity();
  if (!actor) redirect("/");
  const { month } = await searchParams, current = indiaDate().slice(0, 7);
  const selected = isAttendanceMonth(month) && month <= current ? month : current;
  const report = await loadAttendanceMonth(actor.id, selected);
  return (
    <main className="wrap space-y-6 py-6">
      <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Saved workspace">
        <div className="flex flex-wrap gap-x-5">
          <Link className="text-link inline-flex min-h-11 items-center" href={`/attendance?day=${report?.through ?? `${selected}-01`}`} prefetch={false}>Daily attendance</Link>
          <Link className="text-link inline-flex min-h-11 items-center" href="/roster" prefetch={false}>Saved staff roster</Link>
          <Link className="text-link inline-flex min-h-11 items-center" href={`/attendance/grid?month=${selected}`} prefetch={false}>Month-grid import</Link>
          <Link className="text-link inline-flex min-h-11 items-center" href={`/attendance/overtime?day=${report?.through ?? `${selected}-01`}`} prefetch={false}>Overtime register</Link>
          <Link className="text-link inline-flex min-h-11 items-center" href={`/attendance/comp-off?day=${report?.through ?? `${selected}-01`}`} prefetch={false}>Comp-off register</Link>
        </div>
        <form action={signOut}><button className="primary min-h-11">Sign out</button></form>
      </nav>
      <header className="space-y-2">
        <p className="font-semibold">HR workspace · Saved records</p>
        <h1 className="text-3xl font-bold">Monthly attendance</h1>
        <p>Review saved attendance, approved leave, overtime and comp-off before closing a month. These counts are not payroll calculations.</p>
      </header>
      {report ? <MonthlyAttendance key={selected} initial={report} month={selected} current={current} /> :
        <p className="problem" role="alert">Could not load the monthly report. Verify the staging migration and reload.</p>}
    </main>
  );
}
