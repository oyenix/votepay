// File: frontend/app/layout.tsx
import type { Metadata, Viewport } from "next";
import { ToastProvider } from "@/components/Toast";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

// Full site address, so shared-link previews get absolute image URLs.
// Set NEXT_PUBLIC_SITE_URL on Vercel (e.g. https://votepay.vercel.app); Vercel's
// own production URL is used when it isn't set.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "VotePay — Pay to vote, count every naira",
  description:
    "VotePay lets you run paid voting campaigns for pageants, awards, school elections and talent shows. Voters pay securely with Bachs.",
  openGraph: { siteName: "VotePay", images: ["/logo.png"] },
};

export const viewport: Viewport = {
  themeColor: "#FFF6E5",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}