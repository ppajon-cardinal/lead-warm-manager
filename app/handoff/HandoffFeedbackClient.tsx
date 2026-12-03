"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Loader2,
  DollarSign,
  Building2,
  Mail,
  Briefcase,
} from "lucide-react";
import { type CommercialStage } from "@/types/database";

interface HandoffLeadPreview {
  id: string;
  contact_name: string;
  contact_email: string | null;
  company_name: string | null;
  country: string | null;
  source_name: string | null;
  delivered_at: string;
  delivered_to_email: string | null;
  handoff_note: string | null;
  commercial_stage: CommercialStage;
  quoted_amount_usd: number | null;
  won_amount_usd: number | null;
  odoo_reference: string | null;
  lost_reason: string | null;
  sales_feedback_note: string | null;
}

const LOST_REASONS = [
  "No respondió al equipo comercial",
  "Sin presupuesto / precio",
  "Eligió competencia",
  "Postergado / Próxima temporada",
  "Fuera de target / Viajero particular (B2C)",
  "Ya es cliente activo",
  "Otro motivo",
];

export function HandoffFeedbackClient({
  token,
  preset,
}: {
  token: string;
  preset?: string;
}) {
  const [lead, setLead] = useState<HandoffLeadPreview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [stage, setStage] = useState<CommercialStage>("quoted");
  const [quotedUsd, setQuotedUsd] = useState("");
  const [wonUsd, setWonUsd] = useState("");
  const [odooRef, setOdooRef] = useState("");
  const [lostReason, setLostReason] = useState("");
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  useEffect(() => {
    let active = true;
    async function load() {
      if (!token) {
        setLoadError("Falta el token de identificación del lead.");
        setIsLoading(false);
        return;
      }
      try {
        const res = await fetch(`/api/handoff?token=${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok || !data.lead) {
          setLoadError(data.error || "Enlace inválido.");
        } else {
          const item: HandoffLeadPreview = data.lead;
          setLead(item);
          const validPresets: CommercialStage[] = [
            "contacted",
            "quoted",
            "won",
            "lost",
            "disqualified",
          ];
          if (preset && validPresets.includes(preset as CommercialStage)) {
            setStage(preset as CommercialStage);
          } else {
            setStage(item.commercial_stage === "delivered" ? "quoted" : item.commercial_stage);
          }
          setQuotedUsd(item.quoted_amount_usd ? String(item.quoted_amount_usd) : "");
          setWonUsd(item.won_amount_usd ? String(item.won_amount_usd) : "");
          setOdooRef(item.odoo_reference || "");
          setLostReason(item.lost_reason || "");
          setNote(item.sales_feedback_note || "");
        }
      } catch {
        if (active) setLoadError("No se pudo conectar con el servidor.");
      } finally {
        if (active) setIsLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [token, preset]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveMessage(null);
    try {
      const res = await fetch("/api/handoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          commercial_stage: stage,
          quoted_amount_usd: quotedUsd ? Number(quotedUsd) : null,
          won_amount_usd: wonUsd ? Number(wonUsd) : null,
          odoo_reference: odooRef || null,
          lost_reason: lostReason || null,
          sales_feedback_note: note || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setSaveMessage({
          type: "err",
          text: data.error || "No se pudo guardar el estado.",
        });
      } else {
        setSaveMessage({
          type: "ok",
          text: "¡Actualización guardada! Marketing ya ve el estado actualizado en su tablero Leads & ROI.",
        });
      }
    } catch {
      setSaveMessage({ type: "err", text: "Error de red al guardar." });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-lg overflow-hidden">
        <div className="bg-indigo-600 px-6 py-4 text-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-200">
            Latincoming · Feedback Marketing ↔ Comercial (Odoo)
          </p>
          <h1 className="text-lg font-bold mt-0.5">Actualización de Lead Derivado</h1>
        </div>

        <div className="p-6">
          {isLoading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Verificando enlace del lead...</span>
            </div>
          ) : loadError || !lead ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-2.5 text-xs text-rose-800">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{loadError || "Enlace no válido."}</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Resumen del Lead */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    {lead.company_name || lead.contact_name}
                  </span>
                  {lead.source_name && (
                    <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                      {lead.source_name}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                    {lead.contact_name}
                  </span>
                  {lead.contact_email && (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Mail className="h-3.5 w-3.5 text-slate-400" />
                      {lead.contact_email}
                    </span>
                  )}
                </div>
                {lead.handoff_note && (
                  <p className="text-[11px] text-slate-600 italic pt-1 border-t border-slate-200/70">
                    Nota de Marketing: &quot;{lead.handoff_note}&quot;
                  </p>
                )}
              </div>

              {saveMessage && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                    saveMessage.type === "ok"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border-rose-200 text-rose-800"
                  }`}
                >
                  {saveMessage.type === "ok" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                  )}
                  <span>{saveMessage.text}</span>
                </div>
              )}

              {/* Selector de etapa */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  ¿En qué estado está este lead en Odoo?
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {[
                    { value: "contacted", label: "Tomado / En contacto" },
                    { value: "quoted", label: "Cotización enviada" },
                    { value: "won", label: "Venta Cerrada (Ganada)" },
                    { value: "lost", label: "Perdido en negociación" },
                    { value: "disqualified", label: "No califica (B2C / Error)" },
                  ].map((opt) => (
                    <button
                      type="button"
                      key={opt.value}
                      onClick={() => setStage(opt.value as CommercialStage)}
                      className={`text-left px-3 py-2 rounded-lg border font-semibold cursor-pointer transition-colors ${
                        stage === opt.value
                          ? opt.value === "won"
                            ? "bg-emerald-50 border-emerald-500 text-emerald-800"
                            : opt.value === "lost" || opt.value === "disqualified"
                              ? "bg-rose-50 border-rose-400 text-rose-800"
                              : "bg-indigo-50 border-indigo-500 text-indigo-800"
                          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {(stage === "quoted" || stage === "won") && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Monto Cotizado (USD)
                    </label>
                    <div className="relative">
                      <DollarSign className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={quotedUsd}
                        onChange={(e) => setQuotedUsd(e.target.value)}
                        placeholder="Ej. 3500"
                        className="w-full pl-7 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>

                  {stage === "won" && (
                    <div>
                      <label className="block text-xs font-semibold text-emerald-800 mb-1">
                        Monto Venta Cerrada (USD) *
                      </label>
                      <div className="relative">
                        <DollarSign className="h-3.5 w-3.5 text-emerald-600 absolute left-2.5 top-2.5" />
                        <input
                          type="number"
                          min={1}
                          step="0.01"
                          required
                          value={wonUsd}
                          onChange={(e) => setWonUsd(e.target.value)}
                          placeholder="Ej. 4200"
                          className="w-full pl-7 pr-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50/40 text-xs font-bold text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(stage === "lost" || stage === "disqualified") && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Motivo principal
                  </label>
                  <select
                    value={lostReason}
                    onChange={(e) => setLostReason(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white"
                  >
                    <option value="">Seleccionar motivo...</option>
                    {LOST_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <Briefcase className="h-3.5 w-3.5 text-slate-400" />
                    Nro. Oportunidad en Odoo (opcional)
                  </label>
                  <input
                    type="text"
                    value={odooRef}
                    onChange={(e) => setOdooRef(e.target.value)}
                    placeholder="Ej. OP-1042"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Comentario breve (opcional)
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Ej. Grupo Patagonia Marzo 2027"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-700 py-2.5 text-xs font-bold text-white shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Guardar Actualización para Marketing</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
