import type { Metadata } from "next";
import "./globals.css";
import Link from "next/link";
import { Shield, Radio, ShieldCheck, Cpu } from "lucide-react";
import AuthNavButton from "@/components/AuthNavButton";

export const metadata: Metadata = {
  title: "SmartStego Demo | AES-128-CTR + Adaptive LSB",
  description: "Secure IoT Steganography Demo: Hiding encrypted sensor telemetry in webcam frames using adaptive LSB and AES-128-CTR.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="bg-slate-950 text-slate-100 min-h-screen flex flex-col antialiased selection:bg-cyan-500 selection:text-slate-950">
        {/* Background gradient decorative glow */}
        <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
          <div className="absolute -top-40 -left-40 w-96 h-96 bg-cyan-600/10 rounded-full blur-3xl"></div>
          <div className="absolute top-1/3 -right-40 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-40 left-1/3 w-96 h-96 bg-emerald-600/10 rounded-full blur-3xl"></div>
          <div
            className="absolute inset-0 opacity-[0.03]"
            style={{
              backgroundImage:
                "radial-gradient(#38bdf8 1px, transparent 1px), radial-gradient(#818cf8 1px, transparent 1px)",
              backgroundSize: "32px 32px",
              backgroundPosition: "0 0, 16px 16px",
            }}
          ></div>
        </div>

        {/* Global Navigation Header */}
        <header className="sticky top-0 z-50 backdrop-blur-xl bg-slate-950/80 border-b border-slate-800/80 shadow-lg shadow-black/20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
            <Link
              href="/"
              className="flex items-center gap-3 group transition-transform active:scale-95"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 via-sky-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 group-hover:shadow-cyan-500/40 transition-all">
                <Shield className="w-5 h-5 text-white" />
              </div>
              <div>
                <span className="font-bold text-lg tracking-tight bg-gradient-to-r from-white via-cyan-200 to-indigo-300 bg-clip-text text-transparent">
                  SmartStego
                </span>
                <span className="ml-1.5 px-1.5 py-0.5 text-[10px] uppercase font-mono tracking-wider font-semibold bg-cyan-950/80 text-cyan-400 border border-cyan-800/60 rounded">
                  Demo
                </span>
              </div>
            </Link>

            <nav className="flex items-center gap-2 sm:gap-4">
              <Link
                href="/sender"
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent hover:border-slate-700/60"
              >
                <Radio className="w-4 h-4 text-cyan-400" />
                <span>Sender (/sender)</span>
              </Link>
              <Link
                href="/receiver"
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all text-slate-300 hover:text-white hover:bg-slate-800/60 border border-transparent hover:border-slate-700/60"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Receiver (/receiver)</span>
              </Link>
              <AuthNavButton />
            </nav>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 relative z-10">{children}</main>

        {/* Global Footer */}
        <footer className="relative z-10 border-t border-slate-900 bg-slate-950/90 py-6 text-xs text-slate-500">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-cyan-500" />
              <span>
                Zero-Knowledge Server Architecture &bull; Client-Side AES-128-CTR + SHA-256 PRF + Adaptive LSB
              </span>
            </div>
            <div className="flex items-center gap-4 text-slate-400 font-mono">
              <span>Magic: 0xA55A</span>
              <span>&bull;</span>
              <span>Frame: 320x240</span>
              <span>&bull;</span>
              <span>CRC-16 Verified</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
