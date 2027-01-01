export const lukeExports = { name: "Luke Exports", logo: "" };

export function LukeMark({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className="shrink-0" aria-hidden="true" focusable="false">
      <rect width="48" height="48" rx="12" fill="#064e49" />
      <path d="M13 14v20h10M36 14H26v20h10M26 24h8" fill="none" stroke="#fff"
        strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M35 9h4v4" fill="none" stroke="#7de3bf" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
