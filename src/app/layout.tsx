import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Sans_Devanagari, JetBrains_Mono } from "next/font/google";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { SanjayProvider } from "@/lib/sanjay-store";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  variable: "--font-ibm-plex-sans",
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const ibmPlexDevanagari = IBM_Plex_Sans_Devanagari({
  subsets: ["devanagari"],
  variable: "--font-ibm-plex-devanagari",
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "SANJAY — Emergency Coordination",
  description:
    "Calm, precision disaster-response coordination: field injury intake, OSRM street routing, Sarvam multilingual voice, and QR-verified hospital arrival.",
  manifest: "/manifest.json",
};

// Pre-hydration theme sync to eliminate light-mode flash on reload
const THEME_INIT_SCRIPT = `(function(){try{var raw=localStorage.getItem('sanjay_state_v6_kanpur');if(raw){var p=JSON.parse(raw);if(p&&p.darkMode===false){document.documentElement.classList.remove('dark');}}}catch(e){}})();`;

// Non-blocking production service worker registration
const SW_REGISTER_SCRIPT =
  process.env.NODE_ENV === "production"
    ? `(function(){try{if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){});});}}catch(e){}})();`
    : "";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`dark ${ibmPlexSans.variable} ${ibmPlexDevanagari.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {SW_REGISTER_SCRIPT && (
          <script dangerouslySetInnerHTML={{ __html: SW_REGISTER_SCRIPT }} />
        )}
      </head>
      <body suppressHydrationWarning>
        <MotionConfig reducedMotion="user">
          <SanjayProvider>
            <AppShell>{children}</AppShell>
            <Toaster
              position="bottom-right"
              offset={20}
              toastOptions={{
                style: {
                  background: "var(--bg-surface-elevated)",
                  color: "var(--text-primary)",
                  border: "1px solid var(--border-strong)",
                  boxShadow: "var(--shadow-panel)",
                },
                className: "font-sans text-xs rounded-xl",
              }}
            />
          </SanjayProvider>
        </MotionConfig>
      </body>
    </html>
  );
}
