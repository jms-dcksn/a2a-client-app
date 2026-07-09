import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "A2A Client",
  description: "A2A client scaffold for remote agent connections",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-950 text-slate-100">{children}</body>
    </html>
  );
}
