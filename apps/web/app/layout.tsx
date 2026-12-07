import type { Metadata } from "next";
import { Inter, Montserrat } from "next/font/google";
import { cn } from "@emlynk/ui/lib/utils";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });
const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat" });

export const metadata: Metadata = {
  title: { default: "EMPOWER", template: "%s | EMPOWER" },
  description: "EMPOWER by EMLYNK: hiring and HR, one module at a time.",
  robots: { index: false, follow: false, nocache: true },
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn("h-full font-sans antialiased", inter.variable, montserrat.variable)}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
