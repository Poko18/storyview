import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const outfit = localFont({ src: "./fonts/outfit.woff2", weight: "100 900", variable: "--font-outfit" });

export const metadata: Metadata = {
  title: "Storyview",
  description: "Pull requests summarized as a story you can review.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={outfit.variable}>
      <body>{children}</body>
    </html>
  );
}
