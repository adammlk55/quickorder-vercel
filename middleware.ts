import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";

const protectedPages = ["/admin", "/kitchen", "/waiter", "/delivery"];
const publicApiPrefixes = ["/api/auth/login", "/api/auth/logout", "/api/health", "/api/menu", "/api/orders/track"];
const publicApiExact = new Set(["/api/orders"]);

function secretKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

async function hasValidToken(request: NextRequest) {
  const secret = secretKey();
  const token =
    request.cookies.get("quickorder_token")?.value ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (!secret || !token) return false;

  try {
    await jwtVerify(token, secret);
    return true;
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const pageIsProtected = protectedPages.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  const apiIsProtected =
    pathname.startsWith("/api/") &&
    !publicApiExact.has(pathname) &&
    !publicApiPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

  if (!pageIsProtected && !apiIsProtected) return NextResponse.next();

  if (await hasValidToken(request)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const redirectUrl = new URL("/login", request.url);
  redirectUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(redirectUrl);
}

export const config = {
  matcher: ["/admin/:path*", "/kitchen/:path*", "/waiter/:path*", "/delivery/:path*", "/api/:path*"],
};
