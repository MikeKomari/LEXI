import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Urbanist } from "next/font/google";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { AppShell } from "@/components/shell/AppShell";
import "../tokens.css";
import "./globals.css";

/*
 * Urbanist sets headings and figures; Hanken Grotesk sets body text, which
 * reads better at the 12 to 14 px sizes most of the UI uses. Both are Latin
 * only and self-hosted by next/font at build time, so the browser never
 * calls Google and the first paint is not held up by a third-party stylesheet.
 * Chinese, Japanese and Korean come from the reader's own system fonts through
 * the --font-cjk-* tokens.
 */
const urbanist = Urbanist({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-urbanist",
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
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7d8e3" },
    { media: "(prefers-color-scheme: dark)", color: "#2a1f2e" },
  ],
};

// Runs before first paint so a dark-mode reader never sees a light flash.
// An explicit choice wins; otherwise the system setting decides.
const THEME_BOOTSTRAP = `try{var t=localStorage.getItem('lexi-theme');if(t!=='dark'&&t!=='light'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${urbanist.variable} ${hanken.variable}`} suppressHydrationWarning>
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
          <AppShell>{children}</AppShell>
        </DatabaseProvider>
      </body>
    </html>
  );
}
