import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";

export const metadata: Metadata = {
  title: "StorX — Your Drive. Your Data. Your Backend.",
  description:
    "Google Drive-powered Backend-as-a-Service platform with a page-based database engine, object storage, REST API, and TypeScript SDK.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased min-h-screen bg-bg text-textPrimary">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
