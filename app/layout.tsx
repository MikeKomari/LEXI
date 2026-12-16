import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Hanken_Grotesk } from "next/font/google";
import { AccountProvider } from "@/components/account/AccountProvider";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { AppShell } from "@/components/shell/AppShell";
import { ServiceWorker } from "@/components/ServiceWorker";
import "../tokens.css";
import "./globals.css";

/*
 * Bricolage Grotesque sets headings and figures. It is a variable font, and
 * the optical-size axis lets the same family look tight in a 40 px greeting
 * and open in a 20 px card title. Hanken Grotesk sets body text, which reads
 * better at the 12 to 14 px sizes most of the UI uses. Both are Latin only
 * and self-hosted by next/font at build time, so the browser never calls
 * Google and the first paint is not held up by a third-party stylesheet.
 * Chinese, Japanese and Korean come from the reader's own system fonts through
 * the --font-cjk-* tokens.
 */
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-bricolage",
  display: "swap",
});

const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-hanken",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LEXI",
  description: "Local-first multilingual vocabulary workspace for Chinese, Japanese, and Korean.",
  robots: { index: false, follow: false },
  // iOS home screen: full-screen launch and the name under the icon. The
  // default status bar style keeps content below the clock, so no safe-area
  // padding is needed. The manifest itself comes from app/manifest.ts.
  appleWebApp: {
    capable: true,
    title: "LEXI",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fad3dd" },
    { media: "(prefers-color-scheme: dark)", color: "#2b1a2a" },
  ],
};

// Runs before first paint so a dark-mode reader never sees a light flash.
// An explicit choice wins; otherwise the system setting decides.
const THEME_BOOTSTRAP = `try{var t=localStorage.getItem('lexi-theme');if(t!=='dark'&&t!=='light'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${hanken.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      </head>
      <body>
        {/*
          The shell lives in the root layout so it stays mounted across
          navigation: the header, rail and their animations no longer reset on
          every page change, and only the page content re-renders.
        */}
        <DatabaseProvider>
          <AccountProvider>
            <AppShell>{children}</AppShell>
          </AccountProvider>
        </DatabaseProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
