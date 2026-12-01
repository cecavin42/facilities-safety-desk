import type { Metadata } from "next";
import AdminOnly from "@/components/AdminOnly";

export const metadata: Metadata = { title: "Team access" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AdminOnly>{children}</AdminOnly>;
}
