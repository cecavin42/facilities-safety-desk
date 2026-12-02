import type { Metadata } from "next";
import Dashboard from "@/components/Dashboard";

export const metadata: Metadata = { title: "Overview" };

// Catherine's freshness indicator stays in the Overview footer; it now shows
// when the records were last loaded from the server (see lib/freshness.ts).
export default function Home() {
  return <Dashboard />;
}
