import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";

// Self-hosted at build time by next/font — no runtime request to Google (DESIGN §5.2).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  weight: ["700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "ReelLM", template: "%s · ReelLM" },
  description: "Turn your study notes into short reels that cite the page they came from.",
};

export const viewport: Viewport = {
  themeColor: "#0F0E13",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: browser extensions (e.g. Grammarly, "one sec") add attributes to
    // <html> and <body> before React loads. It applies to those elements' own attributes only;
    // mismatches in the page still warn.
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh bg-bg text-text" suppressHydrationWarning>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
