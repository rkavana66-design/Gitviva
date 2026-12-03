import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "GitViva | Commit-grounded engineering audit",
  description: "Paste a public GitHub repo. Get an authenticity score, a placement-ready README and resume bullets, and a viva grounded in your real commits.",
};

export const viewport: Viewport = { themeColor: "#09090B", colorScheme: "dark" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-obsidian font-sans">{children}</body>
    </html>
  );
}
