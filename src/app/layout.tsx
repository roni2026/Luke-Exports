import "../index.css";
import { lukeExports } from "../brand";

export const metadata = {
  title: `${lukeExports.name} · Staff portal`,
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
