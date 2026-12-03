import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  verifyDeviceKey,
  verifySessionToken,
} from "@/lib/auth";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Allow public routes, auth endpoints, and Next.js static assets
  if (
    pathname === "/" ||
    pathname === "/login" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  // Allow ESP-12E hardware POST /api/sensor with valid x-device-key header
  if (pathname === "/api/sensor" && req.method === "POST") {
    const deviceKey = req.headers.get("x-device-key");
    if (verifyDeviceKey(deviceKey)) {
      return NextResponse.next();
    }
  }

  // All other protected pages & APIs require a valid signed session cookie
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/sender/:path*", "/receiver/:path*", "/api/:path*"],
};
