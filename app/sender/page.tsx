"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Move,
  Compass,
  Wifi,
  Zap,
  Key,
  Camera,
  Upload,
  Send,
  Dices,
  Eye,
  EyeOff,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Terminal,
} from "lucide-react";
import {
  buildPacket,
  deriveKey,
  aesGcm,
  xorMask,
  adaptiveEmbed,
  calculateCapacity,
  psnr,
  IMAGE_WIDTH,
  IMAGE_HEIGHT,
} from "@/lib/stego";

interface LogEntry {
  timestamp: string;
  step: string;
  detail: string;
  type?: "info" | "success" | "warning" | "crypto";
}

const AUTO_SEND_INTERVAL_SEC = 120; // 2 minutes

export default function SenderPage() {
  // MPU-6050 Sensor states
  const [ax, setAx] = useState<number>(0.02);
  const [ay, setAy] = useState<number>(-0.01);
  const [az, setAz] = useState<number>(1.00);
  const [motion, setMotion] = useState<0 | 1>(0);
  const [liveSensorEnabled, setLiveSensorEnabled] = useState<boolean>(true);
  const [autoSendOnMotion, setAutoSendOnMotion] = useState<boolean>(false);
  const [nextAutoSendIn, setNextAutoSendIn] = useState<number>(AUTO_SEND_INTERVAL_SEC);
  const [sensorConnected, setSensorConnected] = useState<boolean>(false);
  const [sensorDeviceId, setSensorDeviceId] = useState<string>("ESP-12E-MPU6050");
  const [lastSensorTime, setLastSensorTime] = useState<string | null>(null);

  const [secretKey, setSecretKey] = useState<string>("");
  const [showKey, setShowKey] = useState<boolean>(false);
  const [sequenceNumber, setSequenceNumber] = useState<number>(1);

  // Webcam & Image capture state
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadedImageSrc, setUploadedImageSrc] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: "idle" | "working" | "success" | "error" }>({
    text: "System ready. Ready to capture & hide sensor data.",
    type: "idle",
  });

  // Metrics
  const [metrics, setMetrics] = useState<{
    psnr: number | null;
    bitsEmbedded: number | null;
    capacity: number | null;
    nonceHex: string | null;
    blocksUsed: number | null;
  }>({
    psnr: null,
    bitsEmbedded: null,
    capacity: null,
    nonceHex: null,
    blocksUsed: null,
  });

  // Logs
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // Refs
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const coverCanvasRef = useRef<HTMLCanvasElement>(null);
  const stegoCanvasRef = useRef<HTMLCanvasElement>(null);
  const processingCanvasRef = useRef<HTMLCanvasElement>(null);
  const isProcessingRef = useRef<boolean>(false);
  const lastAutoSentTsRef = useRef<number>(0);
  const lastPeriodicSendRef = useRef<number>(0);
  const sequenceRef = useRef<number>(1);

  useEffect(() => {
    const savedSeq = localStorage.getItem("smartstego_sender_seq");
    if (savedSeq) {
      const parsed = parseInt(savedSeq, 10);
      if (!isNaN(parsed) && parsed > 0) {
        sequenceRef.current = parsed;
        setSequenceNumber(parsed);
      }
    }
  }, []);

  useEffect(() => {
    sequenceRef.current = sequenceNumber;
    localStorage.setItem("smartstego_sender_seq", String(sequenceNumber));
  }, [sequenceNumber]);

  // Helper to append log
  const addLog = (step: string, detail: string, type: "info" | "success" | "warning" | "crypto" = "info") => {
    const time = new Date().toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setLogs((prev) => [...prev, { timestamp: time, step, detail, type }]);
  };

  // Initialize camera
  const startCamera = useCallback(async () => {
    try {
      setCameraError(null);
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((track) => track.stop());
          mediaStreamRef.current = null;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
          audio: false,
        });
        mediaStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
        addLog("Webcam", "Connected to webcam stream (getUserMedia)", "info");
      } else {
        throw new Error("getUserMedia not supported in this environment");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Camera access denied or unavailable";
      setCameraError(msg);
      setCameraActive(false);
      addLog("Webcam Error", `${msg}. Fallback to PNG file upload enabled.`, "warning");
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    addLog("Webcam", "Webcam stream stopped", "info");
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!active) return;
      await startCamera();
      if (!active && mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
    };
    init();
    return () => {
      active = false;
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
    };
  }, [startCamera]);

  // Ensure stream stays attached to <video> whenever cameraActive toggles
  useEffect(() => {
    if (cameraActive && videoRef.current && mediaStreamRef.current) {
      if (videoRef.current.srcObject !== mediaStreamRef.current) {
        videoRef.current.srcObject = mediaStreamRef.current;
      }
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  // Handle uploaded PNG image
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.includes("png")) {
      setStatusMessage({ text: "Please select a valid PNG image.", type: "error" });
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const src = event.target?.result as string;
      setUploadedImageSrc(src);
      addLog("Image Upload", `Loaded PNG image: ${file.name} (${file.size} bytes)`, "info");
      setStatusMessage({ text: `Loaded fallback PNG image: ${file.name}`, type: "idle" });
    };
    reader.readAsDataURL(file);
  };

  // Randomize MPU-6050 sensor telemetry
  const randomizeSensors = () => {
    const newAx = Math.round(((Math.random() - 0.5) * 2.4) * 100) / 100;
    const newAy = Math.round(((Math.random() - 0.5) * 2.4) * 100) / 100;
    const newAz = Math.round((0.8 + (Math.random() - 0.5) * 0.8) * 100) / 100;
    const newMotion: 0 | 1 = Math.abs(newAx) > 0.35 || Math.abs(newAy) > 0.35 ? 1 : 0;
    setAx(newAx);
    setAy(newAy);
    setAz(newAz);
    setMotion(newMotion);
    addLog("Telemetry", `Simulated MPU-6050: AX=${newAx}g, AY=${newAy}g, AZ=${newAz}g, Motion=${newMotion}`, "info");
  };

  // Convert buffer to hex string for clean logging
  const toHex = (buf: Uint8Array, maxBytes: number = 16) => {
    const hex = Array.from(buf.subarray(0, maxBytes))
      .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
      .join(" ");
    return buf.length > maxBytes ? `${hex} ... (${buf.length} bytes)` : hex;
  };

  // Main Steganography Pipeline
  const handleCaptureHideAndSend = useCallback(async (override?: { ax: number; ay: number; az: number; motion: 0 | 1 }) => {
    if (isProcessingRef.current) return;
    if (!secretKey) {
      setStatusMessage({ text: "Error: Shared Secret Key is required.", type: "error" });
      return;
    }

    const curAx = override ? override.ax : ax;
    const curAy = override ? override.ay : ay;
    const curAz = override ? override.az : az;
    const curMotion = override ? override.motion : motion;
    const activeSeq = sequenceRef.current;

    isProcessingRef.current = true;
    setIsProcessing(true);
    setStatusMessage({ text: "Processing: Capturing frame & executing cryptographic pipeline...", type: "working" });
    setLogs([]); // fresh log for this transmission

    try {
      addLog("Step 1", `Starting transmission sequence #${activeSeq}`, "info");

      // 1. Capture cover frame to 320x240 grayscale
      const canvas = processingCanvasRef.current || document.createElement("canvas");
      canvas.width = IMAGE_WIDTH;
      canvas.height = IMAGE_HEIGHT;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Could not acquire 2D canvas context");

      if (cameraActive && videoRef.current && videoRef.current.readyState >= 2) {
        ctx.drawImage(videoRef.current, 0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
        addLog("Capture", "Captured live 320x240 frame from webcam", "info");
      } else if (uploadedImageSrc) {
        const img = new Image();
        img.src = uploadedImageSrc;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });
        ctx.drawImage(img, 0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
        addLog("Capture", "Loaded 320x240 frame from uploaded PNG", "info");
      } else {
        // Fallback synthetic sensor test frame (gradient + noise pattern)
        const grad = ctx.createLinearGradient(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
        grad.addColorStop(0, "#2c3e50");
        grad.addColorStop(1, "#3498db");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
        ctx.fillStyle = "#ffffff";
        ctx.font = "16px monospace";
        ctx.fillText("SmartStego Synthetic Test Pattern", 20, 120);
        addLog("Capture", "Generated 320x240 synthetic test pattern (no camera/image)", "warning");
      }

      // Grayscale conversion
      const frameData = ctx.getImageData(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
      const d = frameData.data;
      for (let i = 0; i < d.length; i += 4) {
        // ITU-R BT.601 luma formula
        const gray = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        d[i] = gray;
        d[i + 1] = gray;
        d[i + 2] = gray;
        d[i + 3] = 255;
      }
      ctx.putImageData(frameData, 0, 0);

      // Save Cover image in memory & render to cover canvas
      const coverImageData = new ImageData(
        new Uint8ClampedArray(frameData.data),
        IMAGE_WIDTH,
        IMAGE_HEIGHT
      );
      if (coverCanvasRef.current) {
        const coverCtx = coverCanvasRef.current.getContext("2d");
        coverCtx?.putImageData(coverImageData, 0, 0);
      }
      addLog("Grayscale", "Converted cover frame to standard 8-bit grayscale (R=G=B, A=255)", "info");

      // 2. Build Packet (MPU-6050 3-Axis Accel + Motion Flag)
      const dataStr = `AX=${curAx.toFixed(2)},AY=${curAy.toFixed(2)},AZ=${curAz.toFixed(2)},M=${curMotion}`;
      const packet = buildPacket(activeSeq, dataStr);
      addLog(
        "Packet",
        `Built payload packet: [MAGIC: 0xA55A] [SEQ: ${activeSeq}] [LEN: ${dataStr.length}] [DATA: "${dataStr}"] [CRC16: 0x${toHex(packet.subarray(packet.length - 2))}] (Total: ${packet.length} bytes)`,
        "crypto"
      );

      // 3. Derive Key & 12-byte IV/Nonce
      const { cryptoKey, rawKey } = await deriveKey(secretKey);
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const nonceHex = Array.from(nonce).map((b) => b.toString(16).padStart(2, "0")).join("");
      addLog("Key Derivation", `Derived 128-bit AES-GCM Key via PBKDF2 (SHA-256, 100k iters). IV: 0x${nonceHex}`, "crypto");

      // 4. AES-128-GCM Authenticated Encryption
      const ciphertext = await aesGcm(cryptoKey, nonce, packet, false);
      addLog(
        "AES-128-GCM",
        `Encrypted & authenticated packet (16B GCM auth tag appended): ${toHex(ciphertext)}`,
        "crypto"
      );

      // 5. XOR Layer
      const xorProtected = await xorMask(rawKey, nonce, ciphertext);
      addLog(
        "XOR Layer",
        `Applied PRF XOR mask stream SHA-256(Key || Nonce || Counter): ${toHex(xorProtected)}`,
        "crypto"
      );

      // 6. Adaptive LSB Steganography Embedding
      const capacityInfo = calculateCapacity(coverImageData);
      addLog(
        "Adaptive Map",
        `Texture variance threshold T=25: High-texture blocks=${capacityInfo.highTextureBlocks} (2 bpp), Smooth blocks=${capacityInfo.smoothBlocks} (1 bpp). Total capacity: ${capacityInfo.totalBits} bits`,
        "info"
      );

      const embedResult = await adaptiveEmbed(
        coverImageData,
        nonce,
        xorProtected,
        rawKey
      );

      // Render Stego image to stego canvas
      if (stegoCanvasRef.current) {
        const stegoCtx = stegoCanvasRef.current.getContext("2d");
        stegoCtx?.putImageData(embedResult.modifiedImageData, 0, 0);
      }

      // 7. PSNR Calculation
      const psnrVal = psnr(coverImageData, embedResult.modifiedImageData);
      addLog(
        "Stego Complete",
        `Embedded ${embedResult.bitsEmbedded} bits across ${embedResult.blocksUsed} blocks. Image PSNR: ${psnrVal} dB`,
        "success"
      );

      setMetrics({
        psnr: psnrVal,
        bitsEmbedded: embedResult.bitsEmbedded,
        capacity: embedResult.totalCapacity,
        nonceHex: nonceHex,
        blocksUsed: embedResult.blocksUsed,
      });

      // 8. Export stego PNG blob & POST to /api/send
      const stegoCanvas = stegoCanvasRef.current;
      if (!stegoCanvas) throw new Error("Stego canvas not available");

      const blob = await new Promise<Blob | null>((resolve) =>
        stegoCanvas.toBlob(resolve, "image/png")
      );

      if (!blob) throw new Error("Failed to export stego image as PNG blob");

      addLog("Transmission", `Exported lossless stego PNG (${blob.size} bytes). Uploading to /api/send...`, "info");

      const response = await fetch("/api/send", {
        method: "POST",
        headers: {
          "Content-Type": "image/png",
          "x-sequence-number": activeSeq.toString(),
        },
        body: blob,
      });

      if (!response.ok) {
        const errJson = await response.json();
        throw new Error(errJson.error || `HTTP ${response.status}`);
      }

      const resData = await response.json();
      addLog(
        "Server ACK",
        `Successfully delivered stego frame to /api/send (Seq #${resData.seq}, Saved ${resData.size} bytes to uploads/latest.png)`,
        "success"
      );

      setStatusMessage({
        text: `Transmission #${activeSeq} complete! Stego frame active on server. PSNR: ${psnrVal} dB`,
        type: "success",
      });

      // Increment sequence number for next send
      sequenceRef.current = activeSeq + 1;
      setSequenceNumber((prev) => prev + 1);
      lastPeriodicSendRef.current = Date.now();
      setNextAutoSendIn(AUTO_SEND_INTERVAL_SEC);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error executing steganography pipeline";
      addLog("Pipeline Error", msg, "warning");
      setStatusMessage({ text: `Failed: ${msg}`, type: "error" });
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  }, [ax, ay, az, motion, secretKey, cameraActive, uploadedImageSrc]);

  // Poll /api/sensor for live ESP-12E + MPU-6050 readings
  useEffect(() => {
    if (!liveSensorEnabled) return;

    const pollSensor = async () => {
      try {
        const res = await fetch(`/api/sensor?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!data.available) {
          setSensorConnected(false);
          return;
        }

        const isFresh = Date.now() - Number(data.timestamp) < 5000;
        setSensorConnected(isFresh);
        if (data.deviceId) setSensorDeviceId(data.deviceId);
        setLastSensorTime(new Date(data.timestamp).toLocaleTimeString());

        const newAx = Number(data.ax);
        const newAy = Number(data.ay);
        const newAz = Number(data.az);
        const newMotion: 0 | 1 = Number(data.motion) === 1 ? 1 : 0;

        setAx(newAx);
        setAy(newAy);
        setAz(newAz);
        setMotion(newMotion);

        if (
          autoSendOnMotion &&
          newMotion === 1 &&
          Number(data.timestamp) > lastAutoSentTsRef.current &&
          Date.now() - lastAutoSentTsRef.current > 5000 &&
          !isProcessingRef.current
        ) {
          lastAutoSentTsRef.current = Number(data.timestamp);
          handleCaptureHideAndSend({ ax: newAx, ay: newAy, az: newAz, motion: newMotion });
        }
      } catch {
        setSensorConnected(false);
      }
    };

    pollSensor();
    const interval = setInterval(pollSensor, 1000);
    return () => clearInterval(interval);
  }, [liveSensorEnabled, autoSendOnMotion, handleCaptureHideAndSend]);

  // Periodic Auto-Capture & Send every 2 minutes when Auto-Send is enabled
  useEffect(() => {
    if (!autoSendOnMotion) {
      setNextAutoSendIn(AUTO_SEND_INTERVAL_SEC);
      return;
    }

    if (lastPeriodicSendRef.current === 0) {
      lastPeriodicSendRef.current = Date.now();
    }

    const timer = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - lastPeriodicSendRef.current) / 1000);
      const remaining = Math.max(0, AUTO_SEND_INTERVAL_SEC - elapsedSec);
      setNextAutoSendIn(remaining);

      if (remaining === 0 && !isProcessingRef.current) {
        lastPeriodicSendRef.current = Date.now();
        setNextAutoSendIn(AUTO_SEND_INTERVAL_SEC);
        handleCaptureHideAndSend();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [autoSendOnMotion, handleCaptureHideAndSend]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#BAE6FD]">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold uppercase tracking-wider bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD]">
              Transmitter Node
            </span>
            <span className="text-xs text-slate-500 font-mono">SEQ: #{sequenceNumber}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0C1A2A] mt-1.5 tracking-tight">
            Sender Console &amp; Adaptive Embedding
          </h1>
          <p className="text-slate-600 text-sm mt-1">
            Capture webcam frames, encrypt MPU-6050 telemetry with AES-128-GCM + PRF XOR, and embed via Adaptive LSB.
          </p>
        </div>

        {/* Status notification banner */}
        <div
          className={`px-4 py-2.5 rounded-xl border flex items-center gap-3 text-xs sm:text-sm max-w-md font-medium ${
            statusMessage.type === "success"
              ? "bg-teal-50 border-teal-200 text-teal-800"
              : statusMessage.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : statusMessage.type === "working"
              ? "bg-[#E0F2FE] border-[#7DD3FC] text-[#0284C7]"
              : "bg-white border-[#BAE6FD] text-slate-700"
          }`}
        >
          {statusMessage.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
          ) : statusMessage.type === "error" ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          ) : (
            <Activity className={`w-4 h-4 text-[#0284C7] shrink-0 ${statusMessage.type === "working" ? "animate-spin" : ""}`} />
          )}
          <span className="truncate">{statusMessage.text}</span>
        </div>
      </div>

      {/* Two-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* CARD 1: Sensor Inputs, Camera Preview & Cryptographic Controls */}
        <div className="lg:col-span-5 space-y-6">
          <div className="glass-panel rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#E0F2FE] pb-3.5">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD] flex items-center justify-center text-xs font-bold font-mono">
                  01
                </span>
                <h2 className="text-base font-bold text-[#0C1A2A] tracking-tight">Sensor Telemetry &amp; Key</h2>
              </div>
              <button
                type="button"
                onClick={randomizeSensors}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F0F9FF] hover:bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD] transition active:scale-95"
              >
                <Dices className="w-3.5 h-3.5" />
                Simulate motion
              </button>
            </div>

            {/* ESP-12E Hardware Status & Auto-Send Controls */}
            <div className="p-3.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD] space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Wifi className={`w-3.5 h-3.5 ${sensorConnected ? "text-teal-600" : "text-slate-400"}`} />
                  <span className="font-semibold text-[#0C1A2A]">{sensorDeviceId}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono ${
                      sensorConnected
                        ? "bg-teal-100 text-teal-800 border border-teal-200"
                        : "bg-white text-slate-500 border border-[#BAE6FD]"
                    }`}
                  >
                    {sensorConnected ? "ONLINE" : "WAITING"}
                  </span>
                </div>
                {lastSensorTime && (
                  <span className="text-[10px] font-mono text-slate-500">{lastSensorTime}</span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#BAE6FD]/60 text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                  <input
                    type="checkbox"
                    checked={liveSensorEnabled}
                    onChange={(e) => setLiveSensorEnabled(e.target.checked)}
                    className="rounded border-[#BAE6FD] text-[#0284C7] focus:ring-[#7DD3FC]"
                  />
                  <span>Poll /api/sensor (1s)</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer text-[#0284C7] font-semibold">
                  <input
                    type="checkbox"
                    checked={autoSendOnMotion}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setAutoSendOnMotion(enabled);
                      if (enabled) {
                        setLiveSensorEnabled(true);
                        lastPeriodicSendRef.current = Date.now();
                        setNextAutoSendIn(AUTO_SEND_INTERVAL_SEC);
                        handleCaptureHideAndSend();
                      }
                    }}
                    className="rounded border-[#BAE6FD] text-[#0284C7] focus:ring-[#7DD3FC]"
                  />
                  <Zap className="w-3.5 h-3.5" />
                  <span>Auto-Send (2m + Motion)</span>
                </label>
              </div>

              {autoSendOnMotion && (
                <div className="flex items-center justify-between text-[11px] pt-1 text-[#0284C7] font-mono font-semibold">
                  <span>Auto-capturing cover frame + telemetry</span>
                  <span>
                    Next send: {Math.floor(nextAutoSendIn / 60)}:
                    {(nextAutoSendIn % 60).toString().padStart(2, "0")}
                  </span>
                </div>
              )}
            </div>

            {/* MPU-6050 3-Axis Accel + Motion Inputs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {/* Accel X */}
              <div className="p-2.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD] space-y-1">
                <div className="flex items-center gap-1 text-[11px] text-[#0284C7] font-semibold">
                  <Compass className="w-3 h-3" />
                  <span>AX (g)</span>
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={ax}
                  onChange={(e) => setAx(parseFloat(e.target.value) || 0)}
                  className="w-full glass-input rounded-md px-2 py-1 text-sm font-bold font-mono text-[#0C1A2A] text-center"
                />
              </div>

              {/* Accel Y */}
              <div className="p-2.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD] space-y-1">
                <div className="flex items-center gap-1 text-[11px] text-[#0284C7] font-semibold">
                  <Compass className="w-3 h-3" />
                  <span>AY (g)</span>
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={ay}
                  onChange={(e) => setAy(parseFloat(e.target.value) || 0)}
                  className="w-full glass-input rounded-md px-2 py-1 text-sm font-bold font-mono text-[#0C1A2A] text-center"
                />
              </div>

              {/* Accel Z */}
              <div className="p-2.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD] space-y-1">
                <div className="flex items-center gap-1 text-[11px] text-[#0284C7] font-semibold">
                  <Compass className="w-3 h-3" />
                  <span>AZ (g)</span>
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={az}
                  onChange={(e) => setAz(parseFloat(e.target.value) || 0)}
                  className="w-full glass-input rounded-md px-2 py-1 text-sm font-bold font-mono text-[#0C1A2A] text-center"
                />
              </div>

              {/* Motion Flag */}
              <div
                className={`p-2.5 rounded-lg border space-y-1 ${
                  motion === 1
                    ? "bg-rose-50 border-rose-200"
                    : "bg-[#F0F9FF] border-[#BAE6FD]"
                }`}
              >
                <div className="flex items-center gap-1 text-[11px] text-slate-600 font-semibold">
                  <Move className="w-3 h-3 text-[#0284C7]" />
                  <span>Motion</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMotion(motion === 1 ? 0 : 1)}
                  className={`w-full rounded-md px-2 py-1 text-xs font-bold font-mono text-center transition ${
                    motion === 1
                      ? "bg-rose-600 text-white"
                      : "bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD]"
                  }`}
                >
                  {motion === 1 ? "DETECTED" : "IDLE (0)"}
                </button>
              </div>
            </div>

            {/* Shared Secret Key */}
            <div className="space-y-1.5">
              <label className="flex items-center justify-between text-xs font-semibold text-[#0C1A2A]">
                <span className="flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5 text-[#0284C7]" />
                  Shared Secret Key (PBKDF2 SHA-256)
                </span>
                <span className="text-[10px] text-slate-500 font-mono">100,000 iterations</span>
              </label>
              <div className="relative">
                <input
                  type={showKey ? "text" : "password"}
                  value={secretKey}
                  onChange={(e) => setSecretKey(e.target.value)}
                  placeholder="Enter shared secret password..."
                  className="w-full glass-input rounded-lg px-3.5 py-2.5 text-sm font-mono pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0284C7]"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Live Camera Preview / Image Uploader */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#0C1A2A] flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-[#0284C7]" />
                  Webcam Feed (Cover Source)
                </label>
                <div className="flex items-center gap-2">
                  {cameraActive ? (
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="text-[11px] text-rose-600 hover:text-rose-700 font-semibold"
                    >
                      Turn Off
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startCamera}
                      className="text-[11px] text-[#0284C7] hover:text-[#0369A1] font-semibold"
                    >
                      Turn On
                    </button>
                  )}
                </div>
              </div>

              {/* Video container */}
              <div className="relative rounded-lg overflow-hidden bg-[#0C1A2A] border border-[#BAE6FD] aspect-[4/3] flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={cameraActive ? "w-full h-full object-cover" : "hidden"}
                />
                {!cameraActive && (uploadedImageSrc ? (
                  <img
                    src={uploadedImageSrc}
                    alt="Uploaded PNG"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center p-6 space-y-2">
                    <Camera className="w-10 h-10 text-slate-400 mx-auto" />
                    <p className="text-xs text-slate-300">
                      {cameraError ? `Camera disabled: ${cameraError}` : "Camera not active."}
                    </p>
                    <p className="text-[11px] text-slate-400">Upload a PNG cover image below.</p>
                  </div>
                ))}

                {/* Live Indicator Badge */}
                {cameraActive && (
                  <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#0C1A2A]/85 border border-white/15 text-[10px] text-white font-mono font-bold tracking-wide uppercase">
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
                    <span>LIVE WEBCAM</span>
                  </div>
                )}
              </div>

              {/* PNG Upload Fallback */}
              <div className="flex items-center gap-3">
                <label className="flex-1 cursor-pointer flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-[#F0F9FF] hover:bg-[#E0F2FE] text-[#0C1A2A] border border-[#BAE6FD] transition">
                  <Upload className="w-3.5 h-3.5 text-[#0284C7]" />
                  <span>Choose Cover PNG File</span>
                  <input
                    type="file"
                    accept="image/png"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* ACTION BUTTON */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => handleCaptureHideAndSend()}
                disabled={isProcessing}
                className="w-full py-3 px-4 rounded-lg font-bold text-sm tracking-wide bg-[#0284C7] hover:bg-[#0369A1] text-white shadow-sm active:scale-[0.99] transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isProcessing ? (
                  <>
                    <Activity className="w-4 h-4 animate-spin text-white" />
                    <span>Executing Cryptographic Stego Pipeline...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Capture, Hide and Send (Seq #{sequenceNumber})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* CARD 2: Previews, Adaptive Metrics & Step-by-Step Log */}
        <div className="lg:col-span-7 space-y-6">
          <div className="glass-panel rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#E0F2FE] pb-3.5">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#E0F2FE] text-[#0284C7] border border-[#BAE6FD] flex items-center justify-center text-xs font-bold font-mono">
                  02
                </span>
                <h2 className="text-base font-bold text-[#0C1A2A] tracking-tight">
                  Cover vs. Stego &amp; Pipeline Analytics
                </h2>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono">
                <Layers className="w-3.5 h-3.5 text-[#0284C7]" />
                <span>320&times;240 Grayscale</span>
              </div>
            </div>

            {/* Side-by-Side Image Visualizer */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Cover Image Canvas */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0C1A2A]">Cover Image (Grayscale)</span>
                  <span className="text-[10px] font-mono text-slate-500">In-Memory Only</span>
                </div>
                <div className="rounded-lg overflow-hidden bg-[#0C1A2A] border border-[#BAE6FD] aspect-[4/3] flex items-center justify-center">
                  <canvas
                    ref={coverCanvasRef}
                    width={IMAGE_WIDTH}
                    height={IMAGE_HEIGHT}
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>

              {/* Stego Image Canvas */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0284C7]">Stego Image (Transmitted)</span>
                  <span className="text-[10px] font-mono text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                    Adaptive LSB
                  </span>
                </div>
                <div className="rounded-lg overflow-hidden bg-[#0C1A2A] border border-[#7DD3FC] aspect-[4/3] flex items-center justify-center">
                  <canvas
                    ref={stegoCanvasRef}
                    width={IMAGE_WIDTH}
                    height={IMAGE_HEIGHT}
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>
            </div>

            {/* Stego Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* PSNR */}
              <div className="p-3 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
                <span className="text-[11px] text-slate-600 font-medium block">PSNR Distortion</span>
                <span className="text-lg font-bold font-mono text-[#0284C7]">
                  {metrics.psnr !== null ? `${metrics.psnr} dB` : "—"}
                </span>
                <span className="text-[10px] text-slate-500 block">(&gt; 40 dB imperceptible)</span>
              </div>

              {/* Payload Bits / Capacity */}
              <div className="p-3 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
                <span className="text-[11px] text-slate-600 font-medium block">Bits Embedded</span>
                <span className="text-lg font-bold font-mono text-[#0C1A2A]">
                  {metrics.bitsEmbedded !== null ? `${metrics.bitsEmbedded} b` : "—"}
                </span>
                <span className="text-[10px] text-slate-500 block">
                  {metrics.capacity !== null ? `of ${metrics.capacity} b` : "Max ~74,240 b"}
                </span>
              </div>

              {/* Blocks Used */}
              <div className="p-3 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
                <span className="text-[11px] text-slate-600 font-medium block">Blocks Used</span>
                <span className="text-lg font-bold font-mono text-[#0C1A2A]">
                  {metrics.blocksUsed !== null ? `${metrics.blocksUsed} / 1160` : "—"}
                </span>
                <span className="text-[10px] text-slate-500 block">8&times;8 blocks</span>
              </div>

              {/* Nonce */}
              <div className="p-3 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD]">
                <span className="text-[11px] text-slate-600 font-medium block">GCM IV (12 B)</span>
                <span className="text-xs font-bold font-mono text-[#0284C7] truncate block mt-1">
                  {metrics.nonceHex ? `0x${metrics.nonceHex.slice(0, 8)}...` : "—"}
                </span>
                <span className="text-[10px] text-slate-500 block">Stored in row y=0</span>
              </div>
            </div>

            {/* Step-by-Step Execution Terminal Log */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 text-[#0C1A2A] font-semibold">
                  <Terminal className="w-3.5 h-3.5 text-[#0284C7]" />
                  <span>Pipeline Execution Trace</span>
                </div>
                <span className="text-[10px] text-slate-500 font-mono">
                  {logs.length} operations recorded
                </span>
              </div>

              <div className="rounded-lg bg-[#0C1A2A] border border-slate-800 p-3.5 h-64 overflow-y-auto font-mono text-xs space-y-2">
                {logs.length === 0 ? (
                  <div className="text-slate-400 italic py-8 text-center">
                    Click &ldquo;Capture, Hide and Send&rdquo; to execute the pipeline and view real-time cryptographic logs.
                  </div>
                ) : (
                  logs.map((log, index) => (
                    <div
                      key={index}
                      className={`flex items-start gap-2 text-[11px] leading-relaxed ${
                        log.type === "success"
                          ? "text-emerald-300"
                          : log.type === "crypto"
                          ? "text-[#7DD3FC]"
                          : log.type === "warning"
                          ? "text-amber-300"
                          : "text-slate-200"
                      }`}
                    >
                      <span className="text-slate-500 shrink-0 select-none">[{log.timestamp}]</span>
                      <span className="font-bold text-[#E0F2FE] shrink-0 uppercase tracking-wider text-[10px] px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700">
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

      {/* Hidden processing canvas */}
      <canvas ref={processingCanvasRef} style={{ display: "none" }} />
    </div>
  );
}
