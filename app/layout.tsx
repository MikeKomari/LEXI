import type { Metadata } from "next";
import { Urbanist } from "next/font/google";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import "../tokens.css";
import "./globals.css";

/*
 * Latin only. Chinese, Japanese and Korean come from the reader's own system
 * fonts through the --font-cjk-* tokens. Loading Noto CJK through next/font
 * added 351 woff2 files and roughly 14 MB to the build, against 900 KB of
 * JavaScript in total, and was the main reason the app felt slow.
 */
const urbanist = Urbanist({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  display: "swap",
  variable: "--font-urbanist",
});

export const metadata: Metadata = {
  title: "LEXI",
  description: "Local-first multilingual vocabulary workspace for Chinese, Japanese, and Korean.",
  robots: { index: false, follow: false },
};

const THEME_BOOTSTRAP = `try{var t=localStorage.getItem('lexi-theme');if(t==='dark'||t==='light'){document.documentElement.dataset.theme=t}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={urbanist.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      </head>
      <body>
        <DatabaseProvider>{children}</DatabaseProvider>
      </body>
    </html>
  );
}
