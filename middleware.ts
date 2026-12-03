import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./lib/session";

const PUBLIC_PATHS = [
  "/login",
  "/handoff",
  "/api/auth/",
  "/api/handoff",
  "/api/cron/",
  "/api/webhooks/",
  "/api/unsubscribe",
  "/api/version",
  "/_next/",
  "/favicon.ico",
];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((prefix) => pathname.startsWith(prefix));
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (!session) {
    if (token) {
      console.warn("[Middleware] Token rechazado en", pathname);
    }
    // Bloquear invocaciones directas a Server Actions o APIs privadas sin sesión
    if (req.headers.get("next-action") || pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Unauthorized: sesión requerida" },
        { status: 401 }
      );
    }

    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
