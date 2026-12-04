"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  MoreHorizontal,
  Edit2,
  Trash2,
  Linkedin,
  ArrowRight,
} from "lucide-react";
import {
  type Lead,
  type LeadStatus,
  type RelevanceTier,
} from "@/types/database";
import { ARGENTINA_TIMEZONE } from "@/lib/schedule";
import { Badge, type BadgeTone, Button, ProgressBar } from "@/app/components/ui";

interface LeadCardProps {
  lead: Lead;
  isCompact?: boolean;
  onEdit: (lead: Lead) => void;
  onDelete: (leadId: string) => void;
  onAdvanceStep?: (leadId: string, nextStep: number) => void;
  onEnrollClick?: (lead: Lead) => void;
  onOpenConversation?: (leadId: string) => void;
  onStatusChange?: (leadId: string, newStatus: LeadStatus) => void;
}

const STAGE_OPTIONS: Array<{ id: LeadStatus; label: string }> = [
  { id: "new", label: "Sin iniciar" },
  { id: "in_sequence", label: "En calentamiento" },
  { id: "replied", label: "Respondió" },
  { id: "assigned_to_sales", label: "Derivado a comercial" },
  { id: "added_to_master", label: "En base maestra" },
  { id: "unresponsive", label: "Sin respuesta" },
];

export const RELEVANCE_BADGE_CONFIG: Record<
  RelevanceTier,
  { boardLabel: string; tableLabel: string; tone: BadgeTone } | null
> = {
  high: {
    boardLabel: "Afinidad alta",
    tableLabel: "Alta",
    tone: "success",
  },
  medium: {
    boardLabel: "Afinidad media",
    tableLabel: "Media",
    tone: "info",
  },
  low: {
    boardLabel: "Afinidad baja",
    tableLabel: "Baja",
    tone: "neutral",
  },
  competitor: {
    boardLabel: "Posible DMC",
    tableLabel: "Posible DMC",
    tone: "danger",
  },
  unscored: null,
};

function getDayKeyInArg(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ARGENTINA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatNextSendLabel(iso: string | null | undefined): string {
  if (!iso) return "—";
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return "—";

  const now = new Date();
  if (target.getTime() <= now.getTime()) {
    return "Próxima tanda";
  }

  const todayKey = getDayKeyInArg(now);
  const tomorrowKey = getDayKeyInArg(new Date(now.getTime() + 86400000));
  const targetKey = getDayKeyInArg(target);

  const hhmm = new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(target);

  if (targetKey === todayKey) return `Hoy ${hhmm}`;
  if (targetKey === tomorrowKey) return `Mañana ${hhmm}`;

  const shortDate = new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIMEZONE,
    day: "numeric",
    month: "short",
  })
    .format(target)
    .replace(/[.,]/g, "");

  return `${shortDate} ${hhmm}`;
}

export function formatRelativePastLabel(
  iso: string | null | undefined,
  prefix: string
): string | null {
  if (!iso) return null;
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return null;

  const diffMins = Math.max(1, Math.round((Date.now() - target.getTime()) / 60000));
  if (diffMins < 60) {
    return `${prefix} hace ${diffMins.toLocaleString("es-AR")} min`;
  }
  const diffHours = Math.round(diffMins / 60);
  if (diffHours < 24) {
    return `${prefix} hace ${diffHours.toLocaleString("es-AR")} h`;
  }
  const diffDays = Math.round(diffHours / 24);
  if (diffDays === 1) {
    return `${prefix} hace 1 día`;
  }
  if (diffDays < 7) {
    return `${prefix} hace ${diffDays.toLocaleString("es-AR")} días`;
  }

  const shortDate = new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIMEZONE,
    day: "numeric",
    month: "short",
  })
    .format(target)
    .replace(/[.,]/g, "");

  return `${prefix} el ${shortDate}`;
}

function formatImportDayLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return null;

  const now = new Date();
  const todayKey = getDayKeyInArg(now);
  const yesterdayKey = getDayKeyInArg(new Date(now.getTime() - 86400000));
  const targetKey = getDayKeyInArg(target);

  if (targetKey === todayKey) return "Importado hoy";
  if (targetKey === yesterdayKey) return "Importado ayer";

  const shortDate = new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIMEZONE,
    day: "numeric",
    month: "short",
  })
    .format(target)
    .replace(/[.,]/g, "");

  return `Importado el ${shortDate}`;
}

export function LeadCard({
  lead,
  isCompact = true,
  onEdit,
  onDelete,
  onAdvanceStep,
  onEnrollClick,
  onOpenConversation,
  onStatusChange,
}: LeadCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData("leadId", lead.id);
    e.dataTransfer.setData("text/plain", lead.id);
    e.dataTransfer.effectAllowed = "move";
  };

  const fullName =
    [lead.first_name, lead.last_name].filter(Boolean).join(" ").trim() ||
    lead.company?.name ||
    lead.email;

  const agencySubtitle = [lead.company?.name, lead.company?.country]
    .filter(Boolean)
    .join(" · ");

  const langCode = (lead.preferred_language || "en").toUpperCase();
  const relevanceCfg =
    RELEVANCE_BADGE_CONFIG[lead.relevance_tier || "unscored"];

  // Metadato contextual real según etapa (sin inventar datos que no estén en el modelo)
  let stageMetaLine: string | null = null;
  if (lead.status === "new") {
    const parts = [
      formatImportDayLabel(lead.created_at),
      lead.source?.name || null,
    ].filter(Boolean);
    stageMetaLine = parts.length > 0 ? parts.join(" · ") : null;
  } else if (lead.status === "replied") {
    stageMetaLine = formatRelativePastLabel(lead.replied_at, "Respondió");
  } else if (lead.status === "assigned_to_sales") {
    stageMetaLine = formatRelativePastLabel(lead.updated_at, "Derivado");
  } else if (lead.status === "added_to_master") {
    stageMetaLine = lead.brevo_synced_at
      ? formatRelativePastLabel(lead.brevo_synced_at, "En Brevo")
      : null;
  } else if (lead.status === "unresponsive") {
    stageMetaLine = formatRelativePastLabel(
      lead.enrollment?.last_contacted_at || lead.updated_at,
      "Finalizó"
    );
  }

  const canAdvance =
    Boolean(onAdvanceStep) &&
    Boolean(lead.enrollment) &&
    lead.enrollment!.current_step_order < lead.enrollment!.total_steps;

  return (
    <article
      tabIndex={0}
      draggable
      onDragStart={handleDragStart}
      aria-label={fullName}
      title={lead.email}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter") {
          e.preventDefault();
          onEdit(lead);
        }
      }}
      className="group relative flex flex-col gap-2.5 p-[14px] rounded-md bg-surface border border-border shadow-sm hover:shadow-md hover:-translate-y-px transition-[box-shadow,transform] duration-150 ease-out cursor-grab active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
    >
      {/* Fila 1: Nombre + Agencia · País + Chip de idioma + Menú accesible */}
      <div className="flex justify-between items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-bold text-ink truncate">{fullName}</div>
          {agencySubtitle && (
            <div className="text-[13px] leading-[18px] text-ink-muted truncate">
              {agencySubtitle}
            </div>
          )}
          {!isCompact && (
            <div className="text-[12px] leading-[16px] text-ink-subtle truncate mt-0.5">
              {lead.email}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0" ref={menuRef}>
          <span className="pipeline-chip" title={`Idioma: ${langCode}`}>
            {langCode}
          </span>

          <button
            type="button"
            aria-label={`Acciones para ${fullName}`}
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            className={`w-6 h-6 rounded-xs flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer transition-opacity duration-150 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${
              menuOpen
                ? "opacity-100 bg-surface-muted"
                : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
            }`}
          >
            <MoreHorizontal
              className="w-4 h-4"
              strokeWidth={1.9}
              aria-hidden="true"
            />
          </button>

          {menuOpen && (
            <div
              role="menu"
              onClick={(e) => e.stopPropagation()}
              className="absolute right-2 top-9 z-30 w-52 p-1.5 rounded-md bg-surface border border-border shadow-md flex flex-col gap-0.5 text-[13px] leading-[18px]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onEdit(lead);
                }}
                className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-sm text-left text-ink hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <Edit2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span>Editar lead</span>
              </button>

              {canAdvance && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onAdvanceStep!(
                      lead.id,
                      lead.enrollment!.current_step_order + 1
                    );
                  }}
                  className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-sm text-left text-ink hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                  <ArrowRight
                    className="w-3.5 h-3.5 shrink-0"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>Avanzar al próximo paso</span>
                </button>
              )}

              {onStatusChange && (
                <>
                  <div className="my-1 h-px bg-border" />
                  <div className="px-2.5 py-1 type-overline text-ink-subtle">
                    Mover a etapa
                  </div>
                  {STAGE_OPTIONS.filter((s) => s.id !== lead.status).map((stage) => (
                    <button
                      key={stage.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onStatusChange(lead.id, stage.id);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-sm text-left text-ink hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                      {stage.label}
                    </button>
                  ))}
                </>
              )}

              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete(lead.id);
                }}
                className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-sm text-left text-danger-fg hover:bg-danger-bg cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <Trash2
                  className="w-3.5 h-3.5 shrink-0"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span>Eliminar lead</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Fila 2: Badge de afinidad + extras en vista detallada */}
      {(relevanceCfg || (!isCompact && lead.linkedin_url)) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {relevanceCfg && (
            <Badge
              tone={relevanceCfg.tone}
              title={lead.relevance_reason || undefined}
            >
              {relevanceCfg.boardLabel}
            </Badge>
          )}
          {!isCompact && lead.linkedin_url && (
            <a
              href={lead.linkedin_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 text-[12px] leading-[16px] font-medium text-brand-ink hover:underline rounded-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              <Linkedin className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
              <span>LinkedIn</span>
            </a>
          )}
        </div>
      )}

      {/* Intereses en vista detallada */}
      {!isCompact && lead.interests && lead.interests.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {lead.interests.map((tag, idx) => (
            <span
              key={idx}
              className="inline-flex items-center h-5 px-1.5 rounded-xs bg-surface-muted text-ink-muted text-[11px] leading-[16px] font-medium"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Fila 3: Progreso en secuencia activa ("En calentamiento") */}
      {lead.status === "in_sequence" && lead.enrollment && (
        <div className="flex flex-col gap-1.5">
          {!isCompact && (
            <div className="text-[12px] leading-[16px] text-ink-muted truncate">
              {lead.enrollment.cadence_name} ·{" "}
              {lead.enrollment.step_channel === "linkedin_manual"
                ? "LinkedIn"
                : "Email"}
            </div>
          )}
          <div className="flex justify-between items-baseline gap-2 text-[12px] leading-[16px]">
            <span className="text-ink-muted">
              Paso{" "}
              <strong className="tabular-nums text-ink font-bold">
                {lead.enrollment.current_step_order.toLocaleString("es-AR")} de{" "}
                {lead.enrollment.total_steps.toLocaleString("es-AR")}
              </strong>
            </span>
            <span className="tabular-nums font-bold text-ink">
              {formatNextSendLabel(lead.enrollment.next_run_at)}
            </span>
          </div>
          <ProgressBar
            value={lead.enrollment.current_step_order}
            max={lead.enrollment.total_steps}
            label="Avance de la secuencia"
            tone="olive"
            className="h-[6px]"
          />
        </div>
      )}

      {/* Metadato contextual en otras etapas */}
      {lead.status !== "in_sequence" && stageMetaLine && (
        <div className="text-[12px] leading-[16px] text-ink-muted truncate">
          {stageMetaLine}
        </div>
      )}

      {/* Acciones directas según etapa */}
      {lead.status === "new" && !lead.enrollment && onEnrollClick && (
        <Button
          variant="secondary"
          size="sm"
          className="w-full"
          onClick={(e) => {
            e.stopPropagation();
            onEnrollClick(lead);
          }}
        >
          Inscribir en secuencia
        </Button>
      )}

      {lead.status === "replied" && onOpenConversation && (
        <Button
          variant="secondary"
          size="sm"
          className="w-full"
          onClick={(e) => {
            e.stopPropagation();
            onOpenConversation(lead.id);
          }}
        >
          Abrir conversación
        </Button>
      )}
    </article>
  );
}
