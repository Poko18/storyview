import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const outfit = localFont({
  src: "./fonts/outfit.woff2",
  weight: "100 900",
  variable: "--font-outfit",
});

export const metadata: Metadata = {
  title: "Storyview",
  description: "Pull requests summarized as a story you can review.",
};

// Set before the first paint, so a page never flashes the other palette.
const palette = `try{const p=localStorage.getItem("palette");if(p)document.documentElement.dataset.palette=p}catch{}`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={outfit.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: palette }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
