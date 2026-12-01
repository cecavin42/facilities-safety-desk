import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import "./globals.css";
import "./product-design.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // A page that names itself (in a layout.tsx beside it) gets the site name
  // after it, so the tab and a screen reader say which page this is:
  // "Verify your sign-in · Facilities Safety Desk".
  title: {
    default: "Facilities Safety Desk",
    template: "%s · Facilities Safety Desk",
  },
  icons: { icon: "/brand/mark.svg" },
  description:
    "Report incidents and near misses, see safety trends, and ask questions answered from approved safety documents. A student project, not an official university site.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        <div role="region" aria-label="Prototype notice" className="demo-banner no-print">
          Classroom prototype · Fictional data · Not an official university
          service.
        </div>
        {children}
        <footer className="app-footer no-print">
          Team A draft. A Lipscomb University class project. Not for
          commercial use.
        </footer>
      </body>
    </html>
  );
}
