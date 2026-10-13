import type { Metadata } from "next";
import { Noto_Sans_JP, Noto_Sans_KR, Noto_Sans_SC, Urbanist } from "next/font/google";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import "../tokens.css";
import "./globals.css";

const urbanist = Urbanist({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  display: "swap",
  variable: "--font-urbanist",
});

const notoSansSC = Noto_Sans_SC({
  display: "swap",
  preload: false,
  variable: "--font-noto-sc",
});

const notoSansJP = Noto_Sans_JP({
  display: "swap",
  preload: false,
  variable: "--font-noto-jp",
});

const notoSansKR = Noto_Sans_KR({
  display: "swap",
  preload: false,
  variable: "--font-noto-kr",
});

export const metadata: Metadata = {
  title: "LEXI",
  description: "Local-first multilingual vocabulary workspace for Chinese, Japanese, and Korean.",
  robots: { index: false, follow: false },
};

const THEME_BOOTSTRAP = `try{var t=localStorage.getItem('lexi-theme');if(t==='dark'||t==='light'){document.documentElement.dataset.theme=t}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${urbanist.variable} ${notoSansSC.variable} ${notoSansJP.variable} ${notoSansKR.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      </head>
      <body>
        <DatabaseProvider>{children}</DatabaseProvider>
      </body>
    </html>
  );
}
