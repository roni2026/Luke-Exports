import Link from "next/link";
import { redirect } from "next/navigation";
import { attendanceDate } from "../../../saved-attendance";
import { leaveId } from "../../../saved-leave";
import { indiaDate } from "../../../preview";
import { signOut } from "../../access-actions";
import { rosterIdentity } from "../../roster/data";
import { loadSchedule } from "./data";
import ScheduleDesk from "./workspace";

export default async function SchedulePage({ searchParams }: {
  searchParams: Promise<{ employee?: string | string[]; day?: string | string[] }>;
}) {
  const actor = await rosterIdentity();
  if (!actor) redirect("/");
  const { employee, day } = await searchParams;
  const today = indiaDate(), selected = leaveId(employee) ? employee : null;
  const date = attendanceDate(day) ? day : today;
  const snapshot = await loadSchedule(actor.id, selected, date);
  return (
    <main className="wrap space-y-6 py-6">
      <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Saved workspace">
        <div className="flex flex-wrap gap-x-5">
          <Link className="text-link inline-flex min-h-11 items-center" href={`/attendance?day=${date <= today ? date : today}`} prefetch={false}>Daily attendance</Link>
          <Link className="text-link inline-flex min-h-11 items-center" href="/roster" prefetch={false}>Saved staff roster</Link>
        </div>
        <form action={signOut}><button className="primary min-h-11">Sign out</button></form>
      </nav>
      <header className="space-y-2">
        <p className="font-semibold">HR workspace · Saved records</p>
        <h1 className="text-3xl font-bold">Shifts &amp; weekly offs</h1>
        <p>Plan recurring shifts and single-date exceptions. Scheduled shifts are shown separately from actual attendance and do not affect leave or payroll.</p>
      </header>
      {snapshot ? <ScheduleDesk key={`${selected}-${date}`} initial={snapshot} day={date} today={today} /> :
        <p className="problem" role="alert">Could not load saved schedules. Verify the staging migration and reload.</p>}
    </main>
  );
}
