import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { query } from "./db";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type AuthUser,
  type UserRole,
} from "./session";

export type { AuthUser };

/**
 * Hashea una contraseña con scrypt + salt aleatorio por usuario.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

/**
 * Verifica una contraseña contra su hash scrypt en tiempo constante.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

/**
 * Si la tabla users está vacía y existen ADMIN_EMAIL + ADMIN_PASSWORD en entorno,
 * siembra automáticamente el administrador inicial.
 */
export async function bootstrapAdminIfConfigured(): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword || adminPassword.length < 8) return;

  const { rows: countRows } = await query<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM users"
  );
  if ((countRows[0]?.count ?? 0) > 0) return;

  const fullName = process.env.ADMIN_NAME?.trim() || "Administrador";
  const passwordHash = hashPassword(adminPassword);

  const { rows } = await query<{ id: string }>(
    `INSERT INTO users (email, full_name, password_hash, role, is_active)
     VALUES ($1, $2, $3, 'admin', true)
     ON CONFLICT (email) DO NOTHING
     RETURNING id`,
    [adminEmail, fullName, passwordHash]
  );

  if (rows[0]?.id) {
    await logAccessAudit({
      userId: rows[0].id,
      actorEmail: adminEmail,
      action: "bootstrap_admin",
      targetEmail: adminEmail,
      details: "Administrador inicial creado desde variables de entorno",
    });
  }
}

export async function getRequestIp(): Promise<string> {
  try {
    const hdrs = await headers();
    const xff = hdrs.get("x-forwarded-for");
    if (xff) return xff.split(",")[0].trim();
    return hdrs.get("x-real-ip") || "unknown";
  } catch {
    return "unknown";
  }
}

export async function logAccessAudit(params: {
  userId?: string | null;
  actorEmail: string;
  action: string;
  targetEmail?: string | null;
  details?: string | null;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    const ip = params.ipAddress ?? (await getRequestIp());
    await query(
      `INSERT INTO access_audit_logs (user_id, actor_email, action, target_email, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        params.userId || null,
        params.actorEmail,
        params.action,
        params.targetEmail || null,
        params.details || null,
        ip,
      ]
    );
  } catch (err) {
    console.error("[Auth Audit] Error al registrar auditoría:", err);
  }
}

/**
 * Obtiene el usuario autenticado verificando tanto la firma de la cookie como
 * que siga activo en PostgreSQL (revocación inmediata si se suspende o cambia rol).
 */
export async function getSessionUser(): Promise<AuthUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;

    const payload = await verifySessionToken(token);
    if (!payload) {
      console.warn("[Auth] Cookie presente pero token inválido o expirado");
      return null;
    }

    const { rows } = await query<AuthUser>(
      "SELECT id, email, full_name, role, is_active FROM users WHERE id = $1 LIMIT 1",
      [payload.uid]
    );
    const user = rows[0];
    if (!user || !user.is_active) {
      console.warn("[Auth] Usuario inexistente o suspendido:", payload.uid);
      return null;
    }

    return user;
  } catch (err) {
    console.error("[Auth] Error en getSessionUser:", err);
    return null;
  }
}

export async function requireAuth(allowedRoles?: UserRole[]): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new Error("Sesión no válida o expirada. Iniciá sesión nuevamente.");
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw new Error("No tenés permisos suficientes para realizar esta acción.");
  }
  return user;
}
