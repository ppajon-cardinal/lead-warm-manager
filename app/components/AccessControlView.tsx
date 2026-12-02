"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Shield,
  UserPlus,
  KeyRound,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Users,
  UserCheck,
  History,
  Lock,
  Ban,
  Check,
  X,
} from "lucide-react";
import {
  getAccessConsoleData,
  createUserAccount,
  updateUserAccount,
  resetUserPassword,
  deleteUserAccount,
  changeOwnPassword,
} from "@/app/actions/access";
import { type AuthUser, type UserRole } from "@/lib/session";
import {
  type AccessAuditLog,
  type UserAccount,
} from "@/types/database";

interface AccessControlViewProps {
  currentUser: AuthUser;
}

const ROLE_LABELS: Record<UserRole, { label: string; desc: string; badge: string }> = {
  admin: {
    label: "Administrador",
    desc: "Acceso total + consola de usuarios y seguridad",
    badge: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  operator: {
    label: "Operador",
    desc: "Gestiona leads, CSV, secuencias y envío a Brevo",
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  viewer: {
    label: "Solo Lectura",
    desc: "Visualiza pipeline y métricas sin modificar datos",
    badge: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

const ACTION_BADGES: Record<string, { label: string; color: string }> = {
  login_success: { label: "Login OK", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  login_failed: { label: "Login Fallido", color: "bg-rose-50 text-rose-700 border-rose-200" },
  logout: { label: "Logout", color: "bg-slate-100 text-slate-600 border-slate-200" },
  bootstrap_admin: { label: "Admin Inicial", color: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  user_created: { label: "Usuario Creado", color: "bg-blue-50 text-blue-700 border-blue-200" },
  user_updated: { label: "Usuario Editado", color: "bg-amber-50 text-amber-700 border-amber-200" },
  user_toggled: { label: "Estado Cambiado", color: "bg-amber-50 text-amber-700 border-amber-200" },
  password_reset: { label: "Clave Actualizada", color: "bg-purple-50 text-purple-700 border-purple-200" },
  user_deleted: { label: "Usuario Eliminado", color: "bg-rose-50 text-rose-700 border-rose-200" },
};

export function AccessControlView({ currentUser }: AccessControlViewProps) {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [auditLogs, setAuditLogs] = useState<AccessAuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal Crear Usuario
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("operator");
  const [newPassword, setNewPassword] = useState("");
  const [isSavingNew, setIsSavingNew] = useState(false);

  // Modal Reset Password
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetPwd, setResetPwd] = useState("");
  const [isResetting, setIsResetting] = useState(false);

  // Modal Mi Contraseña
  const [isOwnPwdOpen, setIsOwnPwdOpen] = useState(false);
  const [ownCurrentPwd, setOwnCurrentPwd] = useState("");
  const [ownNewPwd, setOwnNewPwd] = useState("");
  const [isChangingOwn, setIsChangingOwn] = useState(false);

  const loadConsole = useCallback(async () => {
    setIsLoading(true);
    const res = await getAccessConsoleData();
    if (res.success) {
      setUsers(res.users);
      setAuditLogs(res.auditLogs);
    } else if (res.error) {
      setFeedback({ type: "err", text: res.error });
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadConsole();
  }, [loadConsole]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingNew(true);
    setFeedback(null);
    const res = await createUserAccount({
      fullName: newName,
      email: newEmail,
      role: newRole,
      password: newPassword,
    });
    setIsSavingNew(false);

    if (res.success) {
      setFeedback({ type: "ok", text: `Usuario ${newEmail} creado correctamente.` });
      setNewName("");
      setNewEmail("");
      setNewRole("operator");
      setNewPassword("");
      setIsCreateOpen(false);
      await loadConsole();
    } else {
      setFeedback({ type: "err", text: res.error || "Error al crear usuario." });
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setFeedback(null);
    const res = await updateUserAccount(userId, { role });
    if (res.success) {
      setFeedback({ type: "ok", text: "Rol actualizado correctamente." });
      await loadConsole();
    } else {
      setFeedback({ type: "err", text: res.error || "No se pudo cambiar el rol." });
    }
  };

  const handleToggleActive = async (user: UserAccount) => {
    setFeedback(null);
    const res = await updateUserAccount(user.id, { isActive: !user.is_active });
    if (res.success) {
      setFeedback({
        type: "ok",
        text: user.is_active
          ? `Acceso suspendido para ${user.email}.`
          : `Acceso reactivado para ${user.email}.`,
      });
      await loadConsole();
    } else {
      setFeedback({ type: "err", text: res.error || "No se pudo actualizar el estado." });
    }
  };

  const handleDeleteUser = async (user: UserAccount) => {
    if (!confirm(`¿Eliminar definitivamente a ${user.full_name} (${user.email})?`)) return;
    setFeedback(null);
    const res = await deleteUserAccount(user.id);
    if (res.success) {
      setFeedback({ type: "ok", text: `Usuario ${user.email} eliminado.` });
      await loadConsole();
    } else {
      setFeedback({ type: "err", text: res.error || "No se pudo eliminar." });
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setIsResetting(true);
    setFeedback(null);
    const res = await resetUserPassword(resetTarget.id, resetPwd);
    setIsResetting(false);
    if (res.success) {
      setFeedback({
        type: "ok",
        text: `Contraseña restablecida para ${resetTarget.email}.`,
      });
      setResetTarget(null);
      setResetPwd("");
      await loadConsole();
    } else {
      setFeedback({ type: "err", text: res.error || "Error al restablecer contraseña." });
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsChangingOwn(true);
    setFeedback(null);
    const res = await changeOwnPassword(ownCurrentPwd, ownNewPwd);
    setIsChangingOwn(false);
    if (res.success) {
      setFeedback({ type: "ok", text: "Tu contraseña se actualizó correctamente." });
      setOwnCurrentPwd("");
      setOwnNewPwd("");
      setIsOwnPwdOpen(false);
      await loadConsole();
    } else {
      setFeedback({ type: "err", text: res.error || "No se pudo cambiar tu contraseña." });
    }
  };

  const activeUsersCount = users.filter((u) => u.is_active).length;
  const adminsCount = users.filter((u) => u.role === "admin" && u.is_active).length;
  const failedLoginsCount = auditLogs.filter((l) => l.action === "login_failed").length;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto space-y-5 pb-6 pr-1">
      {/* Header & Actions */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Shield className="h-5 w-5 text-indigo-600" />
            Consola de Gestión de Acceso y Seguridad
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Administrá usuarios autorizados, roles RBAC (Administrador, Operador, Solo Lectura) y auditá todos los inicios de sesión.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsOwnPwdOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Lock className="h-3.5 w-3.5 text-slate-500" />
            <span>Mi Contraseña</span>
          </button>

          <button
            onClick={() => setIsCreateOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Nuevo Usuario</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 flex items-center justify-between text-xs font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-slate-400 hover:text-slate-600">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Total Usuarios</span>
            <p className="text-2xl font-bold text-slate-900 mt-1">{users.length}</p>
          </div>
          <Users className="h-6 w-6 text-indigo-600" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Cuentas Activas</span>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{activeUsersCount}</p>
          </div>
          <UserCheck className="h-6 w-6 text-emerald-600" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Administradores</span>
            <p className="text-2xl font-bold text-indigo-700 mt-1">{adminsCount}</p>
          </div>
          <Shield className="h-6 w-6 text-indigo-600" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 uppercase">Intentos Fallidos</span>
            <p className="text-2xl font-bold text-rose-700 mt-1">{failedLoginsCount}</p>
          </div>
          <AlertTriangle className="h-6 w-6 text-rose-500" />
        </div>
      </div>

      {/* Tabla de Usuarios */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Usuarios con Acceso a la Consola</h3>
          <span className="text-[11px] text-slate-500">
            Cualquier suspensión o cambio de rol aplica de inmediato
          </span>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            <span>Cargando usuarios y auditoría...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-semibold">
                <tr>
                  <th className="px-4 py-2.5">Usuario</th>
                  <th className="px-4 py-2.5">Rol</th>
                  <th className="px-4 py-2.5">Estado</th>
                  <th className="px-4 py-2.5">Último Acceso</th>
                  <th className="px-4 py-2.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{u.full_name}</span>
                          {isSelf && (
                            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                              Tu sesión
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">{u.email}</div>
                      </td>

                      <td className="px-4 py-3">
                        <select
                          value={u.role}
                          disabled={isSelf}
                          onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 disabled:bg-slate-50 disabled:text-slate-500 cursor-pointer"
                        >
                          <option value="admin">Administrador</option>
                          <option value="operator">Operador</option>
                          <option value="viewer">Solo Lectura</option>
                        </select>
                      </td>

                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            u.is_active
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {u.is_active ? (
                            <>
                              <Check className="h-3 w-3" /> Activo
                            </>
                          ) : (
                            <>
                              <Ban className="h-3 w-3" /> Suspendido
                            </>
                          )}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-slate-500 text-[11px]">
                        {u.last_login_at
                          ? new Date(u.last_login_at).toLocaleString("es-AR")
                          : "Nunca ingresó"}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setResetTarget(u);
                              setResetPwd("");
                            }}
                            title="Restablecer contraseña"
                            className="rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 flex items-center gap-1 cursor-pointer"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                            <span>Clave</span>
                          </button>

                          {!isSelf && (
                            <>
                              <button
                                onClick={() => handleToggleActive(u)}
                                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                                  u.is_active
                                    ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                    : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                }`}
                              >
                                {u.is_active ? "Suspender" : "Activar"}
                              </button>

                              <button
                                onClick={() => handleDeleteUser(u)}
                                title="Eliminar usuario"
                                className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 p-1.5 text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Matriz de Roles (referencia rápida) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(Object.keys(ROLE_LABELS) as UserRole[]).map((roleKey) => {
          const info = ROLE_LABELS[roleKey];
          return (
            <div key={roleKey} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <span
                className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${info.badge}`}
              >
                {info.label}
              </span>
              <p className="text-xs text-slate-600 mt-2">{info.desc}</p>
            </div>
          );
        })}
      </div>

      {/* Bitácora de Auditoría */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-2">
          <History className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Bitácora de Auditoría de Accesos (últimos 100 eventos)
          </h3>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-semibold sticky top-0">
              <tr>
                <th className="px-4 py-2">Fecha</th>
                <th className="px-4 py-2">Evento</th>
                <th className="px-4 py-2">Actor</th>
                <th className="px-4 py-2">Objetivo</th>
                <th className="px-4 py-2">Detalle</th>
                <th className="px-4 py-2">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => {
                const badge = ACTION_BADGES[log.action] || {
                  label: log.action,
                  color: "bg-slate-100 text-slate-700 border-slate-200",
                };
                return (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2 text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString("es-AR")}
                    </td>
                    <td className="px-4 py-2">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.color}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px] text-slate-800">
                      {log.actor_email}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px] text-slate-500">
                      {log.target_email || "—"}
                    </td>
                    <td className="px-4 py-2 text-[11px] text-slate-600">
                      {log.details || "—"}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px] text-slate-400">
                      {log.ip_address || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Nuevo Usuario */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-indigo-600" />
                Agregar Usuario Autorizado
              </h3>
              <button
                onClick={() => setIsCreateOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3.5 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre completo
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Laura Gómez"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="laura@latincoming.com"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Rol de acceso
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                >
                  <option value="operator">Operador (Uso diario de leads y secuencias)</option>
                  <option value="viewer">Solo Lectura (Métricas y visualización)</option>
                  <option value="admin">Administrador (Control total + accesos)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contraseña inicial (mín. 8 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingNew}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {isSavingNew && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Crear Usuario</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Resetear Contraseña */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">
                Restablecer Contraseña — {resetTarget.full_name}
              </h3>
              <button
                onClick={() => setResetTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-3.5 mt-4">
              <p className="text-xs text-slate-500">
                Definí una nueva contraseña para <strong className="font-mono">{resetTarget.email}</strong>.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nueva contraseña (mín. 8 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={resetPwd}
                  onChange={(e) => setResetPwd(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isResetting}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {isResetting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Guardar Contraseña</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Cambiar Mi Propia Contraseña */}
      {isOwnPwdOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Cambiar Mi Contraseña</h3>
              <button
                onClick={() => setIsOwnPwdOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleChangeOwnPassword} className="space-y-3.5 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contraseña actual
                </label>
                <input
                  type="password"
                  required
                  value={ownCurrentPwd}
                  onChange={(e) => setOwnCurrentPwd(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nueva contraseña (mín. 8 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={ownNewPwd}
                  onChange={(e) => setOwnNewPwd(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsOwnPwdOpen(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isChangingOwn}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {isChangingOwn && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Actualizar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
