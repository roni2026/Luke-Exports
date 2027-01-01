import Link from "next/link";
import { redirect } from "next/navigation";
import { indiaDate } from "../../preview";
import { attendanceDate } from "../../saved-attendance";
import { signOut } from "../access-actions";
import { rosterIdentity } from "../roster/data";
import { attendanceMonthStatus, loadAttendance } from "./data";
import DailyAttendance from "./workspace";
import { loadDaySchedule } from "./schedule/data";

export default async function AttendancePage({ searchParams }: {
  searchParams: Promise<{ day?: string | string[] }>;
}) {
  const actor = await rosterIdentity();
  if (!actor) redirect("/");
  const { day } = await searchParams;
  const today = indiaDate();
  const selected = attendanceDate(day) && day <= today ? day : today;
  const [snapshot, monthStatus, schedule] = await Promise.all([
    loadAttendance(actor.id, selected), attendanceMonthStatus(actor.id, selected), loadDaySchedule(actor.id, selected),
  ]);
  return (
    <main className="wrap space-y-6 py-6">
      <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Saved workspace">
        <div className="flex flex-wrap gap-x-5">
          <Link className="text-link inline-flex min-h-11 items-center" prefetch={false} href="/roster">Saved staff roster</Link>
          <Link className="text-link inline-flex min-h-11 items-center" prefetch={false} href="/leave">Saved leave</Link>
          <Link className="text-link inline-flex min-h-11 items-center" prefetch={false} href={`/attendance/month?month=${selected.slice(0, 7)}`}>Monthly attendance</Link>
          <Link className="text-link inline-flex min-h-11 items-center" prefetch={false} href={`/attendance/grid?month=${selected.slice(0, 7)}`}>Month-grid import</Link>
          <Link className="text-link inline-flex min-h-11 items-center" prefetch={false} href={`/attendance/schedule?day=${selected}`}>Shift schedule</Link>
          <Link className="text-link inline-flex min-h-11 items-center" prefetch={false} href={`/attendance/overtime?day=${selected}`}>Overtime</Link>
          <Link className="text-link inline-flex min-h-11 items-center" prefetch={false} href={`/attendance/comp-off?day=${selected}`}>Comp-off</Link>
        </div>
        <form action={signOut}><button className="primary min-h-11">Sign out</button></form>
      </nav>
      <header className="space-y-2">
        <p className="font-semibold">HR workspace · Saved records</p>
        <h1 className="text-3xl font-bold">Daily attendance</h1>
        <p>Record attendance for one day in India Standard Time. Approved leave appears alongside attendance without debiting balances again.</p>
      </header>
      {snapshot ? <DailyAttendance key={selected} initial={snapshot} day={selected} today={today} monthStatus={monthStatus} schedule={schedule} />
        : <p className="problem" role="alert">Could not load saved attendance. Verify the staging migration and reload.</p>}
    </main>
  );
}
