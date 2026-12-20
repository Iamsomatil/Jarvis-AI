import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "JARVIS — Your personal intelligence",
  description:
    "A quiet space for your thoughts. A capable assistant for everything that follows.",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
