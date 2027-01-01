import Link from "next/link";
import { redirect } from "next/navigation";
import { indiaDate } from "../../preview";
import { leaveId, leaveYear } from "../../saved-leave";
import { signOut } from "../access-actions";
import { rosterIdentity } from "../roster/data";
import { loadLeave } from "./data";
import LeaveDesk from "./workspace";

export default async function LeavePage({ searchParams }: {
  searchParams: Promise<{ employee?: string | string[]; year?: string | string[] }>;
}) {
  const actor = await rosterIdentity();
  if (!actor) redirect("/");
  const { employee, year } = await searchParams;
  const today = indiaDate(), selected = leaveId(employee) ? employee : null;
  const chosenYear = leaveYear(year) ?? Number(today.slice(0, 4));
  const snapshot = await loadLeave(actor.id, selected, chosenYear);
  return (
    <main className="wrap space-y-6 py-6">
      <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Saved workspace">
        <Link className="text-link inline-flex min-h-11 items-center" prefetch={false} href="/roster">Back to saved staff roster</Link>
        <Link className="text-link inline-flex min-h-11 items-center" prefetch={false} href="/attendance">Saved attendance</Link>
        <Link className="text-link inline-flex min-h-11 items-center" prefetch={false} href="/attendance/comp-off">Comp-off register</Link>
        <form action={signOut}><button className="primary min-h-11">Sign out</button></form>
      </nav>
      <header className="space-y-2">
        <p className="font-semibold">HR workspace · Saved records</p>
        <h1 className="text-3xl font-bold">Leave desk</h1>
        <p>Credit balances and record leave on behalf of employees. Approved requests appear in saved attendance. The fictional preview is unchanged.</p>
      </header>
      {snapshot ? <LeaveDesk key={`${selected}-${chosenYear}`} initial={snapshot} selected={selected} year={chosenYear} today={today} />
        : <p className="problem" role="alert">Could not load saved leave. Verify the staging migration and reload.</p>}
    </main>
  );
}
