import { useState, useContext } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { Modal, Person, Roster } from "./PortalUI";
import { active } from "./master";
import { birthdayRows, documentRows, expiryLabel, teamIds } from "./lifecycle";
import { EventRows, PeopleRows } from "./Dashboard";
import { events, holidays, formatDay, team, type Open, type Panel } from "./preview";
import { useTime } from "./TimeContext";
import { onLeave } from "./time";

export type Company = { name: string; logo: string };

function Settings({ company, save }: { company: Company; save: (company: Company) => void }) {
  const [name, setName] = useState(company.name);
  const [logo, setLogo] = useState(company.logo);
  const [error, setError] = useState("");
  return (
    <form
      className="stack-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) save({ name: name.trim(), logo });
      }}
    >
      <label>
        Company name
        <input maxLength={34} value={name} onChange={(e) => setName(e.target.value)} required />
      </label>
      <label>
        Company logo
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (
              !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
              file.size > 2000000
            ) {
              setError("Choose a PNG, JPEG or WebP below 2 MB.");
              return;
            }
            setError("");
            const reader = new FileReader();
            reader.onload = () => setLogo(String(reader.result));
            reader.readAsDataURL(file);
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {logo && (
        <div className="flex items-center gap-5">
          <img className="size-16 object-contain" alt="Logo preview" src={logo} />
          <button className="text-link" type="button" onClick={() => setLogo("")}>
            Remove logo
          </button>
        </div>
      )}
      <p className="muted">
        Preview changes last until you refresh this page. Use sample images only.
      </p>
      <button className="primary" disabled={!name.trim() || !!error}>
        Apply changes
      </button>
    </form>
  );
}

function EmployeeList({ open, ids }: { open: Open; ids: number[] }) {
  const roster = useContext(Roster);
  const [query, setQuery] = useState("");
  const filtered = ids
    .map((id) => roster[id])
    .filter(active)
    .filter((p) =>
      [p.name, p.job, p.department, p.code]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    );
  return (
    <>
      <input
        className="filter"
        type="search"
        placeholder="Filter by name, code, job or department"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {filtered.map((p) => {
        return (
          <button
            key={p.id}
            className="item justify-between"
            onClick={() => open("Employee", p.id)}
          >
            <Person id={p.id} subtitle={`${p.code} · ${p.job}`} />
            <ChevronRight size={18} />
          </button>
        );
      })}
      {!filtered.length && <p className="muted">No matching employees.</p>}
    </>
  );
}

const policies = [
  [
    "Leave and attendance",
    "Notify your reporting manager of planned leave and contact HR for any attendance corrections.",
  ],
  [
    "Workplace safety",
    "Report unsafe conditions to the safety officer. Keep exits clear and use the protective equipment issued for your work area.",
  ],
  [
    "Information security",
    "Keep personal records confidential. Lock your computer when away and report any suspected data exposure to HR immediately.",
  ],
];
const overview: Partial<Record<Panel, string[][]>> = {
  "Documents & Visa": [
    ["Employment contract", "On file"],
    ["Identity documents", "Verified"],
    ["Work visa", "Not applicable"],
    ["Work permit", "Not applicable"],
  ],
  Payroll: [
    ["Pay cycle", "Monthly"],
    ["Currency", "INR"],
    ["Run status", "Draft"],
    ["Payslips issued", "0"],
    ["Payment status", "Not processed"],
  ],
  "Performance Reviews": [
    ["Quarterly reviews", "In progress"],
    ["Team members", `${team.length}`],
    ["Finalised", "3"],
    ["Awaiting review", `${team.length - 3}`],
  ],
  "Maintenance Requests": [
    ["AC servicing · Meeting room", "In progress"],
    ["Repair · Pantry tap", "Open"],
    ["Office lighting · Reception", "Completed"],
  ],
};
function Facts({ rows }: { rows: string[][] }) {
  return (
    <dl>
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type Props = {
  panel: Panel;
  id: number;
  open: Open;
  day: string;
  close: () => void;
  signOut: () => void;
  company: Company;
  save: (company: Company) => void;
  back?: () => void;
  read: boolean;
  markRead: () => void;
};

export default function Panels({
  panel,
  id,
  open,
  day,
  close,
  signOut,
  company,
  save,
  back,
  read,
  markRead,
}: Props) {
  const roster = useContext(Roster);
  const dates = birthdayRows(roster, day);
  const { data } = useTime();
  const event = events[id],
    holiday = holidays(day)[id];
  const selection = (options: Panel[]) => (
    <div className="shortcuts">
      {options.map((n) => (
        <button key={n} onClick={() => open(n)}>
          {n}
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  );
  const title =
    panel === "Event"
      ? event[0]
      : panel === "Holiday"
        ? holiday.name
        : panel === "Employee"
          ? "Employee overview"
          : panel === "Leave"
            ? "On Leave"
            : panel === "Time"
              ? `Attendance · ${formatDay(day, -id)}`
              : panel === "Sign out" && id
                ? "Lock screen"
                : panel;
  const content = () => {
    switch (panel) {
      case "Account":
        return (
          <>
            <Person id={0} />
            {selection(["Profile", "Settings", "Sign out"])}
          </>
        );
      case "Notifications":
        return (
          <>
            {documentRows(roster, day)
              .filter((r) => r.days <= 90)
              .map(({ p, doc, days }) => (
                <button
                  className="item"
                  onClick={() => open("Employee documents", p.id)}
                  key={doc.id}
                >
                  <Person id={p.id} subtitle={`${doc.kind} · ${expiryLabel(days)}`} />
                </button>
              ))}
            {dates
              .filter(([, offset]) => offset === 0)
              .map(([id]) => (
                <button key={id} className="item" onClick={() => open("Employee", id)}>
                  <Person id={id} subtitle="Birthday today" />
                </button>
              ))}
            <button className="item" onClick={() => open("Birthdays")}>
              Birthdays · {dates.filter(([, n]) => n > 0 && n <= 7).length} in 7 days ·{" "}
              {dates.filter(([, n]) => n > 0).length} in 30 days ·{" "}
              {dates.filter(([, n]) => n < 0).length} missed
            </button>
            <button className="item" onClick={() => open("Event", 0)}>
              Monthly Town Hall tomorrow at 10:00 AM
            </button>
            {onLeave(data, day, roster)
              .filter(([, n]) => n === 1)
              .map(([id]) => (
                <button key={id} className="item" onClick={() => open("Leave")}>
                  <Person id={id} subtitle="Returns from leave tomorrow" />
                </button>
              ))}
            {read ? (
              <p className="muted mt-4">All notifications read</p>
            ) : (
              <button className="text-link mt-4" onClick={markRead}>
                Mark all as read
              </button>
            )}
          </>
        );
      case "My Team":
        return <EmployeeList ids={teamIds(roster)} open={open} />;
      case "Work":
        return selection([
          "My Team",
          "Daily Schedule",
          "Upcoming Events",
          "Performance Reviews",
          "Company Policies",
          "Maintenance Requests",
        ]);
      case "Reports":
        return selection([
          "Time",
          "Leave",
          "Payroll",
          "Performance Reviews",
          "Maintenance Requests",
        ]);
      case "Company Policies":
        return policies.map(([title, text]) => (
          <details key={title}>
            <summary>{title}</summary>
            <p className="muted mt-2">{text}</p>
          </details>
        ));
      case "Birthdays":
      case "New Joiners":
        return <PeopleRows open={open} kind={panel} day={day} all />;
      case "Upcoming Events":
        return <EventRows open={open} day={day} all />;
      case "Event":
        return (
          <>
            <p className="mb-5">{event[4]}</p>
            <Facts
              rows={[
                ["Date", formatDay(day, event[1], { dateStyle: "full" })],
                ["Time", `${event[2]} IST`],
                ["Location", event[3]],
              ]}
            />
          </>
        );
      case "Public Holidays":
        return holidays(day).map(({ name, date }, i) => (
          <button className="item" key={name} onClick={() => open("Holiday", i)}>
            <span>
              <strong>{name}</strong>
              <small>{formatDay(date, 0, { dateStyle: "full" })}</small>
            </span>
            <ChevronRight size={18} />
          </button>
        ));
      case "Holiday":
        return (
          <Facts
            rows={[
              ["Date", formatDay(holiday.date, 0, { dateStyle: "full" })],
              ["Region", "All India"],
              ["Days remaining", String((Date.parse(holiday.date) - Date.parse(day)) / 86400000)],
            ]}
          />
        );
      case "Settings":
        return <Settings company={company} save={save} />;
      case "Sign out":
        return (
          <>
            <p>
              {id
                ? "Lock this preview and return to the HR sign-in screen?"
                : "Sign out of the HR preview?"}
            </p>
            <div className="flex justify-end gap-4 mt-6">
              <button onClick={close}>Cancel</button>
              <button className="primary" onClick={signOut}>
                {id ? "Lock screen" : "Sign out"}
              </button>
            </div>
          </>
        );
      default:
        return <Facts rows={overview[panel] ?? []} />;
    }
  };
  return (
    <Modal title={title} close={close}>
      {back && (
        <button className="text-link mb-3" onClick={back}>
          <ArrowLeft size={16} />
          Back
        </button>
      )}
      {content()}
    </Modal>
  );
}
