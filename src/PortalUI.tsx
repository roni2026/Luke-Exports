import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  Clock3,
  ContactRound,
  House,
  Files,
  Search,
  Settings,
  TreePalm,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { createContext, useContext } from "react";
import { sections, formatDay, type Open, type Panel } from "./preview";
import { useTime } from "./TimeContext";
import { category, status } from "./time";
import { active as activeEmployee, initial } from "./master";
export const Roster = createContext(initial);

export function Brand({ name, logo }: { name: string; logo: string }) {
  return (
    <span className="brand">
      {logo ? (
        <img className="size-10 object-contain" alt="" src={logo} />
      ) : (
        <svg viewBox="0 0 42 42" width="40" height="40" aria-hidden="true">
          <circle cx="21" cy="7.5" r="5.6" fill="#068477" />
          <circle cx="6" cy="13" r="4" fill="#53c2ad" />
          <circle cx="36" cy="13" r="4" fill="#0b605f" />
          <path d="M1 20c13 0 20 7 20 20C9 39 1 32 1 20" fill="#51c4ae" />
          <path d="M41 20C29 19 21 28 21 40c12-1 20-8 20-20" fill="#075e5c" />
          <path d="M11 17q10-6 20 0-8 4-10 12-2-8-10-12" fill="#079584" />
        </svg>
      )}
      <span className="truncate">{name}</span>
    </span>
  );
}

export function Avatar({
  id,
  size = 40,
  dot = false,
}: {
  id: number;
  size?: number;
  dot?: boolean;
}) {
  const person = useContext(Roster)[id];
  const { data, day } = useTime();
  const [failed, setFailed] = useState("");
  const src = size > 80 ? person?.photo?.full : person?.photo?.thumb;
  if (!src || src === failed)
    return (
      <span className="avatar monogram" style={{ width: size, fontSize: size * 0.34 }}>
        {(person?.name ?? "")
          .split(/\s+/)
          .slice(0, 2)
          .map((n) => n[0])
          .join("")}
      </span>
    );
  return (
    <span className="avatar" style={{ width: size, maxWidth: "100%" }}>
      <img alt="" src={src} loading="lazy" onError={() => setFailed(src)} />
      {dot && (
        <i className={`dot state-${category(data, id, day)}`} title={status(data, id, day)} />
      )}
    </span>
  );
}

export function Person({ id, subtitle }: { id: number; subtitle?: string }) {
  const p = useContext(Roster)[id];
  return (
    <span className="flex items-center gap-3 text-left">
      <Avatar id={id} />
      <span>
        <strong>{p.name}</strong>
        <small>{subtitle ?? p.job}</small>
      </span>
    </span>
  );
}

export function Card({
  title,
  children,
  action,
  icon: Icon,
  count,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  count?: number;
}) {
  return (
    <section className="card">
      <div className="card-head">
        <h2>
          {Icon && <Icon size={20} />}
          {title}
          {count != null && <span className="count">{count}</span>}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ViewAll({ onClick }: { onClick: () => void }) {
  return (
    <button className="text-link" onClick={onClick}>
      View all <ChevronRight size={15} />
    </button>
  );
}

export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  );
}

export function EmployeeSearch({ open }: { open: Open }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const term = query.trim().toLowerCase();
  const matches = useContext(Roster).filter(
    (p) =>
      activeEmployee(p) &&
      [p.name, p.code, p.job, p.department].some((text) => text.toLowerCase().includes(term)),
  );
  const select = (id: number) => {
    setQuery("");
    input.current?.blur();
    open("Employee", id);
  };
  useEffect(() => {
    const focus = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);
  useEffect(() => {
    document.getElementById(`match-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div className="search-box">
      <Search size={19} />
      <input
        ref={input}
        aria-label="Search employees"
        placeholder="Search employees..."
        value={query}
        autoComplete="off"
        role="combobox"
        aria-expanded={!!term}
        aria-controls="matches"
        aria-activedescendant={term && matches[active] ? `match-${active}` : undefined}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onBlur={() => setQuery("")}
        onKeyDown={(e) => {
          if (e.key === "Escape") input.current?.blur();
          if (!term || !matches.length) return;
          if (e.key === "Enter" && matches[active]) select(matches[active].id);
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setActive(
              (active + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length,
            );
          }
        }}
      />
      <kbd>⌘ K</kbd>
      {term && (
        <div className="results" id="matches" role="listbox">
          {!matches.length && <p className="p-4">No employees found.</p>}
          {matches.map((p, i) => (
            <button
              role="option"
              aria-selected={i === active}
              key={p.id}
              id={`match-${i}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(p.id)}
            >
              <Person id={p.id} subtitle={`${p.code} · ${p.job}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const icons = [
  House,
  CircleUserRound,
  BriefcaseBusiness,
  Files,
  TreePalm,
  Clock3,
  Wallet,
  ContactRound,
  ChartNoAxesCombined,
  Settings,
];
export default function Header({
  name,
  logo,
  open,
  panel,
  day,
  unread,
}: {
  name: string;
  logo: string;
  open: Open;
  panel?: Panel;
  day: string;
  unread: boolean;
}) {
  return (
    <header>
      <div className="wrap topbar">
        <button className="min-w-0 text-left" aria-label="Go home" onClick={() => open("Home")}>
          <Brand name={name} logo={logo} />
        </button>
        <EmployeeSearch open={open} />
        <div className="utilities">
          <span className="today">
            <CalendarDays size={18} />
            {formatDay(day, 0, {
              weekday: "short",
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </span>
          <button
            className="icon relative"
            aria-label="Notifications"
            onClick={() => open("Notifications")}
          >
            <Bell size={21} />
            {unread && <i className="alert-dot" />}
          </button>
          <button
            className="flex items-center gap-2"
            aria-label="Account menu"
            onClick={() => open("Account")}
          >
            <Avatar id={0} size={37} />
            <ChevronDown size={16} />
          </button>
        </div>
      </div>
      <nav aria-label="HR portal">
        <div className="wrap nav-items">
          {sections.map((s, i) => {
            const Icon = icons[i];
            return (
              <button
                key={s}
                aria-current={
                  s === (sections.some((item) => item === panel) ? panel : "Home")
                    ? "page"
                    : undefined
                }
                onClick={() => open(s)}
              >
                <Icon size={22} />
                {s}
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
