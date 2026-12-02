import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import {
  bootstrapAdminIfConfigured,
  logAccessAudit,
  verifyPassword,
} from "@/lib/auth";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  signSessionToken,
  type UserRole,
} from "@/lib/session";

export const dynamic = "force-dynamic";

function isHttpsRequest(req: NextRequest): boolean {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return proto === "https" || req.nextUrl.protocol === "https:";
}

function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

export async function POST(req: NextRequest) {
  try {
    await bootstrapAdminIfConfigured();

    const body = await req.json();
    const email = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");
    const ip = getClientIp(req);

    if (!email || !password) {
      return NextResponse.json(
        { ok: false, error: "Ingresá tu email y contraseña." },
        { status: 400 }
      );
    }

    const { rows } = await query<{
      id: string;
      email: string;
      full_name: string;
      password_hash: string;
      role: UserRole;
      is_active: boolean;
    }>(
      `SELECT id, email, full_name, password_hash, role, is_active
       FROM users
       WHERE email = $1
       LIMIT 1`,
      [email]
    );

    const user = rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      await logAccessAudit({
        userId: user?.id || null,
        actorEmail: email,
        action: "login_failed",
        details: user ? "Contraseña incorrecta" : "Usuario inexistente",
        ipAddress: ip,
      });
      return NextResponse.json(
        { ok: false, error: "Credenciales inválidas." },
        { status: 401 }
      );
    }

    if (!user.is_active) {
      await logAccessAudit({
        userId: user.id,
        actorEmail: user.email,
        action: "login_failed",
        details: "Intento de acceso con cuenta suspendida",
        ipAddress: ip,
      });
      return NextResponse.json(
        { ok: false, error: "Tu cuenta está suspendida. Contactá al administrador." },
        { status: 403 }
      );
    }

    await query("UPDATE users SET last_login_at = now() WHERE id = $1", [user.id]);
    await logAccessAudit({
      userId: user.id,
      actorEmail: user.email,
      action: "login_success",
      details: `Inicio de sesión (${user.role})`,
      ipAddress: ip,
    });

    const token = await signSessionToken({
      uid: user.id,
      email: user.email,
      name: user.full_name,
      role: user.role,
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
      },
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
    console.error("[Auth Login] Error:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Error al iniciar sesión." },
      { status: 500 }
    );
  }
}
