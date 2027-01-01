import { useContext, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  BriefcaseBusiness,
  CalendarClock,
  Clock3,
  FileClock,
  IdCard,
  MapPin,
  Network,
  Printer,
  Wallet,
  Camera,
  Pencil,
} from "lucide-react";
import { Avatar, Brand, Card, Modal, Person, Roster } from "./PortalUI";
import {
  active,
  bank,
  normalDate,
  overview,
  salary,
  statutory,
  type Fields,
  type Employee,
} from "./master";
import { type Open, type Panel } from "./preview";
import { useTime } from "./TimeContext";
import { ProfileTime } from "./TimeDesk";
import { ProfileLeave } from "./LeaveDesk";
import { key, status } from "./time";
import { Documents, PhotoInput } from "./EmployeeFiles";
import Employment from "./Employment";
import { daysUntil, expiryLabel } from "./lifecycle";
import type { Company } from "./Panels";

const tabs = [
  "Overview",
  "Statutory IDs",
  "Bank",
  "Salary",
  "Payslips",
  "Leave",
  "Attendance",
  "Documents",
  "Performance",
  "Assets",
  "History",
];
function service(start: string, end: string) {
  if (!normalDate(start) || !normalDate(end) || start > end) return "Dates unavailable";
  const [year, month, date] = start.split("-").map(Number);
  const [y, m] = end.split("-").map(Number);
  let months = (y - year) * 12 + m - month;
  const anniversary = (n: number) =>
    Date.UTC(
      year,
      month - 1 + n,
      Math.min(date, new Date(Date.UTC(year, month + n, 0)).getUTCDate()),
    );
  if (anniversary(months) > Date.parse(end)) months--;
  const days = (Date.parse(end) - anniversary(months)) / 86400000;
  return `${Math.floor(months / 12)}y ${months % 12}m ${days}d`;
}
function FieldsGrid({ keys, fields }: { keys: string[]; fields: Fields }) {
  return (
    <dl className="fields-grid">
      {keys.map((h) => (
        <div key={h}>
          <dt>{h}</dt>
          <dd>{fields[h] || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
export default function Profile({
  id,
  open,
  company,
  day,
  record,
  panel,
  update,
}: {
  id: number;
  open: Open;
  company: Company;
  day: string;
  record: (s: string) => void;
  panel: Panel;
  update: (list: Employee[]) => void;
}) {
  const list = useContext(Roster);
  const p = list[id];
  const [tab, setTab] = useState(panel === "Employee documents" ? "Documents" : "Overview");
  const [photo, setPhoto] = useState(false);
  const nearest = p.documents
    ?.map((d) => d.expiry)
    .filter(Boolean)
    .sort()[0];
  function patch(changes: Partial<Employee>, event: string) {
    const next = list.slice();
    next[id] = { ...p, ...changes, history: [`${day} · ${event}`, ...p.history] };
    update(next);
    record(event);
  }
  const [print, setPrint] = useState(false);
  const manager = p.manager == null ? undefined : list[p.manager];
  const { data } = useTime();
  const row = data.days[key(id, day)]?.row;
  const clock = !active(p)
    ? "Left"
    : row?.end
      ? `Out · ${row.end}`
      : row?.start
        ? `In · ${row.start}`
        : status(data, id, day);
  const fields = p.fields;
  const content = () => {
    switch (tab) {
      case "Overview":
        return (
          <FieldsGrid keys={active(p) ? overview : [...overview, "Exit remarks"]} fields={fields} />
        );
      case "Bank":
        return <FieldsGrid keys={bank} fields={fields} />;
      case "Statutory IDs":
        return <FieldsGrid keys={statutory} fields={fields} />;
      case "Salary":
        return (
          <>
            <FieldsGrid keys={salary} fields={fields} />
            {p.revisions.slice(1).map((revision) => (
              <details key={revision["Effective Date"] || "undated"}>
                <summary>Effective {revision["Effective Date"] || "date not supplied"}</summary>
                <FieldsGrid keys={salary} fields={revision} />
              </details>
            ))}
          </>
        );
      case "History":
        return p.history.map((entry, i) => (
          <p className="py-3 border-b border-slate-100" key={i}>
            {entry}
          </p>
        ));
      case "Attendance":
        return <ProfileTime id={id} />;
      case "Leave":
        return <ProfileLeave id={id} />;
      case "Documents":
        return (
          <Documents
            person={p}
            day={day}
            record={record}
            save={(documents, action) => patch({ documents }, action)}
          />
        );
      default:
        return null;
    }
  };
  return (
    <div className="profile-layout">
      <aside className="stack">
        <section className="card account employee-card">
          <div className="landscape" />
          <div className="profile-link">
            <button
              className="photo-button"
              aria-label="Manage photo"
              onClick={() => setPhoto(true)}
            >
              <Avatar id={id} size={104} />
              <Camera size={18} />
            </button>
            <h1>{p.name}</h1>
            <p>{p.job || p.code}</p>
          </div>
          <p>
            <BriefcaseBusiness />
            {p.department || "Department not set"}
          </p>
          <p>
            <MapPin />
            {p.location || "Location not set"}
          </p>
          {active(p) ? (
            <>
              <button className="primary" onClick={() => open("Edit employee", id)}>
                <Pencil size={16} />
                Edit employee
              </button>
              <button className="text-link mx-auto mb-4" onClick={() => open("Org chart", id)}>
                <Network size={16} />
                View org chart
              </button>
            </>
          ) : (
            <button className="text-link mx-auto my-5" onClick={() => open("Former Employees")}>
              Former Employees
            </button>
          )}
        </section>
        <Employment p={p} update={update} record={record} day={day} />
        <section className="card profile-info">
          <div>
            <Clock3 />
            <span>
              Clock status<strong>{clock}</strong>
            </span>
          </div>
          <div>
            <CalendarClock />
            <span>
              Length of service
              <strong>
                {service(fields["Date of Joining"], fields["Date of Leaving"] || day)}
              </strong>
            </span>
          </div>
          <div>
            <FileClock />
            <span>
              Document expiry
              <strong>
                {nearest ? expiryLabel(daysUntil(nearest, day)) : "No dates recorded"}
              </strong>
            </span>
          </div>
          <div>
            <Wallet />
            <span>
              Last pay month<strong>No payslips</strong>
            </span>
          </div>
          <button className="text-link" onClick={() => setPrint(true)}>
            <IdCard />
            Employee ID card
          </button>
        </section>
      </aside>
      <div className="stack">
        <section className="card workspace-card">
          <div className="subtabs">
            {tabs.map((t) => (
              <button
                key={t}
                onClick={() => {
                  setTab(t);
                  record(`Profile: ${t}`);
                }}
                aria-pressed={t === tab}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="split">
            <h2>{tab}</h2>
            <span className="pill">{p.code}</span>
          </div>
          {content() ?? (
            <p className="py-10 muted text-center">
              No {tab.toLowerCase()} records for {p.name}.
            </p>
          )}
        </section>
        {active(p) && (
          <Card
            title="Reporting manager"
            icon={Network}
            action={
              <button className="text-link" onClick={() => open("Manager mapping")}>
                Manage links
              </button>
            }
          >
            {manager && active(manager) ? (
              <button className="item" onClick={() => open("Employee", manager.id)}>
                <Person id={manager.id} />
              </button>
            ) : (
              <p className="p-5 muted">
                {fields["Reporting Manager"]
                  ? `${fields["Reporting Manager"]} · Not mapped`
                  : "No reporting manager assigned"}
              </p>
            )}
          </Card>
        )}
      </div>
      {photo && (
        <Modal title="Employee photo" close={() => setPhoto(false)}>
          <PhotoInput
            person={p}
            save={(photo) => {
              patch({ photo }, photo ? "Updated profile photo" : "Removed profile photo");
              setPhoto(false);
            }}
          />
        </Modal>
      )}
      {print && (
        <Modal title="Employee ID card" close={() => setPrint(false)}>
          <div className="id-preview">
            <Brand {...company} />
            <Avatar id={id} size={92} />
            <h2>{p.name}</h2>
            <span>{p.job}</span>
            <span>{p.department}</span>
            {p.code.length < 240 ? (
              <QRCodeSVG value={p.code} size={105} marginSize={4} />
            ) : (
              <p>Code too long for ID card</p>
            )}
            <strong>{p.code}</strong>
          </div>
          <button
            className="primary mx-auto mt-6"
            onClick={() => {
              record("Print ID card");
              window.print();
            }}
          >
            <Printer size={16} />
            Print card
          </button>
        </Modal>
      )}
    </div>
  );
}
