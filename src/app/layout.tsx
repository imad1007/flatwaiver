import type { Metadata } from "next";
import { OpenAIPixel } from "@/components/openai-pixel";
import { TikTokPixel } from "@/components/tiktok-pixel";
import { tiktokEnabled } from "@/lib/tiktok-pixel";
import { pixelEnabled } from "@/lib/openai-pixel";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Analytics } from "@/components/analytics";
import { Analytics as VercelAnalytics } from "@vercel/analytics/next";
import { CookieConsent } from "@/components/cookie-consent";
import { LiveChat } from "@/components/live-chat";
import { Toaster } from "@/components/ui/sonner";
import { APP } from "@/lib/config";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_DESCRIPTION =
  `Digital waiver software for gyms, climbing facilities, trampoline parks, tours and activity businesses. Unlimited signed waivers for $${APP.priceMonthlyUsd}/month.`;
const SITE_TITLE = `Digital Waiver Software — Unlimited Waivers for $${APP.priceMonthlyUsd}/mo | ${APP.name}`;

/** Only the real production deploy is indexable; every preview is noindex. */
const IS_PRODUCTION = process.env.VERCEL_ENV === "production" && process.env.FLATWAIVER_ENV !== "staging";

export const metadata: Metadata = {
  // Hardcoded www so all canonical/OG URLs resolve to the one true host,
  // never a preview deployment's URL.
  metadataBase: new URL(APP.siteUrl),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  // "./" resolves per-route, so every page canonicalizes its own clean URL
  // (strips ?utm_/gclid duplicates from ads).
  alternates: { canonical: "./" },
  openGraph: {
    type: "website",
    siteName: APP.name,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: "./",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  // Belt-and-suspenders: noindex the entire site on any non-production
  // environment (preview / development), on top of the disallow-all robots.txt.
  ...(IS_PRODUCTION ? {} : { robots: { index: false, follow: false } }),
  // Rendered only when the env var is set; verify via DNS instead and this
  // stays inert.
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
};

/**
 * Applies the theme before first paint. Light is the default for everyone;
 * dark applies only after the user explicitly picks it via the in-app toggle
 * (fw-theme cookie) — system preference is deliberately ignored. Inline +
 * blocking so there is no flash, and the marketing pages stay statically
 * renderable (no cookies() on the server).
 */
const themeInitScript = `(function(){try{var m=document.cookie.match(/(?:^|; )fw-theme=(dark|light)/);if(m&&m[1]==='dark')document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="flex min-h-full flex-col overflow-x-clip">
        {children}
        <Toaster position="bottom-right" />
        <CookieConsent />
        <Analytics />
        <VercelAnalytics />
        <OpenAIPixel enabled={pixelEnabled(process.env.VERCEL_ENV, process.env.OPENAI_ADS_PIXEL_ENABLED)} />
        <TikTokPixel enabled={tiktokEnabled(process.env.VERCEL_ENV, process.env.TIKTOK_PIXEL_ENABLED)} />
        <LiveChat />
      </body>
    </html>
  );
}
