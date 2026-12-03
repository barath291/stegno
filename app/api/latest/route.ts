import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

export async function GET() {
  try {
    const uploadsDir = path.join(process.cwd(), "uploads");
    const pngPath = path.join(uploadsDir, "latest.png");
    const jsonPath = path.join(uploadsDir, "latest.json");

    try {
      await fs.access(pngPath);
    } catch {
      return NextResponse.json({ error: "No stego image uploaded yet" }, { status: 404 });
    }

    const pngBuffer = await fs.readFile(pngPath);

    let seq = 0;
    try {
      const jsonContent = await fs.readFile(jsonPath, "utf-8");
      const metadata = JSON.parse(jsonContent);
      seq = metadata.seq ?? 0;
    } catch {
      seq = 0;
    }

    return new Response(pngBuffer, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "x-sequence-number": seq.toString(),
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Internal Server Error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
