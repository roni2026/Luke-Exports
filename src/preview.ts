// Fictional fixtures for reviewing the portal layout, never a fallback data source.
export const people = [
  ["Ananya Rao", "HR Manager", "Human Resources"],
  ["Arjun Menon", "Production Lead", "Production"],
  ["Priya Nair", "HR Executive", "Human Resources"],
  ["Rahul Das", "Accountant", "Finance"],
  ["Sneha Iyer", "Training Officer", "Human Resources"],
  ["Vikram Shah", "Plant Manager", "Operations"],
  ["Divya Roy", "HR Associate", "Human Resources"],
  ["Karthik Raj", "Mechanical Engineer", "Engineering"],
  ["Lakshmi Balan", "Finance Manager", "Finance"],
  ["Aditya Singh", "Quality Analyst", "Quality"],
  ["Meera Pillai", "Design Engineer", "Engineering"],
  ["Nisha Patel", "Payroll Executive", "Finance"],
  ["Rajesh Kumar", "General Manager", "Management"],
  ["Kavya Ravi", "Recruiter", "Human Resources"],
  ["Rohan Verma", "Safety Officer", "Operations"],
  ["Manoj George", "Technician", "Maintenance"],
].map(([name, job, department], id) => ({
  id,
  name,
  job,
  department,
  code: `EMP${String(101 + id)}`,
  location: "Bengaluru, India",
}));

export const team = [1, 2, 3, 4, 5, 6, 11, 13];
export const events = [
  [
    "Monthly Town Hall",
    1,
    "10:00 AM",
    "Conference Hall",
    "Company updates, team achievements and a Q&A with leadership.",
  ],
  [
    "Fire Safety Training",
    4,
    "2:30 PM",
    "Training Room",
    "A practical session on evacuation routes and using fire extinguishers.",
  ],
  ["Team Lunch", 8, "1:00 PM", "Cafeteria", "Welcome the newest members of the team over lunch."],
  [
    "Operations Review",
    12,
    "11:00 AM",
    "Boardroom",
    "Review the monthly production plan and agree on next steps.",
  ],
] as const;

export const birthdays = [
  [10, 0],
  [9, 2],
  [6, 5],
  [3, 12],
  [8, 20],
];
export const leave = [
  [7, 1],
  [11, 3],
  [14, 5],
  [4, 6],
];
export const attendance = [
  [leave.map(([id]) => id), [8, 12], [15]],
  [[7, 11, 14], [3], [10, 13]],
];
export const statuses = ["Present", "On leave", "Off / holiday", "Absent", "Unmarked", "Half day"];
export const colors = ["#109989", "#f8b648", "#9386de", "#f47e78", "#a6b5bb", "#64a9db"];

// Only fixed national holidays in this UI sample; no inferred festival dates.
export function holidays(today: string) {
  const year = Number(today.slice(0, 4));
  return [year, year + 1]
    .flatMap((y) => [
      { date: `${y}-01-26`, name: "Republic Day" },
      { date: `${y}-08-15`, name: "Independence Day" },
      { date: `${y}-10-02`, name: "Gandhi Jayanti" },
    ])
    .filter((h) => h.date >= today)
    .slice(0, 3);
}

export function indiaDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function formatDay(
  today: string,
  offset = 0,
  format: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
) {
  return new Date(Date.parse(today) + offset * 86400000).toLocaleDateString("en-GB", {
    ...format,
    timeZone: "UTC",
  });
}

export const sections = [
  "Home",
  "Profile",
  "Work",
  "Documents & Visa",
  "Leave",
  "Time",
  "Payroll",
  "Directory",
  "Reports",
  "Settings",
] as const;
export type Section = (typeof sections)[number];
export type Panel =
  | Section
  | "My Team"
  | "Upcoming Events"
  | "Birthdays"
  | "New Joiners"
  | "Public Holidays"
  | "Account"
  | "Notifications"
  | "Company Policies"
  | "Leave Planner"
  | "Daily Schedule"
  | "Performance Reviews"
  | "Maintenance Requests"
  | "Employee"
  | "Employee documents"
  | "Register employee"
  | "Edit employee"
  | "Former Employees"
  | "Import employees"
  | "Manager mapping"
  | "Org chart"
  | "Sign out"
  | "Event"
  | "Holiday";
export type Open = (panel: Panel, id?: number) => void;
