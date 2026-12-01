"use client";

import React from "react";
import { type Lead } from "@/types/database";
import {
  Building2,
  Mail,
  Linkedin,
  MapPin,
  Trash2,
  Workflow,
  Edit2,
  GripVertical,
} from "lucide-react";

interface LeadCardProps {
  lead: Lead;
  isCompact?: boolean;
  onEdit: (lead: Lead) => void;
  onDelete: (leadId: string) => void;
  onAdvanceStep?: (leadId: string, nextStep: number) => void;
}

const LANGUAGE_LABELS: Record<string, { label: string; color: string }> = {
  en: { label: "EN", color: "bg-blue-50 text-blue-700 border-blue-200" },
  es: { label: "ES", color: "bg-amber-50 text-amber-700 border-amber-200" },
  pt: { label: "PT", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  de: { label: "DE", color: "bg-violet-50 text-violet-700 border-violet-200" },
  fr: { label: "FR", color: "bg-rose-50 text-rose-700 border-rose-200" },
};

export function LeadCard({
  lead,
  isCompact = true,
  onEdit,
  onDelete,
  onAdvanceStep,
}: LeadCardProps) {
  const lang = LANGUAGE_LABELS[lead.preferred_language] || LANGUAGE_LABELS.en;

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData("text/plain", lead.id);
    e.dataTransfer.effectAllowed = "move";
  };

  // Versión Ultra-Compacta (Default para colas de 300+ leads)
  if (isCompact) {
    return (
      <div
        draggable
        onDragStart={handleDragStart}
        className="group relative rounded-lg border border-slate-200 bg-white px-2.5 py-2 shadow-2xs hover:shadow-xs hover:border-indigo-300 transition-all cursor-grab active:cursor-grabbing space-y-1.5"
      >
        {/* Línea 1: Email + Idioma + Botón Editar */}
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <GripVertical className="h-3 w-3 text-slate-300 group-hover:text-slate-500 shrink-0" />
            <Mail className="h-3 w-3 text-indigo-500 shrink-0" />
            <span
              className="font-mono font-semibold text-[11px] text-slate-900 truncate"
              title={lead.email}
            >
              {lead.email}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span
              className={`px-1 py-0.2 text-[9px] font-bold rounded border uppercase ${lang.color}`}
              title={`Idioma: ${lead.preferred_language.toUpperCase()}`}
            >
              {lang.label}
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit(lead);
              }}
              className="text-slate-400 hover:text-indigo-600 transition-colors p-0.5 cursor-pointer"
              title="Editar"
            >
              <Edit2 className="h-3 w-3" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(lead.id);
              }}
              className="text-slate-400 hover:text-rose-600 transition-colors p-0.5 cursor-pointer"
              title="Eliminar"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Línea 2: Contacto & Empresa & País (todo en una sola fila limpia) */}
        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-600">
          <div className="flex items-center gap-1 truncate font-medium">
            <span className="text-slate-800 font-semibold truncate">
              {lead.first_name || lead.last_name
                ? `${lead.first_name} ${lead.last_name || ""}`.trim()
                : "Sin nombre"}
            </span>
            {lead.company?.name && (
              <>
                <span className="text-slate-300">•</span>
                <Building2 className="h-2.5 w-2.5 text-slate-400 shrink-0" />
                <span className="truncate text-slate-500">{lead.company.name}</span>
              </>
            )}
          </div>

          {lead.company?.country && (
            <span className="flex items-center gap-0.5 text-slate-400 shrink-0 text-[10px]">
              <MapPin className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate max-w-[65px]">{lead.company.country}</span>
            </span>
          )}
        </div>

        {/* Línea 3: Paso en Secuencia (solo si está en secuencia) */}
        {lead.enrollment ? (
          <div className="flex items-center justify-between gap-1 rounded bg-amber-50/90 border border-amber-200/90 px-2 py-1 text-[10px] text-amber-900">
            <div className="flex items-center gap-1 truncate font-medium">
              <Workflow className="h-3 w-3 text-amber-600 shrink-0" />
              <span className="truncate">{lead.enrollment.cadence_name}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-bold bg-amber-200/70 px-1 rounded text-[9px]">
                Paso {lead.enrollment.current_step_order}/{lead.enrollment.total_steps}
              </span>
              {onAdvanceStep &&
                lead.enrollment.current_step_order < lead.enrollment.total_steps && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onAdvanceStep(lead.id, lead.enrollment!.current_step_order + 1);
                    }}
                    className="text-amber-900 hover:text-amber-950 font-bold underline cursor-pointer text-[9px]"
                  >
                    +1 Paso
                  </button>
                )}
            </div>
          </div>
        ) : lead.interests && lead.interests.length > 0 ? (
          /* En fila compacta si no tiene secuencia, mostramos tags discretos */
          <div className="flex flex-wrap gap-1 pt-0.5">
            {lead.interests.slice(0, 2).map((tag, i) => (
              <span
                key={i}
                className="rounded bg-slate-100 px-1 py-0.2 text-[9px] text-slate-600 font-medium"
              >
                {tag}
              </span>
            ))}
            {lead.interests.length > 2 && (
              <span className="text-[9px] text-slate-400">
                +{lead.interests.length - 2}
              </span>
            )}
          </div>
        ) : null}
      </div>
    );
  }

  // Versión Detallada Expandida (Opcional si el usuario cambia el switch de vista)
  return (
    <div
      draggable
      onDragStart={handleDragStart}
      className="group relative rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs hover:shadow-md hover:border-indigo-300 transition-all cursor-grab active:cursor-grabbing space-y-2.5"
    >
      {/* 1. Email Principal & Idioma */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <GripVertical className="h-3.5 w-3.5 text-slate-300 group-hover:text-slate-500 shrink-0" />
          <Mail className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
          <span
            className="font-mono font-semibold text-xs text-slate-900 truncate"
            title={lead.email}
          >
            {lead.email}
          </span>
        </div>

        <span
          className={`px-1.5 py-0.5 text-[9px] font-bold rounded border uppercase shrink-0 ${lang.color}`}
          title={`Idioma preferido: ${lead.preferred_language.toUpperCase()}`}
        >
          {lang.label}
        </span>
      </div>

      {/* 2. Nombre del Contacto y Empresa */}
      <div className="space-y-0.5">
        <h4 className="font-semibold text-slate-800 text-xs">
          {lead.first_name || lead.last_name ? (
            `${lead.first_name} ${lead.last_name || ""}`.trim()
          ) : (
            <span className="text-slate-400 italic">Nombre sin especificar</span>
          )}
        </h4>

        {lead.company?.name && (
          <p className="text-[11px] text-slate-600 flex items-center gap-1 font-medium">
            <Building2 className="h-3 w-3 text-slate-400 shrink-0" />
            <span className="truncate">{lead.company.name}</span>
          </p>
        )}
      </div>

      {/* 3. País de la Agencia */}
      {lead.company?.country && (
        <p className="flex items-center gap-1 text-[11px] text-slate-500">
          <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
          <span>{lead.company.country}</span>
        </p>
      )}

      {/* 4. Paso exacto en la secuencia */}
      {lead.enrollment ? (
        <div className="rounded-lg bg-amber-50/90 border border-amber-200/90 p-2 text-xs space-y-1">
          <div className="flex items-center justify-between gap-1 text-[11px]">
            <span className="flex items-center gap-1 font-semibold text-amber-900 truncate">
              <Workflow className="h-3 w-3 text-amber-600 shrink-0" />
              <span className="truncate">{lead.enrollment.cadence_name}</span>
            </span>
            <span className="rounded bg-amber-200/80 px-1.5 py-0.5 font-bold text-amber-900 text-[10px] shrink-0">
              Paso {lead.enrollment.current_step_order}/{lead.enrollment.total_steps}
            </span>
          </div>

          <div className="flex items-center justify-between text-[10px] text-amber-800 pt-0.5">
            <span className="flex items-center gap-1">
              {lead.enrollment.step_channel === "email" ? (
                <Mail className="h-3 w-3 text-amber-600" />
              ) : (
                <Linkedin className="h-3 w-3 text-blue-600" />
              )}
              <span>
                Canal: {lead.enrollment.step_channel === "email" ? "Email" : "LinkedIn"}
              </span>
            </span>

            {onAdvanceStep &&
              lead.enrollment.current_step_order < lead.enrollment.total_steps && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onAdvanceStep(lead.id, lead.enrollment!.current_step_order + 1);
                  }}
                  className="text-amber-900 hover:text-amber-950 font-bold underline cursor-pointer text-[10px]"
                >
                  +1 Paso &rarr;
                </button>
              )}
          </div>
        </div>
      ) : lead.status === "in_sequence" ? (
        <div className="rounded-lg bg-slate-50 border border-slate-200 p-1.5 text-[10px] text-slate-500 font-medium">
          Secuencia: Paso 1 (Iniciando)
        </div>
      ) : null}

      {/* 5. Intereses temáticos */}
      {lead.interests && lead.interests.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {lead.interests.map((tag, i) => (
            <span
              key={i}
              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 font-medium"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Footer Acciones */}
      <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
        <span className="text-[10px] text-slate-400 italic">Arrastra para mover</span>

        <div className="flex items-center gap-2">
          {lead.linkedin_url && (
            <a
              href={lead.linkedin_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-slate-400 hover:text-blue-600 transition-colors p-1"
              title="Perfil de LinkedIn"
            >
              <Linkedin className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onEdit(lead);
            }}
            className="text-slate-400 hover:text-indigo-600 transition-colors p-1 cursor-pointer"
            title="Editar contacto"
          >
            <Edit2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete(lead.id);
            }}
            className="text-slate-400 hover:text-rose-600 transition-colors p-1 cursor-pointer"
            title="Eliminar contacto"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
