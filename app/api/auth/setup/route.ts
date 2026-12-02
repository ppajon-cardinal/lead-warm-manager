import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import {
  bootstrapAdminIfConfigured,
  hashPassword,
  logAccessAudit,
} from "@/lib/auth";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
} from "@/lib/session";

export const dynamic = "force-dynamic";

function isHttpsRequest(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return proto === "https" || req.nextUrl.protocol === "https:";
}

export async function GET() {
  try {
    await bootstrapAdminIfConfigured();
    const { rows } = await query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM users"
    );
    return NextResponse.json({
      ok: true,
      needsSetup: (rows[0]?.count ?? 0) === 0,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, needsSetup: false, error: err?.message },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await bootstrapAdminIfConfigured();

    const { rows: countRows } = await query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM users"
    );
    if ((countRows[0]?.count ?? 0) > 0) {
      return NextResponse.json(
        { ok: false, error: "El sistema ya tiene un administrador configurado." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const fullName = String(body?.fullName || "").trim();
    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");

    if (!fullName || !email || !email.includes("@")) {
      return NextResponse.json(
        { ok: false, error: "Nombre completo y email válido son obligatorios." },
        { status: 400 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { ok: false, error: "La contraseña debe tener al menos 8 caracteres." },
        { status: 400 }
      );
    }

    const passwordHash = hashPassword(password);
    const { rows } = await query<{ id: string }>(
      `INSERT INTO users (email, full_name, password_hash, role, is_active, last_login_at)
       VALUES ($1, $2, $3, 'admin', true, now())
       RETURNING id`,
      [email, fullName, passwordHash]
    );
    const userId = rows[0].id;

    const xff = req.headers.get("x-forwarded-for");
    const ip = xff ? xff.split(",")[0].trim() : req.headers.get("x-real-ip") || "unknown";

    await logAccessAudit({
      userId,
      actorEmail: email,
      action: "bootstrap_admin",
      targetEmail: email,
      details: "Administrador inicial creado desde consola web",
      ipAddress: ip,
    });

    const token = await signSessionToken({
      uid: userId,
      email,
      name: fullName,
      role: "admin",
    });

    const res = NextResponse.json({
      ok: true,
      user: { id: userId, email, full_name: fullName, role: "admin" },
    });

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttpsRequest(req),
      path: "/",
      maxAge: SESSION_TTL_SECONDS,
    });

    return res;
  } catch (err: any) {
    console.error("[Auth Setup] Error:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Error al crear administrador inicial." },
      { status: 500 }
    );
  }
}
