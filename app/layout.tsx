import type { Metadata } from "next";
import "./globals.css";
import Link from "next/link";
import { Radio, ShieldCheck, Cpu } from "lucide-react";
import AuthNavButton from "@/components/AuthNavButton";
import BrandLogo from "@/components/BrandLogo";

export const metadata: Metadata = {
  title: "SmartStego | AES-128-GCM + Adaptive LSB IoT Telemetry",
  description:
    "Zero-knowledge IoT steganography: concealing live ESP-12E MPU-6050 motion telemetry inside webcam frames using AES-128-GCM, SHA-256 PRF, and Adaptive LSB.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-[#F0F9FF] text-[#0C1A2A] min-h-screen flex flex-col antialiased selection:bg-[#BAE6FD] selection:text-[#0C1A2A]">
        {/* Subtle architectural dot-matrix backdrop */}
        <div className="fixed inset-0 pointer-events-none bg-sky-grid opacity-60 z-0" />

        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-[#BAE6FD]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <Link
              href="/"
              className="flex items-center transition-opacity hover:opacity-90"
            >
              <BrandLogo size={36} showWordmark={true} />
            </Link>

            <nav className="flex items-center gap-1.5 sm:gap-2.5">
              <Link
                href="/sender"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 hover:text-[#0284C7] hover:bg-[#E0F2FE] border border-transparent hover:border-[#BAE6FD] transition"
              >
                <Radio className="w-4 h-4 text-[#0284C7]" />
                <span>Sender</span>
              </Link>
              <Link
                href="/receiver"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 hover:text-[#0284C7] hover:bg-[#E0F2FE] border border-transparent hover:border-[#BAE6FD] transition"
              >
                <ShieldCheck className="w-4 h-4 text-[#0284C7]" />
                <span>Receiver</span>
              </Link>
              <div className="h-5 w-px bg-[#BAE6FD] mx-1 hidden sm:block" />
              <AuthNavButton />
            </nav>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 relative z-10">{children}</main>

        {/* Global Footer */}
        <footer className="relative z-10 border-t border-[#BAE6FD] bg-white/80 py-5 text-xs text-slate-500">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-slate-600">
              <Cpu className="w-4 h-4 text-[#0284C7]" />
              <span>
                Zero-Knowledge Client Pipeline &bull; AES-128-GCM + SHA-256 PRF + Adaptive LSB
              </span>
            </div>
            <div className="flex items-center gap-3 text-slate-500 font-mono text-[11px]">
              <span>MAGIC: 0xA55A</span>
              <span>&bull;</span>
              <span>320&times;240 Grayscale</span>
              <span>&bull;</span>
              <span>ESP-12E + MPU-6050</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
