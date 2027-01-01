import Link from "next/link";
import { redirect } from "next/navigation";
import { audit } from "../access";
import { signOut } from "../access-actions";
import { indiaDate } from "../../preview";
import { loadRoster, rosterIdentity } from "./data";
import Workspace from "./workspace";
import { mediaList } from "./media-data";
import { LukeMark, lukeExports } from "../../brand";

export default async function RosterPage() {
  const identity = await rosterIdentity();
  if (!identity) redirect("/");
  const [result, media] = await Promise.all([loadRoster(identity.id), mediaList(identity.id)]);
  if ("snapshot" in result) audit("roster_view", identity.id);
  return (
    <>
      <div className="wrap flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex items-center gap-3 font-bold"><LukeMark />{lukeExports.name}</div>
        <Link className="text-link min-h-11" href="/" prefetch={false}>Back to HR demo</Link>
        <Link className="text-link inline-flex min-h-11 items-center" href="/leave" prefetch={false}>Saved leave</Link>
        <Link className="text-link inline-flex min-h-11 items-center" href="/attendance" prefetch={false}>Saved attendance</Link>
        <form action={signOut}><button className="primary min-h-11">Sign out</button></form>
      </div>
      {"message" in result
        ? <main className="wrap py-6"><h1 className="text-2xl font-bold">Saved staff roster</h1><p role="alert">{result.message}</p></main>
        : <Workspace initial={result.snapshot} day={indiaDate()}
            initialMedia={"data" in media ? media.data : undefined} />}
    </>
  );
}
