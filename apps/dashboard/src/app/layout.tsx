import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";

export const metadata: Metadata = {
  metadataBase: new URL("https://storx-gamma.vercel.app"),
  title: "StorX — Your Drive. Your Data. Your Backend.",
  description:
    "Google Drive-powered Backend-as-a-Service platform with a page-based database engine, object storage, REST API, and TypeScript SDK.",
  icons: {
    icon: [
      { url: "/logo.svg", type: "image/svg+xml" },
      { url: "/icon.png", type: "image/png" },
    ],
    apple: "/icon.png",
  },
  openGraph: {
    title: "StorX — Your Drive. Your Data. Your Backend.",
    description:
      "Google Drive-powered Backend-as-a-Service platform with a page-based database engine, object storage, REST API, and TypeScript SDK.",
    url: "https://storx-gamma.vercel.app",
    siteName: "StorX",
  },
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
