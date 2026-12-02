"use server";

import { query } from "@/lib/db";
import {
  getSessionUser,
  hashPassword,
  logAccessAudit,
  requireAuth,
  verifyPassword,
  type AuthUser,
} from "@/lib/auth";
import {
  type AccessAuditLog,
  type UserAccount,
  type UserRole,
} from "@/types/database";

export async function getCurrentUserAction(): Promise<AuthUser | null> {
  return getSessionUser();
}

export async function getAccessConsoleData(): Promise<{
  success: boolean;
  users: UserAccount[];
  auditLogs: AccessAuditLog[];
  error?: string;
}> {
  try {
    await requireAuth(["admin"]);

    const [usersRes, logsRes] = await Promise.all([
      query<UserAccount>(
        `SELECT id, email, full_name, role, is_active, last_login_at, created_at, updated_at
         FROM users
         ORDER BY created_at ASC`
      ),
      query<AccessAuditLog>(
        `SELECT id, user_id, actor_email, action, target_email, details, ip_address, created_at
         FROM access_audit_logs
         ORDER BY created_at DESC
         LIMIT 100`
      ),
    ]);

    return {
      success: true,
      users: usersRes.rows,
      auditLogs: logsRes.rows,
    };
  } catch (err: any) {
    return {
      success: false,
      users: [],
      auditLogs: [],
      error: err?.message || "No autorizado.",
    };
  }
}

export async function createUserAccount(input: {
  email: string;
  fullName: string;
  password: string;
  role: UserRole;
}): Promise<{ success: boolean; user?: UserAccount; error?: string }> {
  try {
    const actor = await requireAuth(["admin"]);
    const email = input.email?.trim().toLowerCase();
    const fullName = input.fullName?.trim();
    const password = input.password || "";
    const role: UserRole = ["admin", "operator", "viewer"].includes(input.role)
      ? input.role
      : "operator";

    if (!email || !email.includes("@")) {
      return { success: false, error: "Ingresá un correo electrónico válido." };
    }
    if (!fullName) {
      return { success: false, error: "El nombre completo es obligatorio." };
    }
    if (password.length < 8) {
      return { success: false, error: "La contraseña debe tener al menos 8 caracteres." };
    }

    const passwordHash = hashPassword(password);
    const { rows } = await query<UserAccount>(
      `INSERT INTO users (email, full_name, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, true)
       RETURNING id, email, full_name, role, is_active, last_login_at, created_at, updated_at`,
      [email, fullName, passwordHash, role]
    );

    await logAccessAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action: "user_created",
      targetEmail: email,
      details: `Usuario creado con rol '${role}'`,
    });

    return { success: true, user: rows[0] };
  } catch (err: any) {
    if (err?.code === "23505") {
      return { success: false, error: "Ya existe un usuario registrado con ese correo." };
    }
    return { success: false, error: err?.message || "Error al crear usuario." };
  }
}

export async function updateUserAccount(
  userId: string,
  input: {
    fullName?: string;
    role?: UserRole;
    isActive?: boolean;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireAuth(["admin"]);

    if (userId === actor.id) {
      if (input.isActive === false) {
        return { success: false, error: "No podés suspender tu propia cuenta activa." };
      }
      if (input.role && input.role !== "admin") {
        return { success: false, error: "No podés quitarte el rol de Administrador a vos mismo." };
      }
    }

    const { rows: targetRows } = await query<{
      email: string;
      role: UserRole;
      is_active: boolean;
    }>("SELECT email, role, is_active FROM users WHERE id = $1 LIMIT 1", [userId]);

    const target = targetRows[0];
    if (!target) {
      return { success: false, error: "Usuario no encontrado." };
    }

    const nextRole =
      input.role && ["admin", "operator", "viewer"].includes(input.role)
        ? input.role
        : null;

    await query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           role = COALESCE($2, role),
           is_active = COALESCE($3, is_active),
           updated_at = now()
       WHERE id = $4`,
      [input.fullName?.trim() || null, nextRole, input.isActive ?? null, userId]
    );

    const changes: string[] = [];
    if (input.fullName) changes.push(`nombre="${input.fullName.trim()}"`);
    if (nextRole && nextRole !== target.role) changes.push(`rol=${target.role}→${nextRole}`);
    if (input.isActive !== undefined && input.isActive !== target.is_active) {
      changes.push(input.isActive ? "estado=activo" : "estado=suspendido");
    }

    await logAccessAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action:
        input.isActive !== undefined && input.isActive !== target.is_active
          ? "user_toggled"
          : "user_updated",
      targetEmail: target.email,
      details: changes.join(", ") || "Actualización de perfil",
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al actualizar usuario." };
  }
}

export async function resetUserPassword(
  userId: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireAuth(["admin"]);
    if (!newPassword || newPassword.length < 8) {
      return { success: false, error: "La nueva contraseña debe tener al menos 8 caracteres." };
    }

    const { rows } = await query<{ email: string }>(
      "SELECT email FROM users WHERE id = $1 LIMIT 1",
      [userId]
    );
    if (!rows[0]) {
      return { success: false, error: "Usuario no encontrado." };
    }

    const passwordHash = hashPassword(newPassword);
    await query(
      "UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2",
      [passwordHash, userId]
    );

    await logAccessAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action: "password_reset",
      targetEmail: rows[0].email,
      details: "Contraseña restablecida por administrador",
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al restablecer contraseña." };
  }
}

export async function deleteUserAccount(
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireAuth(["admin"]);
    if (userId === actor.id) {
      return { success: false, error: "No podés eliminar tu propia cuenta." };
    }

    const { rows } = await query<{ email: string }>(
      "SELECT email FROM users WHERE id = $1 LIMIT 1",
      [userId]
    );
    if (!rows[0]) {
      return { success: false, error: "Usuario no encontrado." };
    }

    await query("DELETE FROM users WHERE id = $1", [userId]);

    await logAccessAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action: "user_deleted",
      targetEmail: rows[0].email,
      details: "Usuario eliminado",
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al eliminar usuario." };
  }
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await requireAuth();
    if (!newPassword || newPassword.length < 8) {
      return { success: false, error: "La nueva contraseña debe tener al menos 8 caracteres." };
    }

    const { rows } = await query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE id = $1 LIMIT 1",
      [actor.id]
    );
    if (!rows[0] || !verifyPassword(currentPassword, rows[0].password_hash)) {
      return { success: false, error: "Tu contraseña actual no es correcta." };
    }

    await query(
      "UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2",
      [hashPassword(newPassword), actor.id]
    );

    await logAccessAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action: "password_reset",
      targetEmail: actor.email,
      details: "El usuario actualizó su propia contraseña",
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Error al cambiar contraseña." };
  }
}
