import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

export async function POST(req: NextRequest) {
  try {
    const arrayBuffer = await req.arrayBuffer();
    if (!arrayBuffer || arrayBuffer.byteLength === 0) {
      return NextResponse.json({ error: "Empty body received" }, { status: 400 });
    }

    // Sequence number from header (e.g. x-sequence-number or x-seq)
    const seqHeader = req.headers.get("x-sequence-number") || req.headers.get("x-seq") || "0";
    const seq = parseInt(seqHeader, 10);

    const uploadsDir = path.join(process.cwd(), "uploads");
    const historyDir = path.join(uploadsDir, "history");
    await fs.mkdir(historyDir, { recursive: true });

    const pngPath = path.join(uploadsDir, "latest.png");
    const jsonPath = path.join(uploadsDir, "latest.json");

    const now = Date.now();
    const safeSeq = isNaN(seq) ? 0 : seq;
    const buffer = Buffer.from(arrayBuffer);

    // Save raw PNG bytes unchanged (never re-encode or resize)
    await fs.writeFile(pngPath, buffer);

    // Save latest metadata
    await fs.writeFile(
      jsonPath,
      JSON.stringify(
        {
          seq: safeSeq,
          timestamp: now,
          size: arrayBuffer.byteLength,
        },
        null,
        2
      )
    );

    // Save a permanent copy in uploads/history/ so all received frames are preserved
    const id = `${now}_seq${safeSeq}`;
    const filename = `${id}.png`;
    await fs.writeFile(path.join(historyDir, filename), buffer);

    const historyIndexPath = path.join(historyDir, "index.json");
    let historyItems: Array<{ id: string; seq: number; timestamp: number; size: number; filename: string }> = [];
    try {
      const existing = await fs.readFile(historyIndexPath, "utf-8");
      historyItems = JSON.parse(existing);
    } catch {
      historyItems = [];
    }

    historyItems.unshift({
      id,
      seq: safeSeq,
      timestamp: now,
      size: arrayBuffer.byteLength,
      filename,
    });

    // Cap history to 50 frames and delete older PNG files to prevent unbounded disk growth
    const MAX_HISTORY = 50;
    if (historyItems.length > MAX_HISTORY) {
      const removed = historyItems.splice(MAX_HISTORY);
      for (const oldItem of removed) {
        await fs.unlink(path.join(historyDir, oldItem.filename)).catch(() => {});
      }
    }

    await fs.writeFile(historyIndexPath, JSON.stringify(historyItems, null, 2));

    return NextResponse.json({
      success: true,
      id,
      seq: safeSeq,
      size: arrayBuffer.byteLength,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Internal Server Error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
