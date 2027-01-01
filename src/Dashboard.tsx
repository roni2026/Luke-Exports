import { useState, useContext } from "react";
import {
  Bell,
  FileUp,
  Network,
  BookOpen,
  Building2,
  Cake,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ChartPie,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ClipboardCheck,
  ExternalLink,
  Link2,
  LockKeyhole,
  LogOut,
  MapPin,
  Palmtree,
  PartyPopper,
  UsersRound,
  UserRoundPlus,
  UserRoundMinus,
  FileClock,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Avatar, Card, Person, ViewAll, Roster } from "./PortalUI";
import { active } from "./master";
import { birthdayRows, daysUntil, documentRows, expiryLabel, former, teamIds } from "./lifecycle";
import {
  colors,
  events,
  formatDay,
  holidays,
  statuses as categories,
  type Open,
  type Panel,
} from "./preview";
import { useTime } from "./TimeContext";
import { add, category, onLeave } from "./time";

const shortcuts: [LucideIcon, Panel][] = [
  [FileUp, "Import employees"],
  [Network, "Org chart"],
  [UserRoundMinus, "Former Employees"],
  [BookOpen, "Company Policies"],
  [ClipboardCheck, "Performance Reviews"],
  [CalendarRange, "Leave Planner"],
  [CalendarCheck, "Daily Schedule"],
  [Wrench, "Maintenance Requests"],
  [PartyPopper, "Upcoming Events"],
];

export function ProfileCard({ open, unread }: { open: Open; unread: boolean }) {
  const people = useContext(Roster);
  return (
    <section className="card account">
      <div className="landscape" />
      <button className="profile-link" onClick={() => open("Profile")}>
        <Avatar id={0} size={106} dot />
        <h1>{people[0].name}</h1>
        <p>{people[0].job}</p>
      </button>
      <p>
        <Building2 />
        {people[0].department}
      </p>
      <p>
        <MapPin />
        {people[0].location}
      </p>
      <div className="account-actions">
        <button
          className="relative"
          onClick={() => open("Notifications")}
          aria-label="View notifications"
          title="Notifications"
        >
          <Bell />
          {unread && <i className="alert-dot" />}
        </button>
        <button onClick={() => open("Sign out", 1)} aria-label="Lock screen" title="Lock screen">
          <LockKeyhole />
        </button>
        <button onClick={() => open("Sign out")} aria-label="Sign out" title="Sign out">
          <LogOut />
        </button>
      </div>
    </section>
  );
}

export function EventRows({ open, day, all = false }: { open: Open; day: string; all?: boolean }) {
  return (
    <div className="events">
      {events.slice(0, all ? events.length : 2).map(([name, offset, time, location], i) => (
        <button className="item" key={name} onClick={() => open("Event", i)}>
          <span className={`tile tile-${i % 2}`}>
            <b>{formatDay(day, offset, { day: "2-digit" })}</b>
            {formatDay(day, offset, { month: "short" })}
          </span>
          <span className="grow">
            <strong>{name}</strong>
            <span className="event-info">
              <span>
                <Clock3 />
                {time}
              </span>
              <span>
                <MapPin />
                {location}
              </span>
            </span>
          </span>
          <ChevronRight size={18} />
        </button>
      ))}
    </div>
  );
}

function BirthdayCalendar({ open, day }: { open: Open; day: string }) {
  const roster = useContext(Roster);
  const [month, setMonth] = useState(day.slice(0, 7));
  const [selected, setSelected] = useState<number>();
  const first = `${month}-01`;
  const date = new Date(first);
  const start = (date.getUTCDay() + 6) % 7;
  const move = (n: number) => {
    date.setUTCMonth(date.getUTCMonth() + n);
    setMonth(date.toISOString().slice(0, 7));
    setSelected(undefined);
  };
  const count = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  const entries = birthdayRows(roster, day, month).map(([id, offset]) => ({
    id,
    offset,
    num: new Date(Date.parse(day) + offset * 86400000).getUTCDate(),
  }));
  return (
    <>
      <div className="split">
        <button className="icon" aria-label="Previous month" onClick={() => move(-1)}>
          <ChevronLeft size={18} />
        </button>
        <strong>{formatDay(first, 0, { month: "long", year: "numeric" })}</strong>
        <button className="icon" aria-label="Next month" onClick={() => move(1)}>
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="birthday-month">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
          <small key={d}>{d}</small>
        ))}
        {Array.from({ length: count }, (_, i) => {
          const num = i + 1;
          const has = entries.some((v) => v.num === num);
          return (
            <button
              key={num}
              style={i === 0 ? { gridColumnStart: start + 1 } : undefined}
              disabled={!has}
              aria-pressed={selected === num}
              onClick={() => setSelected(selected === num ? undefined : num)}
            >
              {num}
            </button>
          );
        })}
      </div>
      {!entries.length && <p className="muted">No birthdays this month.</p>}
      {entries
        .filter((v) => !selected || v.num === selected)
        .map(({ id, offset }) => (
          <button className="item justify-between" key={id} onClick={() => open("Employee", id)}>
            <Person id={id} />
            {formatDay(day, offset)}
          </button>
        ))}
    </>
  );
}

export function PeopleRows({
  kind,
  open,
  day,
  all = false,
}: {
  kind: "Birthdays" | "On Leave" | "New Joiners";
  open: Open;
  day: string;
  all?: boolean;
}) {
  const roster = useContext(Roster);
  const [period, setPeriod] = useState("Upcoming");
  const { data } = useTime();
  const leave = onLeave(data, day, roster);
  const dates = birthdayRows(roster, day);
  const noDob = roster
    .filter((p) => active(p) && !p.fields["Date of Birth"] && !dates.some(([id]) => id === p.id))
    .map((p) => [p.id, NaN]);
  const joined = roster
    .filter(
      (p) =>
        active(p) &&
        daysUntil(p.fields["Date of Joining"], day) <= 0 &&
        daysUntil(p.fields["Date of Joining"], day) >= -30,
    )
    .map((p) => [p.id, -daysUntil(p.fields["Date of Joining"], day)]);
  const rows = (
    kind === "Birthdays"
      ? period === "Missing DOB"
        ? noDob
        : dates.filter(([, offset]) =>
            period === "Missed"
              ? offset < 0
              : offset >= 0 && offset <= (period === "Today" ? 0 : period === "7 days" ? 7 : 30),
          )
      : kind === "On Leave"
        ? leave
        : [
            ...joined,
            ...[
              [13, 0],
              [15, 2],
              [6, 6],
              [14, 10],
            ].filter(([id]) => !joined.some(([newId]) => newId === id)),
          ].sort((a, b) => a[1] - b[1])
  ).filter(([id]) => active(roster[id]));
  return (
    <div className="people-list">
      {kind === "Birthdays" && all && (
        <div className="subtabs">
          {["Upcoming", "Today", "7 days", "Missed", "Missing DOB", "Calendar"].map((k) => (
            <button key={k} aria-pressed={k === period} onClick={() => setPeriod(k)}>
              {k === "Upcoming" ? "30 days" : k === "Missed" ? "Past 7 days" : k}
            </button>
          ))}
        </div>
      )}
      {period === "Calendar" ? (
        <BirthdayCalendar day={day} open={open} />
      ) : (
        !rows.length && <p className="p-5 muted">No matching employees.</p>
      )}
      {period !== "Calendar" &&
        rows.slice(0, all ? rows.length : 3).map(([id, offset]) => (
          <button className="item justify-between" key={id} onClick={() => open("Employee", id)}>
            <Person
              id={id}
              subtitle={
                kind === "On Leave"
                  ? `Returns ${offset === 1 ? "tomorrow" : formatDay(day, offset)}`
                  : roster[id].job
              }
            />
            {kind === "Birthdays" &&
              (offset === 0 ? (
                <span className="birthday">
                  <Cake size={15} />
                  Today
                </span>
              ) : (
                <span className="muted">
                  {isNaN(offset) ? "Missing DOB" : formatDay(day, offset)}
                </span>
              ))}
            {kind === "New Joiners" && (
              <span className="muted">Joined {offset ? `${offset} days ago` : "today"}</span>
            )}
            {kind === "On Leave" && <ChevronRight size={16} />}
          </button>
        ))}
    </div>
  );
}

export function Attendance({ open }: { open: Open }) {
  const { data, day } = useTime();
  const sample = useContext(Roster).filter(active);
  const [index, setIndex] = useState(0);
  const [hover, setHover] = useState(-1);
  const states = sample.map((p) => category(data, p.id, add(day, -index)));
  const statuses = categories.slice(0, states.includes(5) ? 6 : states.includes(4) ? 5 : 4);
  const counts = statuses.map((_, i) => states.filter((s) => s === i).length);
  const select = (
    <label className="select-day">
      <select
        value={index}
        aria-label="Attendance day"
        onChange={(e) => setIndex(Number(e.target.value))}
      >
        <option value="0">Today</option>
        <option value="1">Yesterday</option>
      </select>
      <ChevronDown size={15} />
    </label>
  );
  return (
    <Card title="Attendance" action={select} icon={ChartPie}>
      <div className="attendance" onMouseLeave={() => setHover(-1)}>
        <button
          className="donut"
          onClick={() => open("Time", index)}
          aria-label="View daily attendance"
        >
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {counts.map((count, i) => {
              if (!count) return null;
              const start =
                (counts.slice(0, i).reduce((sum, v) => sum + v, 0) / sample.length) * 100;
              return (
                <circle
                  key={i}
                  cx="60"
                  cy="60"
                  r="52"
                  fill="none"
                  pathLength="100"
                  transform="rotate(-90 60 60)"
                  stroke={colors[i]}
                  strokeWidth={hover === i ? 15 : 12}
                  strokeDasharray={`${(count / sample.length) * 100 - 0.9} 100`}
                  strokeDashoffset={-start}
                  onMouseEnter={() => setHover(i)}
                />
              );
            })}
          </svg>
          <span>
            <b>{counts[hover] ?? sample.length}</b>
            <small>{statuses[hover] ?? "Employees"}</small>
          </span>
        </button>
        <div className="legend">
          {statuses.map((label, i) => (
            <button
              key={label}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(-1)}
              onClick={() => open("Time", index)}
            >
              <i style={{ backgroundColor: colors[i] }} />
              {label}
              <b>{counts[i]}</b>
            </button>
          ))}
        </div>
      </div>
    </Card>
  );
}

export default function Dashboard({
  open,
  day,
  unread,
}: {
  open: Open;
  day: string;
  unread: boolean;
}) {
  const people = useContext(Roster);
  const team = teamIds(people);
  const { data } = useTime();
  const leave = onLeave(data, day, people);
  const separated = people
    .filter(former)
    .sort((a, b) =>
      (b.fields["Date of Leaving"] || "").localeCompare(a.fields["Date of Leaving"] || ""),
    );
  const alerts = documentRows(people, day).filter((row) => row.days <= 90);
  return (
    <main className="wrap dashboard">
      <aside className="stack left">
        <ProfileCard open={open} unread={unread} />
        <button className="primary register-home" onClick={() => open("Register employee")}>
          <UserRoundPlus size={18} />
          Register employee
        </button>
        <Card title="Quick Menu">
          <div className="shortcuts">
            {shortcuts.map(([Icon, name]) => (
              <button key={name} onClick={() => open(name)}>
                <Icon size={18} />
                {name}
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
        </Card>
        <Card title="Quick Links" icon={Link2}>
          <div className="shortcuts">
            {[
              ["EPFO", "https://www.epfindia.gov.in/"],
              ["ESIC", "https://www.esic.gov.in/"],
            ].map(([label, url]) => (
              <a key={label} href={url} target="_blank" rel="noopener noreferrer">
                {label}
                <ExternalLink size={16} />
              </a>
            ))}
          </div>
        </Card>
      </aside>
      <div className="stack center">
        {!!separated.length && (
          <Card
            title="Separated"
            icon={UserRoundMinus}
            action={<ViewAll onClick={() => open("Former Employees")} />}
          >
            {separated.slice(0, 3).map((p) => {
              const days = -daysUntil(p.fields["Date of Leaving"], day);
              return (
                <button key={p.id} className="item" onClick={() => open("Employee", p.id)}>
                  <Person
                    id={p.id}
                    subtitle={
                      !Number.isFinite(days)
                        ? "Left"
                        : days === 0
                          ? "Left today"
                          : days < 0
                            ? `Last day ${p.fields["Date of Leaving"]}`
                            : `Left ${days} day${days === 1 ? "" : "s"} ago`
                    }
                  />
                </button>
              );
            })}
          </Card>
        )}
        <Card
          title="My Team"
          icon={UsersRound}
          action={<ViewAll onClick={() => open("My Team")} />}
        >
          <div className="team">
            {team.slice(0, 6).map((id) => (
              <button key={id} onClick={() => open("Employee", id)}>
                <Avatar id={id} size={56} dot />
                {people[id].name.split(" ")[0]}
              </button>
            ))}
          </div>
        </Card>
        <Card
          title="Upcoming Events"
          icon={CalendarDays}
          action={<ViewAll onClick={() => open("Upcoming Events")} />}
        >
          <EventRows day={day} open={open} />
        </Card>
        <Card title="Birthdays" icon={Cake} action={<ViewAll onClick={() => open("Birthdays")} />}>
          <PeopleRows kind="Birthdays" open={open} day={day} />
        </Card>
        <Card
          title="New Joiners"
          icon={UserRoundPlus}
          action={<ViewAll onClick={() => open("New Joiners")} />}
        >
          <PeopleRows kind="New Joiners" open={open} day={day} />
        </Card>
      </div>
      <aside className="stack right">
        {!!alerts.length && (
          <Card
            title="Document expiry"
            icon={FileClock}
            count={alerts.length}
            action={<ViewAll onClick={() => open("Documents & Visa")} />}
          >
            {alerts.slice(0, 3).map(({ p, doc, days }) => (
              <button
                key={doc.id}
                className="item"
                onClick={() => open("Employee documents", p.id)}
              >
                <Person id={p.id} subtitle={`${doc.kind} · ${expiryLabel(days)}`} />
              </button>
            ))}
          </Card>
        )}
        <Attendance open={open} />
        <Card
          title="On Leave"
          icon={Palmtree}
          count={leave.filter(([id]) => active(people[id])).length}
          action={<ViewAll onClick={() => open("Leave")} />}
        >
          <PeopleRows kind="On Leave" open={open} day={day} />
        </Card>
        <Card
          title="Public Holidays"
          icon={CalendarCheck}
          action={<ViewAll onClick={() => open("Public Holidays")} />}
        >
          <div className="holiday-grid">
            {holidays(day).map(({ date, name }, i) => (
              <button key={name} onClick={() => open("Holiday", i)}>
                <span>
                  <b>{date.slice(-2)}</b>
                  {formatDay(date, 0, { month: "short" })}
                </span>
                {name}
              </button>
            ))}
          </div>
        </Card>
      </aside>
    </main>
  );
}
