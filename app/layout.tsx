import type { Metadata } from "next";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import "../tokens.css";
import "./globals.css";

/*
 * Latin only. Chinese, Japanese and Korean come from the reader's own system
 * fonts through the --font-cjk-* tokens.
 */
export const metadata: Metadata = {
  title: "LEXI",
  description: "Local-first multilingual vocabulary workspace for Chinese, Japanese, and Korean.",
  robots: { index: false, follow: false },
};

const THEME_BOOTSTRAP = `try{var t=localStorage.getItem('lexi-theme');if(t==='dark'||t==='light'){document.documentElement.dataset.theme=t}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Urbanist:wght@300;400;500;600&display=swap"
          rel="stylesheet"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      </head>
      <body>
        <DatabaseProvider>{children}</DatabaseProvider>
      </body>
    </html>
  );
}
