import type { Metadata } from "next";

export const metadata: Metadata = { title: "Source library" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
