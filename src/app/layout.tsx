import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Equity Signal Lab",
  description: "Python-powered stock research, signal scoring, and backtesting workspace.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full antialiased">{children}</body>
    </html>
  );
}
