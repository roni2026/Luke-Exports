"use client";

import { useCallback, useEffect, useState } from "react";
import Header, { Roster } from "./PortalUI";
import Directory, { isWorkspace } from "./Directory";
import { initial } from "./master";
import { documentRows } from "./lifecycle";
import Dashboard from "./Dashboard";
import Panels from "./Panels";
import DevPreview, { SignIn, type Entry, type Role } from "./PreviewAccess";
import { indiaDate, type Open, type Panel } from "./preview";
import { setup } from "./time";
import { TimeContext } from "./TimeContext";
import TimeDesk from "./TimeDesk";
import LeaveDesk from "./LeaveDesk";
import { lukeExports } from "./brand";

type View = { panel: Panel; id: number };

export default function App({ signOutAction }: { signOutAction?: () => Promise<void> } = {}) {
  const [day, setDay] = useState("");
  const [list, setList] = useState(initial);
  const [data, setData] = useState(() => setup(indiaDate()));
  const [history, setHistory] = useState<View[]>([]);
  const [company, setCompany] = useState(lukeExports);
  const [read, setRead] = useState(false);
  const [role, setRole] = useState<Role | null>("HR");
  const [locked, setLocked] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [errorId, setErrorId] = useState("");
  const view = history.at(-1);
  const workspace = history.find((v) => isWorkspace(v.panel));
  const time = workspace?.panel === "Time" || workspace?.panel === "Daily Schedule";
  const leave = workspace?.panel === "Leave" || workspace?.panel === "Leave Planner";

  // Do not capture free-form input, search terms, browser error messages or URLs.
  const record = useCallback(
    (action: string, error = false, actor: Role = role ?? "HR") => {
      const entry: Entry = {
        time: new Date().toISOString(),
        id: crypto.randomUUID().slice(0, 8),
        role: actor,
        action,
        type: error ? "Error" : "Activity",
      };
      setEntries((previous) => [entry, ...previous].slice(0, 500));
      if (error && actor === "HR") setErrorId(entry.id);
    },
    [role],
  );
  useEffect(() => {
    const refresh = () => setDay(indiaDate());
    refresh();
    const timer = setInterval(refresh, 60000);
    return () => clearInterval(timer);
  }, []);
  const exit = useCallback(
    (lock = false) => {
      record(lock ? "Screen locked" : "Signed out");
      setHistory([]);
      setErrorId("");
      if (!lock) {
        setList(initial);
        setData(setup(indiaDate()));
      }
      setLocked(lock);
      setRole(null);
      if (signOutAction) {
        setSignOutFailed(false);
        void signOutAction().catch(() => setSignOutFailed(true));
      }
    },
    [record, signOutAction],
  );
  useEffect(() => {
    if (!role) return;
    const report = () => record("Browser error", true);
    let lastActivity = Date.now();
    function active() {
      if (Date.now() - lastActivity >= 15 * 60000) exit();
      lastActivity = Date.now();
    }
    const timeout = setInterval(() => {
      if (Date.now() - lastActivity >= 15 * 60000) exit();
    }, 10000);
    const activity = ["keydown", "pointerdown", "scroll", "pointermove"];
    activity.forEach((event) => window.addEventListener(event, active));
    window.addEventListener("error", report);
    window.addEventListener("unhandledrejection", report);
    return () => {
      clearInterval(timeout);
      activity.forEach((event) => window.removeEventListener(event, active));
      window.removeEventListener("error", report);
      window.removeEventListener("unhandledrejection", report);
    };
  }, [role, record, exit]);

  const open: Open = (panel, id = 0) => {
    record(`View: ${panel}`);
    setHistory((prev) =>
      panel === "Home" ? [] : isWorkspace(panel) ? [{ panel, id }] : [...prev, { panel, id }],
    );
    if (panel === "Home" || isWorkspace(panel)) window.scrollTo({ top: 0 });
  };
  const close = () => setHistory(workspace ? [workspace] : []);
  if (!role && signOutAction) return (
    <main className="wrap py-10">
      {signOutFailed ? (
        <>
          <p role="alert">The workspace is locked here, but sign-out could not be confirmed.</p>
          <button className="primary mt-4 min-h-11" onClick={() => exit()}>Retry sign-out</button>
        </>
      ) : <p role="status">Signing out…</p>}
    </main>
  );
  if (!role)
    return (
      <SignIn
        company={company}
        locked={locked}
        enter={(next) => {
          record("Entered preview", false, next);
          setRole(next);
        }}
      />
    );
  if (role === "Dev") return <DevPreview entries={entries} exit={() => exit()} record={record} />;
  if (!day) return null;
  return (
    <TimeContext.Provider
      value={{
        data,
        day,
        save: (next, event) => {
          setData(next);
          if (!event.startsWith("Edited attendance draft")) record(event);
        },
      }}
    >
      <Roster.Provider value={list}>
        <Header
          {...company}
          open={open}
          panel={
            time
              ? "Time"
              : leave
                ? "Leave"
                : workspace
                  ? workspace.panel === "Profile"
                    ? "Profile"
                    : workspace.panel === "Documents & Visa" ||
                        workspace.panel === "Employee documents"
                      ? "Documents & Visa"
                      : "Directory"
                  : view?.panel
          }
          day={day}
          unread={!read}
        />
        {time ? (
          <TimeDesk
            key={`${workspace.panel}-${workspace.id}`}
            schedule={workspace.panel === "Daily Schedule"}
            yesterday={workspace.id === 1}
          />
        ) : leave ? (
          <LeaveDesk key={workspace.panel} planner={workspace.panel === "Leave Planner"} />
        ) : workspace ? (
          <Directory
            key={`${workspace.panel}-${workspace.id}`}
            {...workspace}
            day={day}
            open={open}
            company={company}
            update={(next) => {
              if (
                documentRows(next, day).some(
                  ({ doc, days }) => days <= 90 && !list.some((p) => p.documents?.includes(doc)),
                )
              )
                setRead(false);
              setList(next);
            }}
            record={record}
          />
        ) : (
          <Dashboard open={open} day={day} unread={!read} />
        )}
        {view && !isWorkspace(view.panel) && (
          <Panels
            key={history.length}
            {...view}
            day={day}
            open={open}
            company={company}
            close={close}
            markRead={() => {
              setRead(true);
              record("Read notifications");
            }}
            read={read}
            signOut={() => exit(view.id === 1)}
            back={history.length > 1 ? () => setHistory((prev) => prev.slice(0, -1)) : undefined}
            save={(next) => {
              setCompany(next);
              record("Updated company branding");
              close();
            }}
          />
        )}
        {errorId && (
          <button className="toast" role="alert" onClick={() => setErrorId("")}>
            Something went wrong. Error ID: {errorId} · Dismiss
          </button>
        )}
        <footer className="text-center muted pb-6">Interface preview · Fictional data</footer>
      </Roster.Provider>
    </TimeContext.Provider>
  );
}
