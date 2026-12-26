import type { Metadata } from "next";
import { Baloo_2, Mukta } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const baloo = Baloo_2({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-baloo" });
const mukta = Mukta({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-mukta" });

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food by asking. Genie respects your diet, allergens and budget.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${baloo.variable} ${mukta.variable}`}>
      <body>{children}</body>
    </html>
  );
}
