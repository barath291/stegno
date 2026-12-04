import React from "react";

interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
}

export default function BrandLogo({ size = 36, showWordmark = true }: BrandLogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      {/* Professional Typographic Monogram ("SS") */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="SmartStego Logo"
        className="shrink-0"
      >
        <rect x="0.75" y="0.75" width="34.5" height="34.5" rx="8.25" fill="#0C1A2A" />
        <rect x="0.75" y="0.75" width="34.5" height="34.5" rx="8.25" stroke="#0284C7" strokeWidth="1.5" strokeOpacity="0.6" />
        <text
          x="7.5"
          y="24.5"
          fill="#FFFFFF"
          fontFamily="Inter, system-ui, -apple-system, sans-serif"
          fontWeight="800"
          fontSize="18"
          letterSpacing="-1.2"
        >
          S
        </text>
        <text
          x="17.5"
          y="24.5"
          fill="#7DD3FC"
          fontFamily="Inter, system-ui, -apple-system, sans-serif"
          fontWeight="800"
          fontSize="18"
          letterSpacing="-1.2"
        >
          S
        </text>
      </svg>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span className="text-lg font-extrabold tracking-tight text-[#0C1A2A]">
            Smart<span className="text-[#0284C7]">Stego</span>
          </span>
          <span className="text-[10px] font-mono font-semibold uppercase tracking-widest text-slate-500 mt-0.5">
            IoT Telemetry Lab
          </span>
        </div>
      )}
    </div>
  );
}
