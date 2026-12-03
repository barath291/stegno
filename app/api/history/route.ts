import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

export interface HistoryItem {
  id: string;
  seq: number;
  timestamp: number;
  size: number;
  filename: string;
}

const HISTORY_DIR = path.join(process.cwd(), "uploads", "history");
const INDEX_PATH = path.join(HISTORY_DIR, "index.json");

export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");

    // If ?id=... is provided, return the raw PNG bytes for that saved stego frame
    if (id) {
      if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
        return NextResponse.json({ error: "Invalid frame id" }, { status: 400 });
      }

      const filePath = path.join(HISTORY_DIR, `${id}.png`);
      try {
        const pngBuffer = await fs.readFile(filePath);
        const seqMatch = id.match(/_seq(\d+)$/);
        const seq = seqMatch ? seqMatch[1] : "0";

        return new Response(pngBuffer, {
          status: 200,
          headers: {
            "Content-Type": "image/png",
            "x-sequence-number": seq,
            "Cache-Control": "no-store, no-cache, must-revalidate",
          },
        });
      } catch {
        return NextResponse.json({ error: "Frame not found" }, { status: 404 });
      }
    }

    // Otherwise return the list of all received stego frames
    try {
      const content = await fs.readFile(INDEX_PATH, "utf-8");
      const items = JSON.parse(content) as HistoryItem[];
      return NextResponse.json(
        { items },
        {
          headers: {
            "Cache-Control": "no-store, no-cache, must-revalidate",
          },
        }
      );
    } catch {
      return NextResponse.json(
        { items: [] },
        {
          headers: {
            "Cache-Control": "no-store, no-cache, must-revalidate",
          },
        }
      );
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Internal Server Error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await fs.rm(HISTORY_DIR, { recursive: true, force: true });
    await fs.mkdir(HISTORY_DIR, { recursive: true });
    await fs.writeFile(INDEX_PATH, "[]");
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Internal Server Error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
