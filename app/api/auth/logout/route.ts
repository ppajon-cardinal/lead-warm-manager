import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, logAccessAudit } from "@/lib/auth";
import { SESSION_COOKIE_NAME } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (user) {
    const xff = req.headers.get("x-forwarded-for");
    const ip = xff ? xff.split(",")[0].trim() : req.headers.get("x-real-ip") || "unknown";
    await logAccessAudit({
      userId: user.id,
      actorEmail: user.email,
      action: "logout",
      details: "Cierre de sesión",
      ipAddress: ip,
    });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
