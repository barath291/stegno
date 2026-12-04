import Link from "next/link";
import {
  Radio,
  ShieldCheck,
  Lock,
  Layers,
  CheckCircle2,
  ArrowRight,
  EyeOff,
  Cpu,
} from "lucide-react";

export default function HomePage() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-12">
      {/* Split Architectural Hero */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-[11px] font-mono font-semibold uppercase tracking-wider bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD]">
            <span>Zero-Knowledge IoT Steganography</span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-[#0C1A2A] leading-[1.12]">
            Conceal live motion telemetry inside{" "}
            <span className="text-[#0284C7]">lossless camera frames.</span>
          </h1>

          <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
            SmartStego captures real-time 3-axis acceleration and motion alerts from an{" "}
            <strong className="text-[#0C1A2A]">ESP-12E + MPU-6050</strong>, encrypts the packet with{" "}
            <strong className="text-[#0C1A2A]">AES-128-GCM</strong> and a{" "}
            <strong className="text-[#0C1A2A]">SHA-256 PRF</strong>, and embeds it into{" "}
            <strong className="text-[#0C1A2A]">320&times;240 grayscale</strong> pixels via adaptive LSB mapping.
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
            <Link
              href="/sender"
              className="px-5 py-3 rounded-xl font-bold text-sm bg-[#0284C7] hover:bg-[#0369A1] text-white shadow-sm flex items-center justify-center gap-2 transition"
            >
              <Radio className="w-4 h-4" />
              <span>Open Sender Console</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/receiver"
              className="px-5 py-3 rounded-xl font-bold text-sm bg-white hover:bg-[#E0F2FE] text-[#0C1A2A] border border-[#BAE6FD] flex items-center justify-center gap-2 transition"
            >
              <ShieldCheck className="w-4 h-4 text-[#0284C7]" />
              <span>Open Receiver Monitor</span>
            </Link>
          </div>
        </div>

        {/* Technical Pipeline Summary Card */}
        <div className="lg:col-span-5">
          <div className="glass-panel rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E0F2FE] pb-3">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#0284C7]" />
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#0C1A2A]">
                  Pipeline Specification
                </span>
              </div>
              <span className="text-[11px] font-mono text-[#0284C7] bg-[#E0F2FE] px-2 py-0.5 rounded">
                Client-Side
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
                <span className="font-semibold text-slate-600">1. Sensor Source</span>
                <span className="font-mono font-bold text-[#0C1A2A]">ESP-12E &bull; MPU-6050</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
                <span className="font-semibold text-slate-600">2. Key Derivation</span>
                <span className="font-mono font-bold text-[#0C1A2A]">PBKDF2 (100k, SHA-256)</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
                <span className="font-semibold text-slate-600">3. Auth Encryption</span>
                <span className="font-mono font-bold text-[#0284C7]">AES-128-GCM + PRF XOR</span>
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
                <span className="font-semibold text-slate-600">4. Carrier Embed</span>
                <span className="font-mono font-bold text-[#0C1A2A]">8&times;8 Adaptive LSB (1–2 bpp)</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Core Capabilities Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="glass-panel p-6 rounded-xl space-y-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD] flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-base text-[#0C1A2A]">Authenticated Encryption</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            128-bit AES-GCM with a 12-byte random IV and 128-bit authentication tag, layered with a
            SHA-256(Key || IV || Counter) XOR stream.
          </p>
        </div>

        <div className="glass-panel p-6 rounded-xl space-y-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD] flex items-center justify-center">
            <Layers className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-base text-[#0C1A2A]">Texture-Adaptive LSB</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            Computes 8&times;8 block variance with 2 LSBs masked so texture classification stays
            identical before and after embedding, shuffled via Mulberry32.
          </p>
        </div>

        <div className="glass-panel p-6 rounded-xl space-y-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD] flex items-center justify-center">
            <EyeOff className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-base text-[#0C1A2A]">Zero-Knowledge Relay</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            All crypto and canvas pixel operations run inside your browser. The relay stores only
            lossless stego PNGs behind authenticated routes.
          </p>
        </div>
      </div>

      {/* Verification Matrix */}
      <div className="glass-panel p-6 sm:p-8 rounded-xl space-y-5">
        <div className="flex items-center justify-between border-b border-[#E0F2FE] pb-3">
          <h2 className="text-lg font-bold text-[#0C1A2A]">Security Verification Matrix</h2>
          <span className="text-xs font-mono text-slate-500">4 Core Guarantees</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
            <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-[#0C1A2A]">1. Exact Key Recovery</span>
              <p className="text-slate-600 text-xs mt-0.5">
                Matching shared keys verify the GCM auth tag, MAGIC 0xA55A, and CRC-16 to recover AX, AY, AZ, and Motion.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
            <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-[#0C1A2A]">2. Wrong Key Rejection</span>
              <p className="text-slate-600 text-xs mt-0.5">
                Any mismatched key immediately fails authentication without exposing partial or garbled bytes.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
            <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-[#0C1A2A]">3. Tamper &amp; JPEG Detection</span>
              <p className="text-slate-600 text-xs mt-0.5">
                Re-encoding as lossy JPEG or flipping bits breaks LSB integrity and fails AES-GCM verification.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
            <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-[#0C1A2A]">4. Persistent Replay Guard</span>
              <p className="text-slate-600 text-xs mt-0.5">
                Sequence numbers and decrypted frame IDs are tracked persistently so replayed frames are rejected.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
