import { useContext } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Roster } from "./PortalUI";
import { active } from "./master";
import { add, monthDates } from "./time";
import { formatDay } from "./preview";

export function EmployeePicker({ id, set }: { id: number; set: (id: number) => void }) {
  const list = useContext(Roster);
  return (
    <select aria-label="Employee" value={id} onChange={(e) => set(Number(e.target.value))}>
      {list.filter(active).map((p) => (
        <option key={p.id} value={p.id}>
          {p.name} · {p.code}
        </option>
      ))}
    </select>
  );
}
export default function Calendar({
  date,
  set,
  day,
  cell,
}: {
  date: string;
  set: (s: string) => void;
  day: string;
  cell: (s: string) => { label: string; state: string };
}) {
  const dates = monthDates(date.slice(0, 7));
  const first = dates[0];
  return (
    <div className="work-calendar">
      <div className="split">
        <button className="icon" aria-label="Previous month" onClick={() => set(add(first, -1))}>
          <ChevronLeft size={18} />
        </button>
        <h2>{formatDay(date, 0, { month: "long", year: "numeric" })}</h2>
        <button className="icon" aria-label="Next month" onClick={() => set(add(dates.at(-1)!, 1))}>
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="calendar-days">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
          <small key={d}>{d}</small>
        ))}
        {dates.map((d, i) => {
          const v = cell(d);
          return (
            <button
              aria-label={`${d} ${v.label}`}
              key={d}
              title={v.label}
              aria-pressed={d === date}
              className={`${v.state} ${d === day ? "today-cell" : ""}`}
              style={
                !i ? { gridColumnStart: ((new Date(first).getUTCDay() + 6) % 7) + 1 } : undefined
              }
              onClick={() => set(d)}
            >
              {i + 1}
              <span>{v.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
