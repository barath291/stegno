"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  ShieldCheck,
  Key,
  RefreshCw,
  Unlock,
  AlertOctagon,
  Move,
  Compass,
  Terminal,
  Clock,
  Eye,
  EyeOff,
  Image as ImageIcon,
  CheckCircle,
  AlertTriangle,
  Upload,
} from "lucide-react";
import {
  deriveKey,
  aesGcm,
  xorMask,
  adaptiveExtract,
  parsePacket,
  IMAGE_WIDTH,
  IMAGE_HEIGHT,
} from "@/lib/stego";

interface LogEntry {
  timestamp: string;
  step: string;
  detail: string;
  type?: "info" | "success" | "warning" | "crypto" | "error";
}

interface DecodedTelemetry {
  sequence: number;
  ax: number;
  ay: number;
  az: number;
  motion: number;
  rawString: string;
}

interface HistoryItem {
  id: string;
  seq: number;
  timestamp: number;
  size: number;
  filename: string;
}

export default function ReceiverPage() {
  // Key & Decryption state (no hardcoded default secret)
  const [secretKey, setSecretKey] = useState<string>("");
  const [showKey, setShowKey] = useState<boolean>(false);
  const [isDecrypting, setIsDecrypting] = useState<boolean>(false);

  // Stego Image polling & history state
  const [imageBlobUrl, setImageBlobUrl] = useState<string | null>(null);
  const [currentSeqHeader, setCurrentSeqHeader] = useState<number | null>(null);
  const [lastFetchTime, setLastFetchTime] = useState<string | null>(null);
  const [isPolling, setIsPolling] = useState<boolean>(true);
  const [autoPollError, setAutoPollError] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [followLatest, setFollowLatest] = useState<boolean>(true);

  // Replay Attack Prevention tracking
  const [lastAcceptedSeq, setLastAcceptedSeq] = useState<number>(-1);
  const [acceptedFrameIds, setAcceptedFrameIds] = useState<string[]>([]);

  // Decoded Result (null prior to successful decryption)
  const [decodedData, setDecodedData] = useState<DecodedTelemetry | null>(null);
  const [decryptionError, setDecryptionError] = useState<string | null>(null);

  // Logs
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // Canvas refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const selectedFrameIdRef = useRef<string | null>(null);

  useEffect(() => {
    selectedFrameIdRef.current = selectedFrameId;
  }, [selectedFrameId]);

  // Persist Replay Guard across page refreshes
  useEffect(() => {
    try {
      const savedSeq = localStorage.getItem("smartstego_last_seq");
      if (savedSeq !== null) {
        const parsed = parseInt(savedSeq, 10);
        if (!isNaN(parsed)) setLastAcceptedSeq(parsed);
      }
      const savedIds = localStorage.getItem("smartstego_accepted_ids");
      if (savedIds) {
        const parsedIds = JSON.parse(savedIds);
        if (Array.isArray(parsedIds)) setAcceptedFrameIds(parsedIds);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const addLog = (step: string, detail: string, type: "info" | "success" | "warning" | "crypto" | "error" = "info") => {
    const time = new Date().toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setLogs((prev) => [...prev, { timestamp: time, step, detail, type }]);
  };

  const toHex = (buf: Uint8Array, maxBytes: number = 16) => {
    const hex = Array.from(buf.subarray(0, maxBytes))
      .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
      .join(" ");
    return buf.length > maxBytes ? `${hex} ... (${buf.length} bytes)` : hex;
  };

  // Load a specific saved stego frame from /api/history?id=...
  const loadFrameById = useCallback(async (id: string, isManualSelect: boolean = false) => {
    try {
      const response = await fetch(`/api/history?id=${encodeURIComponent(id)}&t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!response.ok) return;

      setAutoPollError(null);
      const seqHeader = response.headers.get("x-sequence-number");
      const seqNum = seqHeader !== null ? parseInt(seqHeader, 10) : 0;
      setCurrentSeqHeader(seqNum);
      setSelectedFrameId(id);
      selectedFrameIdRef.current = id;

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);

      setImageBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objectUrl;
      });

      setLastFetchTime(new Date().toLocaleTimeString());

      if (isManualSelect) {
        setFollowLatest(false);
        setDecodedData(null);
        setDecryptionError(null);
        addLog("History", `Loaded saved frame SEQ #${seqNum} (${blob.size} bytes) — ready to decrypt`, "info");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error loading selected frame";
      setAutoPollError(msg);
    }
  }, []);

  // Poll /api/history continuously so all incoming stego frames are listed & available
  const fetchLatestImage = useCallback(async (isManual: boolean = false) => {
    try {
      const histRes = await fetch(`/api/history?t=${Date.now()}`, { cache: "no-store" });
      if (histRes.ok) {
        const histData = await histRes.json();
        const items: HistoryItem[] = Array.isArray(histData.items) ? histData.items : [];
        setHistoryItems(items);

        if (items.length > 0) {
          setAutoPollError(null);
          setLastFetchTime(new Date().toLocaleTimeString());

          const newest = items[0];
          if ((followLatest || !selectedFrameIdRef.current) && newest.id !== selectedFrameIdRef.current) {
            await loadFrameById(newest.id, false);
            if (isManual) {
              addLog("Fetch", `Loaded latest frame SEQ #${newest.seq} (${newest.size} bytes)`, "info");
            }
          }
          return;
        }
      }

      // Fallback to /api/latest if no history items exist yet
      const response = await fetch(`/api/latest?t=${Date.now()}`, {
        cache: "no-store",
      });

      if (!response.ok) {
        if (response.status === 404) {
          setAutoPollError("No stego image on server yet. Send one from /sender.");
        } else {
          setAutoPollError(`HTTP Error: ${response.status}`);
        }
        return;
      }

      setAutoPollError(null);
      const seqHeader = response.headers.get("x-sequence-number");
      const seqNum = seqHeader !== null ? parseInt(seqHeader, 10) : 0;
      setCurrentSeqHeader(seqNum);

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);

      setImageBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objectUrl;
      });

      setLastFetchTime(new Date().toLocaleTimeString());

      if (isManual) {
        addLog("Fetch", `Manual refresh: Fetched image with header SEQ #${seqNum} (${blob.size} bytes)`, "info");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error fetching latest image";
      setAutoPollError(msg);
    }
  }, [followLatest, loadFrameById]);

  // Poll every 2 seconds
  useEffect(() => {
    fetchLatestImage();
    if (!isPolling) return;

    const interval = setInterval(() => {
      fetchLatestImage();
    }, 2000);

    return () => clearInterval(interval);
  }, [fetchLatestImage, isPolling]);

  // Load image into canvas whenever imageBlobUrl changes
  useEffect(() => {
    if (!imageBlobUrl) return;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = imageBlobUrl;
    img.onload = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = IMAGE_WIDTH;
        canvas.height = IMAGE_HEIGHT;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx?.drawImage(img, 0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
      }
    };
  }, [imageBlobUrl]);

  // Handle manual file upload (for testing JPEG destruction or tampering)
  const handleTestUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const src = event.target?.result as string;
      setSelectedFrameId(null);
      selectedFrameIdRef.current = null;
      setFollowLatest(false);
      setImageBlobUrl(src);
      setCurrentSeqHeader(null); // manual upload
      addLog("Custom Image", `Loaded local test image: ${file.name} (${file.type}, ${file.size} bytes)`, "warning");
    };
    reader.readAsDataURL(file);
  };

  // Main Decrypt Pipeline
  const handleDecrypt = async () => {
    setIsDecrypting(true);
    setDecryptionError(null);
    setDecodedData(null);
    setLogs([]); // clean slate for this decryption attempt

    try {
      addLog("Step 1", "Starting decryption & extraction pipeline", "info");

      // 1. Read pixels from canvas
      const canvas = canvasRef.current;
      if (!canvas) throw new Error("No image loaded in canvas to decrypt.");

      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Could not acquire 2D canvas context.");

      const imageData = ctx.getImageData(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
      addLog("Canvas", `Loaded 320x240 frame pixels (${imageData.data.length} bytes)`, "info");

      // 2. Derive key from secret key
      if (!secretKey) {
        throw new Error("Shared secret key is empty.");
      }
      const { cryptoKey, rawKey } = await deriveKey(secretKey);
      addLog("Key Derivation", `Derived 128-bit AES Key via PBKDF2 (SHA-256, 100k iters)`, "crypto");

      // 3. Extract nonce and payload using Adaptive LSB Extract
      addLog("Adaptive Extract", "Extracting 8-byte nonce and 2-byte length from row y=0 (x=0..79)...", "info");

      let extracted: { nonce: Uint8Array; payload: Uint8Array };
      try {
        extracted = await adaptiveExtract(imageData, rawKey);
      } catch {
        // Any failure in extraction maps to CRC mismatch / altered image
        throw new Error("Decryption failed: CRC mismatch");
      }

      const nonceHex = Array.from(extracted.nonce).map((b) => b.toString(16).padStart(2, "0")).join("");
      addLog("Header", `Extracted Nonce: 0x${nonceHex}, Payload size: ${extracted.payload.length} bytes`, "crypto");

      // 4. Reverse XOR Layer: SHA-256(rawKey || nonce || counter)
      const reversedXor = await xorMask(rawKey, extracted.nonce, extracted.payload);
      addLog("XOR Layer", `Reversed PRF XOR mask stream: ${toHex(reversedXor)}`, "crypto");

      // 5. AES-128-GCM Authenticated Decryption
      let decryptedBytes: Uint8Array;
      try {
        decryptedBytes = await aesGcm(cryptoKey, extracted.nonce, reversedXor, true);
        addLog("AES-128-GCM", `Authenticated & decrypted packet: ${toHex(decryptedBytes)}`, "crypto");
      } catch {
        throw new Error("Decryption failed: CRC mismatch");
      }

      // 6. Verify Packet MAGIC (0xA55A), CRC-16, and Structure
      let packetParsed: { seq: number; dataStr: string };
      try {
        packetParsed = parsePacket(decryptedBytes);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Decryption failed: CRC mismatch";
        throw new Error(msg);
      }

      addLog(
        "Packet Verification",
        `MAGIC 0xA55A verified! CRC-16 matched! Extracted SEQ: #${packetParsed.seq}, DATA: "${packetParsed.dataStr}"`,
        "success"
      );

      // 7. Verify Replay Prevention:
      // Reject if this exact frame ID was already decrypted, or (for manual/non-history) if SEQ <= lastAcceptedSeq
      if (selectedFrameId) {
        if (acceptedFrameIds.includes(selectedFrameId)) {
          const replayMsg = `Replay Attack Rejected: Frame SEQ #${packetParsed.seq} has already been decrypted.`;
          addLog("Replay Guard", replayMsg, "error");
          setDecryptionError(replayMsg);
          return;
        }
      } else if (lastAcceptedSeq !== -1 && packetParsed.seq <= lastAcceptedSeq) {
        const replayMsg = `Replay Attack Rejected: Packet SEQ #${packetParsed.seq} is not greater than last accepted SEQ #${lastAcceptedSeq}.`;
        addLog("Replay Guard", replayMsg, "error");
        setDecryptionError(replayMsg);
        return;
      }

      // 8. Parse MPU-6050 sensor readings: "AX=0.02,AY=-0.01,AZ=1.00,M=1"
      const parts = packetParsed.dataStr.split(",");
      let ax: number | null = null;
      let ay: number | null = null;
      let az: number | null = null;
      let motion: number | null = null;

      for (const part of parts) {
        const [k, v] = part.split("=");
        if (k === "AX") ax = parseFloat(v);
        if (k === "AY") ay = parseFloat(v);
        if (k === "AZ") az = parseFloat(v);
        if (k === "M") motion = parseInt(v, 10);
      }

      if (
        ax === null || ay === null || az === null || motion === null ||
        isNaN(ax) || isNaN(ay) || isNaN(az) || isNaN(motion)
      ) {
        throw new Error("Decryption failed: CRC mismatch");
      }

      // Update state: Accept sequence & reveal data
      const nextSeq = Math.max(lastAcceptedSeq, packetParsed.seq);
      setLastAcceptedSeq(nextSeq);
      localStorage.setItem("smartstego_last_seq", String(nextSeq));
      if (selectedFrameId) {
        setAcceptedFrameIds((prev) => {
          const updated = prev.includes(selectedFrameId) ? prev : [...prev, selectedFrameId];
          localStorage.setItem("smartstego_accepted_ids", JSON.stringify(updated.slice(-100)));
          return updated;
        });
      }
      setDecodedData({
        sequence: packetParsed.seq,
        ax,
        ay,
        az,
        motion,
        rawString: packetParsed.dataStr,
      });

      addLog("Telemetry Ready", `MPU-6050 decoded: AX=${ax}g, AY=${ay}g, AZ=${az}g, Motion=${motion}`, "success");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Decryption failed: CRC mismatch";
      // Strict requirement: "If the key is wrong or the image was altered, show 'Decryption failed: CRC mismatch' and display nothing else."
      const cleanMsg = msg.includes("Replay") ? msg : "Decryption failed: CRC mismatch";
      setDecryptionError(cleanMsg);
      setDecodedData(null);
      addLog("Decryption Error", cleanMsg, "error");
    } finally {
      setIsDecrypting(false);
    }
  };

  const resetReplayGuard = () => {
    setLastAcceptedSeq(-1);
    setAcceptedFrameIds([]);
    localStorage.removeItem("smartstego_last_seq");
    localStorage.removeItem("smartstego_accepted_ids");
    addLog("Replay Guard", "Reset replay guard (all received frames can be decrypted again)", "info");
  };

  const clearHistory = async () => {
    try {
      const res = await fetch("/api/history", { method: "DELETE" });
      if (res.ok) {
        setHistoryItems([]);
        setSelectedFrameId(null);
        selectedFrameIdRef.current = null;
        setAcceptedFrameIds([]);
        localStorage.removeItem("smartstego_accepted_ids");
        addLog("History", "Cleared all saved stego frames from server", "info");
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              RECEIVER NODE
            </span>
            <span className="text-xs text-slate-400 font-mono">
              Last Accepted SEQ: {lastAcceptedSeq === -1 ? "None" : `#${lastAcceptedSeq}`}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white mt-1.5 tracking-tight">
            Receiver: Steganography Decryption & Sensor Monitor
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Zero-knowledge image receiver. Extracts adaptive LSB telemetry, validates CRC-16, and decrypts with AES-128-CTR.
          </p>
        </div>

        {/* Polling Indicator Pill */}
        <div className="flex items-center gap-3">
          <div className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-2.5 text-xs">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isPolling ? "bg-emerald-500 animate-pulse" : "bg-slate-600"
              }`}
            ></span>
            <span className="text-slate-300">
              {isPolling ? "Auto-Polling /api/latest (2s)" : "Polling Paused"}
            </span>
            {lastFetchTime && (
              <span className="text-slate-500 font-mono text-[10px]">({lastFetchTime})</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => fetchLatestImage(true)}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition active:scale-95"
            title="Manual Refresh"
          >
            <RefreshCw className="w-4 h-4 text-cyan-400" />
          </button>
        </div>
      </div>

      {/* Two-Card Responsive Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* CARD 1: Stego Image Receiver, Secret Key & Decrypt Action */}
        <div className="lg:col-span-5 space-y-6">
          <div className="glass-panel rounded-2xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
                  1
                </div>
                <h2 className="text-lg font-bold text-white tracking-tight">Received Stego Image</h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 font-mono">
                  {currentSeqHeader !== null ? `Header SEQ: #${currentSeqHeader}` : "No SEQ"}
                </span>
              </div>
            </div>

            {/* Stego Canvas / Display */}
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-800 aspect-[4/3] flex items-center justify-center">
                {imageBlobUrl ? (
                  <canvas
                    ref={canvasRef}
                    width={IMAGE_WIDTH}
                    height={IMAGE_HEIGHT}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center p-6 space-y-2">
                    <ImageIcon className="w-10 h-10 text-slate-700 mx-auto" />
                    <p className="text-xs text-slate-400">Waiting for stego image from server...</p>
                    <p className="text-[11px] text-slate-500">Go to /sender to capture and send a frame.</p>
                  </div>
                )}

                {/* Status Overlay Badge */}
                {currentSeqHeader !== null && (
                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-700/80 text-[10px] font-mono text-cyan-300">
                    Received Header SEQ: #{currentSeqHeader}
                  </div>
                )}
              </div>

              {autoPollError && (
                <div className="text-xs text-amber-400/90 bg-amber-950/40 border border-amber-800/50 p-2.5 rounded-lg flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{autoPollError}</span>
                </div>
              )}

              {/* Upload custom/tampered image for testing (JPEG test, wrong key test) */}
              <div className="flex items-center gap-2">
                <label className="flex-1 cursor-pointer flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition">
                  <Upload className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Load Custom/JPEG File (Test Tampering)</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleTestUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Received Stego Frames Queue (History) */}
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                    <Clock className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Received Frames ({historyItems.length})</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-cyan-300">
                      <input
                        type="checkbox"
                        checked={followLatest}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFollowLatest(checked);
                          if (checked && historyItems.length > 0) {
                            loadFrameById(historyItems[0].id, false);
                          }
                        }}
                        className="rounded border-slate-700 bg-slate-950 text-cyan-500 focus:ring-cyan-500"
                      />
                      <span>Auto-Load Latest</span>
                    </label>
                    {historyItems.length > 0 && (
                      <button
                        type="button"
                        onClick={clearHistory}
                        className="text-[11px] text-rose-400 hover:text-rose-300 underline underline-offset-2"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                  {historyItems.length === 0 ? (
                    <div className="text-[11px] text-slate-500 italic py-2 text-center">
                      No frames received yet. Incoming transmissions will appear here.
                    </div>
                  ) : (
                    historyItems.map((item, idx) => {
                      const isSelected = selectedFrameId === item.id;
                      const isDecrypted = acceptedFrameIds.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => loadFrameById(item.id, true)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs flex items-center justify-between transition ${
                            isSelected
                              ? "bg-cyan-500/15 border-cyan-500/50 text-white"
                              : "bg-slate-950/60 border-slate-800/80 text-slate-300 hover:bg-slate-800/70"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold text-cyan-400 shrink-0">
                              #{item.seq}
                            </span>
                            <span className="text-[11px] text-slate-400 truncate">
                              {new Date(item.timestamp).toLocaleTimeString()}
                            </span>
                            {idx === 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                                LATEST
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {isDecrypted && (
                              <span className="text-[10px] font-semibold text-emerald-400">
                                Decrypted
                              </span>
                            )}
                            <span className="text-[10px] font-mono text-slate-500">
                              {Math.round(item.size / 1024)} KB
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Shared Secret Key Input */}
            <div className="space-y-2 pt-2">
              <label className="flex items-center justify-between text-xs font-semibold text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5 text-cyan-400" />
                  Shared Secret Key
                </span>
                <span className="text-[10px] text-slate-500 font-mono">Must match sender</span>
              </label>
              <div className="relative">
                <input
                  type={showKey ? "text" : "password"}
                  value={secretKey}
                  onChange={(e) => setSecretKey(e.target.value)}
                  placeholder="Enter shared secret key..."
                  className="w-full glass-input rounded-xl px-3.5 py-2.5 text-sm font-mono pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Replay guard reset button */}
            <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
              <span>Replay Guard: Last accepted SEQ #{lastAcceptedSeq}</span>
              <button
                type="button"
                onClick={resetReplayGuard}
                className="text-[11px] text-cyan-400 hover:text-cyan-300 underline underline-offset-2"
              >
                Reset Replay Guard
              </button>
            </div>

            {/* DECRYPT BUTTON */}
            <div>
              <button
                type="button"
                onClick={handleDecrypt}
                disabled={isDecrypting || !imageBlobUrl}
                className="w-full py-3.5 px-4 rounded-xl font-bold text-sm tracking-wide bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-600 hover:from-emerald-400 hover:to-cyan-500 text-white shadow-lg shadow-emerald-500/25 active:scale-[0.99] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isDecrypting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>Extracting & Decrypting Stego Frame...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-4 h-4" />
                    <span>Decrypt Stego Image</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* CARD 2: Decoded Telemetry Cards & Execution Trace */}
        <div className="lg:col-span-7 space-y-6">
          <div className="glass-panel rounded-2xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/20 text-cyan-400 flex items-center justify-center font-bold">
                  2
                </div>
                <h2 className="text-lg font-bold text-white tracking-tight">Decrypted Telemetry & Verification</h2>
              </div>
              <div className="flex items-center gap-2">
                {decodedData ? (
                  <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <CheckCircle className="w-3.5 h-3.5" />
                    Verified SEQ #{decodedData.sequence}
                  </span>
                ) : (
                  <span className="text-xs text-slate-500 font-mono">Protected / No Plaintext</span>
                )}
              </div>
            </div>

            {/* Decryption Error Banner */}
            {decryptionError && (
              <div className="p-4 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 space-y-1">
                <div className="flex items-center gap-2 font-bold text-sm text-rose-300">
                  <AlertOctagon className="w-5 h-5 text-rose-400" />
                  <span>{decryptionError}</span>
                </div>
                <p className="text-xs text-rose-300/80 pl-7">
                  The stego payload could not be verified. Common causes: incorrect shared key, altered pixels (e.g. lossy JPEG compression), or duplicate sequence number.
                </p>
              </div>
            )}

            {/* Telemetry Cards: STRICT REQUIREMENT: No sensor data may be shown before button clicked or if failed */}
            {decodedData ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {/* Motion Status Card */}
                  <div
                    className={`p-4 rounded-xl bg-gradient-to-b border space-y-2 ${
                      decodedData.motion === 1
                        ? "from-rose-500/20 to-transparent border-rose-500/50"
                        : "from-emerald-500/10 to-transparent border-emerald-500/30"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-medium ${
                          decodedData.motion === 1 ? "text-rose-300" : "text-emerald-300"
                        }`}
                      >
                        Motion
                      </span>
                      <Move
                        className={`w-4 h-4 ${
                          decodedData.motion === 1 ? "text-rose-400 animate-pulse" : "text-emerald-400"
                        }`}
                      />
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span
                        className={`text-xl font-extrabold font-mono ${
                          decodedData.motion === 1 ? "text-rose-300" : "text-white"
                        }`}
                      >
                        {decodedData.motion === 1 ? "DETECTED" : "IDLE"}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {decodedData.motion === 1 ? "Movement Alert (M=1)" : "Stable (M=0)"}
                    </div>
                  </div>

                  {/* Accel X Card */}
                  <div className="p-4 rounded-xl bg-gradient-to-b from-cyan-500/10 to-transparent border border-cyan-500/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-cyan-300">Accel X</span>
                      <Compass className="w-4 h-4 text-cyan-400" />
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-extrabold font-mono text-white">
                        {decodedData.ax.toFixed(2)}
                      </span>
                      <span className="text-xs font-semibold text-cyan-400">g</span>
                    </div>
                    <div className="text-[10px] text-slate-400">X-Axis Force</div>
                  </div>

                  {/* Accel Y Card */}
                  <div className="p-4 rounded-xl bg-gradient-to-b from-sky-500/10 to-transparent border border-sky-500/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-sky-300">Accel Y</span>
                      <Compass className="w-4 h-4 text-sky-400" />
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-extrabold font-mono text-white">
                        {decodedData.ay.toFixed(2)}
                      </span>
                      <span className="text-xs font-semibold text-sky-400">g</span>
                    </div>
                    <div className="text-[10px] text-slate-400">Y-Axis Force</div>
                  </div>

                  {/* Accel Z Card */}
                  <div className="p-4 rounded-xl bg-gradient-to-b from-indigo-500/10 to-transparent border border-indigo-500/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-indigo-300">Accel Z</span>
                      <Compass className="w-4 h-4 text-indigo-400" />
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-extrabold font-mono text-white">
                        {decodedData.az.toFixed(2)}
                      </span>
                      <span className="text-xs font-semibold text-indigo-400">g</span>
                    </div>
                    <div className="text-[10px] text-slate-400">Z-Axis Gravity</div>
                  </div>
                </div>

                {/* Packet Raw Data readout */}
                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs font-mono flex items-center justify-between">
                  <span className="text-slate-400">Payload Plaintext:</span>
                  <span className="text-emerald-400 font-bold">&quot;{decodedData.rawString}&quot;</span>
                  <span className="text-cyan-400">Seq #{decodedData.sequence}</span>
                </div>
              </div>
            ) : (
              <div className="p-8 rounded-xl bg-slate-900/40 border border-dashed border-slate-800 text-center space-y-2">
                <ShieldCheck className="w-10 h-10 text-slate-700 mx-auto" />
                <h3 className="text-sm font-bold text-slate-400">Telemetry Encrypted & Hidden</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Sensor data is securely embedded inside the image carrier. Click &ldquo;Decrypt Stego Image&rdquo; to execute AES-128-CTR and extract the readings.
                </p>
              </div>
            )}

            {/* Step-by-Step Execution Terminal Log */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 text-slate-300 font-semibold">
                  <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Decryption Trace & Integrity Checks</span>
                </div>
                <span className="text-[10px] text-slate-500 font-mono">
                  {logs.length} operations recorded
                </span>
              </div>

              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 h-64 overflow-y-auto font-mono text-xs space-y-2">
                {logs.length === 0 ? (
                  <div className="text-slate-600 italic py-8 text-center">
                    Click &ldquo;Decrypt Stego Image&rdquo; to view extraction trace, CRC verification, and decrypted sensor bytes.
                  </div>
                ) : (
                  logs.map((log, index) => (
                    <div
                      key={index}
                      className={`flex items-start gap-2 text-[11px] leading-relaxed ${
                        log.type === "success"
                          ? "text-emerald-400"
                          : log.type === "crypto"
                          ? "text-cyan-300"
                          : log.type === "warning"
                          ? "text-amber-300"
                          : log.type === "error"
                          ? "text-rose-400 font-bold"
                          : "text-slate-300"
                      }`}
                    >
                      <span className="text-slate-600 shrink-0 select-none">[{log.timestamp}]</span>
                      <span className="font-bold text-slate-400 shrink-0 uppercase tracking-wider text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800">
                        {log.step}
                      </span>
                      <span className="break-all">{log.detail}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
