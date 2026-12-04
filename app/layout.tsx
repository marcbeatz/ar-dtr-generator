import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AR at DTR Generator",
  description: "Sagutan ang DTR at AR mo, para hindi maantala ang sweldo.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tl">
      <body>{children}</body>
    </html>
  );
}
