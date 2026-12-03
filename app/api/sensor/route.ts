import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

export interface SensorReading {
  available: boolean;
  ax: number;
  ay: number;
  az: number;
  gx: number;
  gy: number;
  gz: number;
  motion: 0 | 1;
  deviceId: string;
  timestamp: number;
}

const SENSOR_PATH = path.join(process.cwd(), "uploads", "sensor.json");

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const ax = Number(body.ax);
    const ay = Number(body.ay);
    const az = Number(body.az);
    const gx = body.gx !== undefined ? Number(body.gx) : 0;
    const gy = body.gy !== undefined ? Number(body.gy) : 0;
    const gz = body.gz !== undefined ? Number(body.gz) : 0;

    if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az)) {
      return NextResponse.json(
        { error: "Invalid accelerometer readings: ax, ay, az must be finite numbers." },
        { status: 400 }
      );
    }

    const motion: 0 | 1 = body.motion === true || Number(body.motion) === 1 ? 1 : 0;
    const deviceId = typeof body.deviceId === "string" && body.deviceId.trim()
      ? body.deviceId.trim().slice(0, 64)
      : "ESP-12E-MPU6050";

    const reading: SensorReading = {
      available: true,
      ax: Math.round(ax * 100) / 100,
      ay: Math.round(ay * 100) / 100,
      az: Math.round(az * 100) / 100,
      gx: Number.isFinite(gx) ? Math.round(gx * 100) / 100 : 0,
      gy: Number.isFinite(gy) ? Math.round(gy * 100) / 100 : 0,
      gz: Number.isFinite(gz) ? Math.round(gz * 100) / 100 : 0,
      motion,
      deviceId,
      timestamp: Date.now(),
    };

    await fs.mkdir(path.dirname(SENSOR_PATH), { recursive: true });
    await fs.writeFile(SENSOR_PATH, JSON.stringify(reading, null, 2));

    return NextResponse.json({ success: true, timestamp: reading.timestamp });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Invalid JSON payload";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function GET() {
  try {
    const content = await fs.readFile(SENSOR_PATH, "utf-8");
    const data = JSON.parse(content) as SensorReading;
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch {
    return NextResponse.json(
      { available: false },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  }
}
