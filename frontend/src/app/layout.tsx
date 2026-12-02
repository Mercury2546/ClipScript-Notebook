import type { Metadata } from "next";
import { IBM_Plex_Sans_Thai, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const ibmThai = IBM_Plex_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-ibm-thai",
});

export const metadata: Metadata = {
  title: "ClipScript Notebook — ถอดความและสรุปคลิปด้วย AI Agent",
  description: "NotebookLM + ClipScript + AI Agent Skills",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={`${inter.variable} ${ibmThai.variable}`} suppressHydrationWarning>
      <body className="antialiased min-h-screen bg-[#F8FAFC] text-slate-900" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
