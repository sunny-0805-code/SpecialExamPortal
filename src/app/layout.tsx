import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SPECIAL EXAMINATION PORTAL",
  description:
    "Official Online Examination Portal — Role-Based Teacher & Student Examination System",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
