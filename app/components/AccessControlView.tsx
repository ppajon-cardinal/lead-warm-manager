"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  Check,
  KeyRound,
  Loader2,
  MoreVertical,
  Plus,
  Search,
  Trash2,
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
import { type AccessAuditLog, type UserAccount } from "@/types/database";
import { cn } from "@/lib/utils";
import {
  Badge,
  type BadgeTone,
  Button,
  Card,
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow,
  Field,
  GlassPanel,
  ModalDialog,
  Select,
} from "@/app/components/ui";

export type AccesosSubTab = "users" | "activity";

export interface AccessControlViewProps {
  currentUser: AuthUser;
  initialSubTab?: AccesosSubTab;
  initialUsers?: UserAccount[];
  initialAuditLogs?: AccessAuditLog[];
}

type ActivityEventGroup =
  | "all"
  | "logins"
  | "failed"
  | "users"
  | "passwords";

const ROLE_OPTIONS: Array<{
  value: UserRole;
  label: string;
  description: string;
}> = [
  {
    value: "operator",
    label: "Operador",
    description:
      "Gestiona leads, importaciones, secuencias y envíos. Es el rol de uso diario.",
  },
  {
    value: "viewer",
    label: "Solo lectura",
    description: "Ve el pipeline y los resultados sin modificar nada.",
  },
  {
    value: "admin",
    label: "Administrador",
    description: "Acceso total, incluida la gestión de usuarios y accesos.",
  },
];

const ACTION_BADGES: Record<
  string,
  { label: string; tone: BadgeTone; group: ActivityEventGroup }
> = {
  login_success: {
    label: "Inicio de sesión",
    tone: "success",
    group: "logins",
  },
  login_failed: {
    label: "Intento fallido",
    tone: "danger",
    group: "failed",
  },
  logout: {
    label: "Cierre de sesión",
    tone: "neutral",
    group: "logins",
  },
  bootstrap_admin: {
    label: "Administrador inicial",
    tone: "info",
    group: "users",
  },
  user_created: {
    label: "Usuario creado",
    tone: "info",
    group: "users",
  },
  user_updated: {
    label: "Usuario editado",
    tone: "warning",
    group: "users",
  },
  user_toggled: {
    label: "Estado cambiado",
    tone: "warning",
    group: "users",
  },
  password_reset: {
    label: "Contraseña actualizada",
    tone: "info",
    group: "passwords",
  },
  user_deleted: {
    label: "Usuario eliminado",
    tone: "danger",
    group: "users",
  },
};

function fmtIntAr(val: number): string {
  return val.toLocaleString("es-AR");
}

function getInitials(fullName: string | undefined): string {
  if (!fullName || !fullName.trim()) return "US";
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatShortAccessDateAr(
  iso: string | null | undefined,
  withComma = true
): string {
  if (!iso) return "Nunca ingresó";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";

  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    dt.getFullYear() === yesterday.getFullYear() &&
    dt.getMonth() === yesterday.getMonth() &&
    dt.getDate() === yesterday.getDate();

  const timeStr = dt.toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  if (sameDay) {
    return withComma ? `Hoy, ${timeStr}` : `Hoy ${timeStr}`;
  }
  if (isYesterday) {
    return withComma ? `Ayer, ${timeStr}` : `Ayer ${timeStr}`;
  }

  const weekday = dt
    .toLocaleDateString("es-AR", { weekday: "short" })
    .replace(".", "");
  const capWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const day = dt.getDate();
  const month = dt
    .toLocaleDateString("es-AR", { month: "short" })
    .replace(".", "");

  return dt.getFullYear() === now.getFullYear()
    ? `${capWeekday} ${day} ${month}`
    : `${day} ${month} ${dt.getFullYear()}`;
}

function formatAuditDetail(log: AccessAuditLog): string {
  const cleanDetail = log.details?.trim() || "";
  const cleanIp = log.ip_address?.trim() || "";
  if (cleanDetail && cleanIp) {
    if (cleanDetail.includes(cleanIp)) return cleanDetail;
    return `${cleanDetail} · Desde ${cleanIp}`;
  }
  if (cleanDetail) return cleanDetail;
  if (cleanIp) return `Desde ${cleanIp}`;
  return "—";
}

export function AccessControlView({
  currentUser,
  initialSubTab = "users",
  initialUsers,
  initialAuditLogs,
}: AccessControlViewProps) {
  const [subTab, setSubTab] = useState<AccesosSubTab>(initialSubTab);
  const [users, setUsers] = useState<UserAccount[]>(initialUsers || []);
  const [auditLogs, setAuditLogs] = useState<AccessAuditLog[]>(
    initialAuditLogs || []
  );
  const [isLoading, setIsLoading] = useState(!initialUsers);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Filtros en pestaña Usuarios
  const [userSearch, setUserSearch] = useState("");
  const [openMenuUserId, setOpenMenuUserId] = useState<string | null>(null);

  // Filtros en pestaña Actividad
  const [eventFilter, setEventFilter] = useState<ActivityEventGroup>("all");
  const [personSearch, setPersonSearch] = useState("");

  // Modal: Nuevo usuario
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("operator");
  const [newPassword, setNewPassword] = useState("");
  const [isSavingNew, setIsSavingNew] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const newNameInputRef = useRef<HTMLInputElement | null>(null);
  const roleButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Modal: Restablecer clave
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetPwd, setResetPwd] = useState("");
  const [isResetting, setIsResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const resetPwdInputRef = useRef<HTMLInputElement | null>(null);

  // Modal: Cambiar mi contraseña
  const [isOwnPwdOpen, setIsOwnPwdOpen] = useState(false);
  const [ownCurrentPwd, setOwnCurrentPwd] = useState("");
  const [ownNewPwd, setOwnNewPwd] = useState("");
  const [isChangingOwn, setIsChangingOwn] = useState(false);
  const [ownPwdError, setOwnPwdError] = useState<string | null>(null);
  const ownCurrentInputRef = useRef<HTMLInputElement | null>(null);

  // Modal: Eliminar usuario
  const [userToDelete, setUserToDelete] = useState<UserAccount | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  const loadConsole = useCallback(async () => {
    if (initialUsers) return;
    setIsLoading(true);
    try {
      const res = await getAccessConsoleData();
      if (res.success) {
        setUsers(res.users);
        setAuditLogs(res.auditLogs);
      } else if (res.error) {
        setFeedback({ type: "err", text: res.error });
      }
    } finally {
      setIsLoading(false);
    }
  }, [initialUsers]);

  useEffect(() => {
    loadConsole();
  }, [loadConsole]);

  // Cerrar menú "Más acciones" al hacer clic afuera o tocar Escape
  useEffect(() => {
    if (!openMenuUserId) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-user-menu]")) {
        setOpenMenuUserId(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenuUserId(null);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [openMenuUserId]);

  // Conteos de resumen
  const adminsCount = useMemo(
    () => users.filter((u) => u.role === "admin" && u.is_active).length,
    [users]
  );
  const operatorsCount = useMemo(
    () => users.filter((u) => u.role === "operator" && u.is_active).length,
    [users]
  );
  const viewersCount = useMemo(
    () => users.filter((u) => u.role === "viewer" && u.is_active).length,
    [users]
  );
  const failedLoginsCount = useMemo(
    () => auditLogs.filter((l) => l.action === "login_failed").length,
    [auditLogs]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      `${u.full_name} ${u.email}`.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredAuditLogs = useMemo(() => {
    const q = personSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (eventFilter !== "all") {
        const meta = ACTION_BADGES[log.action];
        if (!meta || meta.group !== eventFilter) return false;
      }
      if (q) {
        const hay = `${log.actor_email || ""} ${
          log.target_email || ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auditLogs, eventFilter, personSearch]);

  const handleOpenCreateModal = () => {
    setCreateError(null);
    setNewName("");
    setNewEmail("");
    setNewRole("operator");
    setNewPassword("");
    setIsCreateOpen(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setIsSavingNew(true);
    try {
      const res = await createUserAccount({
        fullName: newName.trim(),
        email: newEmail.trim(),
        role: newRole,
        password: newPassword,
      });

      if (res.success) {
        setFeedback({
          type: "ok",
          text: `Usuario ${newEmail.trim()} creado.`,
        });
        setIsCreateOpen(false);
        await loadConsole();
      } else {
        setCreateError(res.error || "No se pudo crear el usuario.");
      }
    } finally {
      setIsSavingNew(false);
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setFeedback(null);
    const res = await updateUserAccount(userId, { role });
    if (res.success) {
      setFeedback({ type: "ok", text: "Rol actualizado." });
      await loadConsole();
    } else {
      setFeedback({
        type: "err",
        text: res.error || "No se pudo cambiar el rol.",
      });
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
      setFeedback({
        type: "err",
        text: res.error || "No se pudo actualizar el estado.",
      });
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete) return;
    setIsDeletingUser(true);
    setFeedback(null);
    try {
      const res = await deleteUserAccount(userToDelete.id);
      if (res.success) {
        setFeedback({
          type: "ok",
          text: `Usuario ${userToDelete.email} eliminado.`,
        });
        setUserToDelete(null);
        await loadConsole();
      } else {
        setFeedback({
          type: "err",
          text: res.error || "No se pudo eliminar el usuario.",
        });
      }
    } finally {
      setIsDeletingUser(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    setIsResetting(true);
    try {
      const res = await resetUserPassword(resetTarget.id, resetPwd);
      if (res.success) {
        setFeedback({
          type: "ok",
          text: `Contraseña restablecida para ${resetTarget.email}.`,
        });
        setResetTarget(null);
        setResetPwd("");
        await loadConsole();
      } else {
        setResetError(res.error || "No se pudo restablecer la contraseña.");
      }
    } finally {
      setIsResetting(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setOwnPwdError(null);
    setIsChangingOwn(true);
    try {
      const res = await changeOwnPassword(ownCurrentPwd, ownNewPwd);
      if (res.success) {
        setFeedback({
          type: "ok",
          text: "Tu contraseña se actualizó.",
        });
        setOwnCurrentPwd("");
        setOwnNewPwd("");
        setIsOwnPwdOpen(false);
        await loadConsole();
      } else {
        setOwnPwdError(res.error || "No se pudo cambiar tu contraseña.");
      }
    } finally {
      setIsChangingOwn(false);
    }
  };

  const handleRoleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      const next = (idx + 1) % ROLE_OPTIONS.length;
      setNewRole(ROLE_OPTIONS[next].value);
      roleButtonRefs.current[next]?.focus();
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = (idx - 1 + ROLE_OPTIONS.length) % ROLE_OPTIONS.length;
      setNewRole(ROLE_OPTIONS[prev].value);
      roleButtonRefs.current[prev]?.focus();
    }
  };

  const hasActivityFilters = Boolean(
    eventFilter !== "all" || personSearch.trim()
  );

  return (
    <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
      {/* Encabezado */}
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5 max-w-[720px]">
            <div className="type-overline text-ink-subtle">Automatización</div>
            <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
              Accesos
            </h1>
            <p className="text-[14px] leading-[20px] text-ink-muted">
              Quién puede entrar a Lead Manager y qué puede hacer.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                setOwnPwdError(null);
                setOwnCurrentPwd("");
                setOwnNewPwd("");
                setIsOwnPwdOpen(true);
              }}
            >
              <KeyRound
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              Cambiar mi contraseña
            </Button>

            <Button
              variant="primary"
              size="lg"
              onClick={handleOpenCreateModal}
            >
              <Plus
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              Nuevo usuario
            </Button>
          </div>
        </div>

        <nav aria-label="Secciones de Accesos" className="page-tabs">
          <button
            type="button"
            aria-current={subTab === "users" ? "page" : undefined}
            onClick={() => setSubTab("users")}
            className={cn(
              "page-tab",
              subTab === "users" && "page-tab-active"
            )}
          >
            Usuarios
          </button>
          <button
            type="button"
            aria-current={subTab === "activity" ? "page" : undefined}
            onClick={() => setSubTab("activity")}
            className={cn(
              "page-tab",
              subTab === "activity" && "page-tab-active"
            )}
          >
            Actividad
          </button>
        </nav>
      </header>

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={cn(
            "px-4 py-3 rounded-md text-[13px] leading-[18px] flex items-center justify-between gap-3",
            feedback.type === "ok"
              ? "bg-success-bg text-success-fg"
              : "bg-danger-bg text-danger-fg"
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <Check
                className="w-4 h-4 shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => setFeedback(null)}
            className="w-7 h-7 rounded-sm inline-flex items-center justify-center hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[13px] leading-[18px] text-ink-muted">
          <Loader2
            className="w-4 h-4 animate-spin text-brand-ink"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <span>Cargando usuarios y actividad…</span>
        </div>
      ) : subTab === "users" ? (
        <>
          {/* Cuatro tarjetas de vidrio: roles + intentos fallidos */}
          <section
            aria-label="Resumen"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            <GlassPanel
              as="div"
              variant="light"
              radius="xl"
              className="p-5 flex flex-col gap-1.5"
            >
              <div className="text-[13px] leading-[18px] font-semibold text-ink">
                Administradores
              </div>
              <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
                {fmtIntAr(adminsCount)}
              </div>
              <div className="text-[13px] leading-[18px] text-ink-muted">
                Acceso total y gestión de usuarios
              </div>
            </GlassPanel>

            <GlassPanel
              as="div"
              variant="light"
              radius="xl"
              className="p-5 flex flex-col gap-1.5"
            >
              <div className="text-[13px] leading-[18px] font-semibold text-ink">
                Operadores
              </div>
              <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
                {fmtIntAr(operatorsCount)}
              </div>
              <div className="text-[13px] leading-[18px] text-ink-muted">
                Leads, secuencias y envíos
              </div>
            </GlassPanel>

            <GlassPanel
              as="div"
              variant="light"
              radius="xl"
              className="p-5 flex flex-col gap-1.5"
            >
              <div className="text-[13px] leading-[18px] font-semibold text-ink">
                Solo lectura
              </div>
              <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
                {fmtIntAr(viewersCount)}
              </div>
              <div className="text-[13px] leading-[18px] text-ink-muted">
                Ven datos sin modificarlos
              </div>
            </GlassPanel>

            <GlassPanel
              as="div"
              variant="light"
              radius="xl"
              className="p-5 flex flex-col gap-1.5"
            >
              <div className="text-[13px] leading-[18px] font-semibold text-ink">
                Intentos fallidos
              </div>
              <div className="font-display tabular-nums text-[32px] leading-[36px] font-semibold tracking-[-0.02em] text-ink">
                {fmtIntAr(failedLoginsCount)}
              </div>
              <div
                className={cn(
                  "text-[13px] leading-[18px]",
                  failedLoginsCount > 0
                    ? "text-danger-fg font-semibold"
                    : "text-ink-muted"
                )}
              >
                {failedLoginsCount > 0
                  ? `En los últimos ${fmtIntAr(auditLogs.length || 100)} eventos`
                  : "Sin intentos fallidos recientes"}
              </div>
            </GlassPanel>
          </section>

          {/* Tabla de usuarios con acceso */}
          <Card as="section" className="p-0 overflow-hidden">
            <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
              <div className="flex-1 min-w-[260px]">
                <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                  Usuarios con acceso
                </h2>
                <p className="text-[14px] leading-[20px] text-ink-muted">
                  Cada persona entra con su correo. Suspender conserva su
                  historial; eliminar lo borra.
                </p>
              </div>

              <label className="relative block flex-initial w-full sm:w-[260px]">
                <span className="sr-only">Buscar usuarios</span>
                <Search
                  className="w-4 h-4 absolute left-3 top-3 text-ink-subtle pointer-events-none"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <Field
                  type="search"
                  placeholder="Buscar por nombre o correo"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  className="pl-9"
                />
              </label>
            </header>

            <DataTable className="min-w-[880px]">
              <DataTableHead>
                <tr>
                  <DataTableHeaderCell>Usuario</DataTableHeaderCell>
                  <DataTableHeaderCell>Rol</DataTableHeaderCell>
                  <DataTableHeaderCell>Estado</DataTableHeaderCell>
                  <DataTableHeaderCell>Último acceso</DataTableHeaderCell>
                  <DataTableHeaderCell align="right">
                    <span className="sr-only">Acciones</span>
                  </DataTableHeaderCell>
                </tr>
              </DataTableHead>

              <DataTableBody>
                {filteredUsers.length === 0 ? (
                  <DataTableRow>
                    <DataTableCell
                      colSpan={5}
                      className="py-10 text-center text-[13px] leading-[18px] text-ink-muted"
                    >
                      No encontramos usuarios con ese filtro.
                    </DataTableCell>
                  </DataTableRow>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelf = u.id === currentUser.id;
                    const isMenuOpen = openMenuUserId === u.id;

                    return (
                      <DataTableRow key={u.id} className="whitespace-nowrap">
                        <DataTableCell>
                          <div className="flex items-center gap-3">
                            <span className="user-avatar">
                              {getInitials(u.full_name)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 font-bold text-ink">
                                <span>{u.full_name}</span>
                                {isSelf && <Badge tone="info">Vos</Badge>}
                              </div>
                              <div className="text-[13px] leading-[18px] text-ink-muted">
                                {u.email}
                              </div>
                            </div>
                          </div>
                        </DataTableCell>

                        <DataTableCell>
                          <Select
                            controlSize="sm"
                            aria-label={`Rol de ${u.full_name}`}
                            disabled={isSelf}
                            value={u.role}
                            onChange={(e) =>
                              handleRoleChange(u.id, e.target.value as UserRole)
                            }
                            className="w-auto min-w-[148px]"
                          >
                            <option value="admin">Administrador</option>
                            <option value="operator">Operador</option>
                            <option value="viewer">Solo lectura</option>
                          </Select>
                        </DataTableCell>

                        <DataTableCell>
                          {u.is_active ? (
                            <Badge tone="success">
                              <Check
                                className="w-3.5 h-3.5 shrink-0"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                              Activo
                            </Badge>
                          ) : (
                            <Badge tone="neutral">Suspendido</Badge>
                          )}
                        </DataTableCell>

                        <DataTableCell className="text-ink-muted">
                          {formatShortAccessDateAr(u.last_login_at, true)}
                        </DataTableCell>

                        <DataTableCell align="right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setResetError(null);
                                setResetPwd("");
                                setResetTarget(u);
                              }}
                            >
                              Restablecer clave
                            </Button>

                            {!isSelf && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="min-w-[84px]"
                                  onClick={() => handleToggleActive(u)}
                                >
                                  {u.is_active ? "Suspender" : "Activar"}
                                </Button>

                                <div className="relative" data-user-menu>
                                  <button
                                    type="button"
                                    aria-label={`Más acciones de ${u.full_name}`}
                                    aria-expanded={isMenuOpen}
                                    onClick={() =>
                                      setOpenMenuUserId((prev) =>
                                        prev === u.id ? null : u.id
                                      )
                                    }
                                    className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                  >
                                    <MoreVertical
                                      className="w-4 h-4"
                                      strokeWidth={1.9}
                                      aria-hidden="true"
                                    />
                                  </button>

                                  {isMenuOpen && (
                                    <Card
                                      as="div"
                                      role="menu"
                                      className="absolute right-0 top-full mt-1 z-30 min-w-[184px] p-1.5 rounded-md shadow-md flex flex-col gap-0.5"
                                    >
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenMenuUserId(null);
                                          setUserToDelete(u);
                                        }}
                                        className="w-full flex items-center gap-2 px-3 py-2 rounded-sm text-left text-[13px] leading-[18px] font-medium text-danger-fg hover:bg-danger-bg cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                      >
                                        <Trash2
                                          className="w-4 h-4 shrink-0"
                                          strokeWidth={1.9}
                                          aria-hidden="true"
                                        />
                                        Eliminar usuario
                                      </button>
                                    </Card>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        </DataTableCell>
                      </DataTableRow>
                    );
                  })
                )}
              </DataTableBody>
            </DataTable>
          </Card>
        </>
      ) : (
        /* Pestaña Actividad */
        <>
          <Card
            as="section"
            aria-label="Filtros de actividad"
            className="px-5 py-4 flex flex-wrap gap-4 items-end"
          >
            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink min-w-[184px]">
              <span>Evento</span>
              <Select
                value={eventFilter}
                onChange={(e) =>
                  setEventFilter(e.target.value as ActivityEventGroup)
                }
                className="font-normal"
              >
                <option value="all">Todos</option>
                <option value="logins">Inicios de sesión</option>
                <option value="failed">Intentos fallidos</option>
                <option value="users">Cambios de usuarios</option>
                <option value="passwords">Contraseñas</option>
              </Select>
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink min-w-[260px]">
              <span>Persona</span>
              <Field
                type="search"
                placeholder="Correo"
                value={personSearch}
                onChange={(e) => setPersonSearch(e.target.value)}
                className="font-normal"
              />
            </label>

            {hasActivityFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEventFilter("all");
                  setPersonSearch("");
                }}
              >
                Limpiar filtros
              </Button>
            )}

            <span className="ml-auto text-[13px] leading-[18px] text-ink-muted">
              Últimos{" "}
              <strong className="tabular-nums text-ink font-semibold">
                {fmtIntAr(auditLogs.length)}
              </strong>{" "}
              eventos
            </span>
          </Card>

          <Card as="section" className="p-0 overflow-hidden">
            <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
              <div className="flex-1 min-w-[260px]">
                <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                  Actividad de accesos
                </h2>
                <p className="text-[14px] leading-[20px] text-ink-muted">
                  Quién entró, quién cambió qué y cuándo. Los intentos fallidos
                  se marcan en rojo.
                </p>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSubTab("users")}
              >
                Ver usuarios
              </Button>
            </header>

            <DataTable className="min-w-[840px]">
              <DataTableHead>
                <tr>
                  <DataTableHeaderCell>Fecha</DataTableHeaderCell>
                  <DataTableHeaderCell>Evento</DataTableHeaderCell>
                  <DataTableHeaderCell>Quién</DataTableHeaderCell>
                  <DataTableHeaderCell>Sobre</DataTableHeaderCell>
                  <DataTableHeaderCell>Detalle</DataTableHeaderCell>
                </tr>
              </DataTableHead>

              <DataTableBody>
                {filteredAuditLogs.length === 0 ? (
                  <DataTableRow>
                    <DataTableCell
                      colSpan={5}
                      className="py-10 text-center text-[13px] leading-[18px] text-ink-muted"
                    >
                      No hay eventos registrados con este filtro.
                    </DataTableCell>
                  </DataTableRow>
                ) : (
                  filteredAuditLogs.map((log) => {
                    const badge = ACTION_BADGES[log.action] || {
                      label: log.action,
                      tone: "neutral" as const,
                    };

                    return (
                      <DataTableRow key={log.id} className="whitespace-nowrap">
                        <DataTableCell className="text-ink-muted tabular-nums">
                          {formatShortAccessDateAr(log.created_at, false)}
                        </DataTableCell>
                        <DataTableCell>
                          <Badge tone={badge.tone}>{badge.label}</Badge>
                        </DataTableCell>
                        <DataTableCell>
                          <span className="font-bold text-ink">
                            {log.actor_email || "—"}
                          </span>
                        </DataTableCell>
                        <DataTableCell>
                          {log.target_email || "—"}
                        </DataTableCell>
                        <DataTableCell className="text-ink-muted whitespace-normal max-w-[360px]">
                          {formatAuditDetail(log)}
                        </DataTableCell>
                      </DataTableRow>
                    );
                  })
                )}
              </DataTableBody>
            </DataTable>
          </Card>
        </>
      )}

      {/* Modal: Nuevo usuario (rol con radiogroup de 3 opciones) */}
      <ModalDialog
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        ariaLabelledBy="new-user-modal-title"
        initialFocusRef={newNameInputRef}
        disabledClose={isSavingNew}
        maxWidthClassName="max-w-[600px]"
      >
        <header className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="new-user-modal-title"
              className="font-display text-[22px] leading-[28px] font-semibold text-ink"
            >
              Nuevo usuario
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted mt-1">
              Va a poder entrar a Lead Manager con su correo y la contraseña
              inicial.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            disabled={isSavingNew}
            onClick={() => setIsCreateOpen(false)}
            className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </header>

        {createError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-sm bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-start gap-2"
          >
            <AlertTriangle
              className="w-4 h-4 shrink-0 mt-0.5"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span>{createError}</span>
          </div>
        )}

        <form onSubmit={handleCreateUser} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Nombre completo</span>
              <Field
                ref={newNameInputRef}
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ej. Laura Gómez"
                className="font-normal"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Correo</span>
              <Field
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="laura@latincoming.com"
                className="font-normal"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Contraseña inicial</span>
            <Field
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="font-normal"
            />
            <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
              Pedile que la cambie en su primer ingreso.
            </span>
          </label>

          <div
            role="radiogroup"
            aria-label="Rol"
            className="flex flex-col gap-1.5"
          >
            <span className="text-[13px] leading-[18px] font-semibold text-ink">
              Rol
            </span>
            <div className="flex flex-col gap-2">
              {ROLE_OPTIONS.map((opt, idx) => {
                const isSelected = newRole === opt.value;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      roleButtonRefs.current[idx] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setNewRole(opt.value)}
                    onKeyDown={(e) => handleRoleKeyDown(e, idx)}
                    className={cn(
                      "role-option",
                      isSelected && "role-option-active"
                    )}
                  >
                    <span className="role-radio-dot" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-[14px] leading-[20px] font-bold text-ink">
                        {opt.label}
                      </span>
                      <span className="block text-[13px] leading-[18px] text-ink-muted">
                        {opt.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <footer className="flex justify-end gap-2 pt-1">
            <Button
              variant="secondary"
              size="lg"
              disabled={isSavingNew}
              onClick={() => setIsCreateOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="lg"
              type="submit"
              disabled={isSavingNew}
            >
              {isSavingNew && (
                <Loader2
                  className="w-4 h-4 shrink-0 animate-spin"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
              )}
              {isSavingNew ? "Creando…" : "Crear usuario"}
            </Button>
          </footer>
        </form>
      </ModalDialog>

      {/* Modal: Restablecer clave */}
      <ModalDialog
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        ariaLabelledBy="reset-password-modal-title"
        initialFocusRef={resetPwdInputRef}
        disabledClose={isResetting}
        maxWidthClassName="max-w-[480px]"
      >
        {resetTarget && (
          <>
            <header className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="reset-password-modal-title"
                  className="font-display text-[22px] leading-[28px] font-semibold text-ink"
                >
                  Restablecer clave
                </h2>
                <p className="text-[14px] leading-[20px] text-ink-muted mt-1">
                  Definí una nueva contraseña para{" "}
                  <strong className="font-semibold text-ink">
                    {resetTarget.full_name}
                  </strong>{" "}
                  ({resetTarget.email}).
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                disabled={isResetting}
                onClick={() => setResetTarget(null)}
                className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </header>

            {resetError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-sm bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-start gap-2"
              >
                <AlertTriangle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span>{resetError}</span>
              </div>
            )}

            <form
              onSubmit={handleResetPassword}
              className="flex flex-col gap-4"
            >
              <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                <span>Nueva contraseña</span>
                <Field
                  ref={resetPwdInputRef}
                  type="password"
                  required
                  minLength={8}
                  value={resetPwd}
                  onChange={(e) => setResetPwd(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="font-normal"
                />
                <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
                  Pedile que la cambie en su próximo ingreso.
                </span>
              </label>

              <footer className="flex justify-end gap-2 pt-1">
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={isResetting}
                  onClick={() => setResetTarget(null)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  type="submit"
                  disabled={isResetting}
                >
                  {isResetting && (
                    <Loader2
                      className="w-4 h-4 shrink-0 animate-spin"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  )}
                  {isResetting ? "Guardando…" : "Guardar clave"}
                </Button>
              </footer>
            </form>
          </>
        )}
      </ModalDialog>

      {/* Modal: Cambiar mi contraseña */}
      <ModalDialog
        isOpen={isOwnPwdOpen}
        onClose={() => setIsOwnPwdOpen(false)}
        ariaLabelledBy="own-password-modal-title"
        initialFocusRef={ownCurrentInputRef}
        disabledClose={isChangingOwn}
        maxWidthClassName="max-w-[480px]"
      >
        <header className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="own-password-modal-title"
              className="font-display text-[22px] leading-[28px] font-semibold text-ink"
            >
              Cambiar mi contraseña
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted mt-1">
              Ingresá tu contraseña actual y elegí la nueva.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            disabled={isChangingOwn}
            onClick={() => setIsOwnPwdOpen(false)}
            className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </header>

        {ownPwdError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-sm bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-start gap-2"
          >
            <AlertTriangle
              className="w-4 h-4 shrink-0 mt-0.5"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span>{ownPwdError}</span>
          </div>
        )}

        <form
          onSubmit={handleChangeOwnPassword}
          className="flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Contraseña actual</span>
            <Field
              ref={ownCurrentInputRef}
              type="password"
              required
              value={ownCurrentPwd}
              onChange={(e) => setOwnCurrentPwd(e.target.value)}
              className="font-normal"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Nueva contraseña</span>
            <Field
              type="password"
              required
              minLength={8}
              value={ownNewPwd}
              onChange={(e) => setOwnNewPwd(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="font-normal"
            />
          </label>

          <footer className="flex justify-end gap-2 pt-1">
            <Button
              variant="secondary"
              size="lg"
              disabled={isChangingOwn}
              onClick={() => setIsOwnPwdOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="lg"
              type="submit"
              disabled={isChangingOwn}
            >
              {isChangingOwn && (
                <Loader2
                  className="w-4 h-4 shrink-0 animate-spin"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
              )}
              {isChangingOwn ? "Actualizando…" : "Actualizar contraseña"}
            </Button>
          </footer>
        </form>
      </ModalDialog>

      {/* Modal: Confirmar eliminación de usuario */}
      <ModalDialog
        isOpen={Boolean(userToDelete)}
        onClose={() => setUserToDelete(null)}
        ariaLabelledBy="delete-user-modal-title"
        disabledClose={isDeletingUser}
        maxWidthClassName="max-w-[460px]"
      >
        {userToDelete && (
          <>
            <header className="flex items-start justify-between gap-4">
              <h2
                id="delete-user-modal-title"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Eliminar usuario
              </h2>
              <button
                type="button"
                aria-label="Cerrar"
                disabled={isDeletingUser}
                onClick={() => setUserToDelete(null)}
                className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </header>

            <div className="flex flex-col gap-2 text-[14px] leading-[20px] text-ink-muted">
              <p>
                Vas a eliminar a{" "}
                <strong className="font-semibold text-ink">
                  {userToDelete.full_name}
                </strong>{" "}
                ({userToDelete.email}).
              </p>
              <p>
                Se borra el usuario y su acceso. Suspender conserva su
                historial.
              </p>
            </div>

            <footer className="flex justify-end gap-2 pt-1">
              <Button
                variant="secondary"
                disabled={isDeletingUser}
                onClick={() => setUserToDelete(null)}
              >
                Cancelar
              </Button>
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={handleConfirmDeleteUser}
                className="inline-flex items-center justify-center gap-2 h-[var(--control-md)] px-[18px] rounded-md text-[14px] leading-[20px] font-semibold bg-danger-bg text-danger-fg border border-transparent hover:opacity-90 cursor-pointer disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                {isDeletingUser ? "Eliminando…" : "Eliminar usuario"}
              </button>
            </footer>
          </>
        )}
      </ModalDialog>
    </div>
  );
}
