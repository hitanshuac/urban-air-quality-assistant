import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** Next.js App Router metadata for AirWatch India. */
export const metadata: Metadata = {
  title: "AirWatch India — Live Urban Air Quality & Personal Impact Assistant",
  description:
    "All-India live CPCB NAQI telemetry, 24h smog ventilation windows, household exposure routines, and grounded AI guidance by 6-digit PIN code.",
};

/** Root layout configuring fonts, solid `#F8FAFC` canvas, and keyboard skip link. */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} bg-[#F8FAFC] text-[#0F172A] antialiased`}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#1D4ED8] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
        >
          Skip to main dashboard
        </a>
        {children}
      </body>
    </html>
  );
}
