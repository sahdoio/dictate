import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ConnectionProvider } from "@/components/connection-context";
import { Sidebar } from "@/components/sidebar";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Dictate",
  description: "Discover a SaaS product's actions and execute them from a chat.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="h-full bg-white text-zinc-900">
        <ConnectionProvider>
          <div className="flex h-full">
            <Sidebar />
            <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">{children}</main>
          </div>
        </ConnectionProvider>
      </body>
    </html>
  );
}
