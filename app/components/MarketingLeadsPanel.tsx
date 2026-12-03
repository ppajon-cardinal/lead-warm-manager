"use client";

import React, { useMemo, useState } from "react";
import {
  createManualMarketingLead,
  updateMarketingLeadStage,
  deleteMarketingLead,
  type MarketingLeadWithUrl,
} from "@/app/actions/marketing-roi";
import {
  type CommercialStage,
  type LeadSource,
  type MarketingLeadChannel,
} from "@/types/database";
import {
  Plus,
  Search,
  Copy,
  Check,
  Pencil,
  Trash2,
  MessageSquare,
  X,
  Loader2,
  UserCheck,
  DollarSign,
  ExternalLink,
} from "lucide-react";

interface MarketingLeadsPanelProps {
  leads: MarketingLeadWithUrl[];
  sources: LeadSource[];
  defaultSalesEmail?: string;
  onRefresh: () => Promise<void> | void;
  onOpenConversation?: (leadId: string) => void;
}

const STAGE_META: Record<
  CommercialStage,
  { label: string; badgeCls: string }
> = {
  delivered: {
    label: "Derivado",
    badgeCls: "bg-purple-50 text-purple-700 border-purple-200",
  },
  contacted: {
    label: "En gestión Odoo",
    badgeCls: "bg-sky-50 text-sky-700 border-sky-200",
  },
  quoted: {
    label: "Cotizado",
    badgeCls: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  won: {
    label: "Venta Cerrada",
    badgeCls: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  lost: {
    label: "Perdido",
    badgeCls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  disqualified: {
    label: "No califica",
    badgeCls: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

const CHANNEL_LABELS: Record<MarketingLeadChannel, string> = {
  email_reply: "Respuesta Email",
  whatsapp: "WhatsApp",
  fair_event: "Feria / Evento",
  linkedin: "LinkedIn",
  web: "Web / Landing",
  manual: "Carga Manual",
};

const LOST_REASON_PRESETS = [
  "No respondió al equipo comercial",
  "Sin presupuesto / precio",
  "Eligió competencia",
  "Postergado / Próxima temporada",
  "Fuera de target / Viajero particular (B2C)",
  "Ya es cliente activo",
  "Otro motivo",
];

export function MarketingLeadsPanel({
  leads,
  sources,
  defaultSalesEmail = "",
  onRefresh,
  onOpenConversation,
}: MarketingLeadsPanelProps) {
  const [stageFilter, setStageFilter] = useState<"all" | CommercialStage>("all");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modal crear manual
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [newCountry, setNewCountry] = useState("");
  const [newSourceId, setNewSourceId] = useState("");
  const [newChannel, setNewChannel] = useState<MarketingLeadChannel>("whatsapp");
  const [newSalesEmail, setNewSalesEmail] = useState(defaultSalesEmail);
  const [newOdooRef, setNewOdooRef] = useState("");
  const [newNote, setNewNote] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Modal editar etapa comercial
  const [editingLead, setEditingLead] = useState<MarketingLeadWithUrl | null>(null);
  const [editStage, setEditStage] = useState<CommercialStage>("delivered");
  const [editSalesEmail, setEditSalesEmail] = useState("");
  const [editQuotedUsd, setEditQuotedUsd] = useState("");
  const [editWonUsd, setEditWonUsd] = useState("");
  const [editOdooRef, setEditOdooRef] = useState("");
  const [editLostReason, setEditLostReason] = useState("");
  const [editFeedbackNote, setEditFeedbackNote] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);

  const filteredLeads = useMemo(() => {
    return leads.filter((ml) => {
      if (stageFilter !== "all" && ml.commercial_stage !== stageFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [
          ml.contact_name,
          ml.contact_email,
          ml.company_name,
          ml.delivered_to_email,
          ml.odoo_reference,
          ml.source_name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, stageFilter, search]);

  const openEditModal = (ml: MarketingLeadWithUrl) => {
    setFormError(null);
    setEditingLead(ml);
    setEditStage(ml.commercial_stage);
    setEditSalesEmail(ml.delivered_to_email || defaultSalesEmail || "");
    setEditQuotedUsd(ml.quoted_amount_usd ? String(ml.quoted_amount_usd) : "");
    setEditWonUsd(ml.won_amount_usd ? String(ml.won_amount_usd) : "");
    setEditOdooRef(ml.odoo_reference || "");
    setEditLostReason(ml.lost_reason || "");
    setEditFeedbackNote(ml.sales_feedback_note || "");
  };

  const handleCopyLink = async (ml: MarketingLeadWithUrl) => {
    try {
      await navigator.clipboard.writeText(ml.feedback_url);
      setCopiedId(ml.id);
      setTimeout(() => setCopiedId((prev) => (prev === ml.id ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setIsCreating(true);
    const res = await createManualMarketingLead({
      contact_name: newName,
      contact_email: newEmail,
      company_name: newCompany,
      country: newCountry,
      source_id: newSourceId || null,
      channel: newChannel,
      delivered_to_email: newSalesEmail,
      handoff_note: newNote,
      odoo_reference: newOdooRef,
    });
    setIsCreating(false);

    if (!res.success) {
      setFormError(res.error || "No se pudo registrar el lead.");
      return;
    }

    setShowCreateModal(false);
    setNewName("");
    setNewEmail("");
    setNewCompany("");
    setNewCountry("");
    setNewOdooRef("");
    setNewNote("");
    await onRefresh();
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLead) return;
    setFormError(null);
    setIsUpdating(true);

    const res = await updateMarketingLeadStage({
      id: editingLead.id,
      commercial_stage: editStage,
      delivered_to_email: editSalesEmail,
      quoted_amount_usd: editQuotedUsd ? Number(editQuotedUsd) : null,
      won_amount_usd: editWonUsd ? Number(editWonUsd) : null,
      odoo_reference: editOdooRef,
      lost_reason: editLostReason,
      sales_feedback_note: editFeedbackNote,
    });

    setIsUpdating(false);
    if (!res.success) {
      setFormError(res.error || "Error al guardar.");
      return;
    }

    setEditingLead(null);
    await onRefresh();
  };

  const handleDelete = async (ml: MarketingLeadWithUrl) => {
    if (
      !confirm(
        `¿Eliminar el registro de Lead "${ml.company_name || ml.contact_name}" del conteo de Marketing?`
      )
    ) {
      return;
    }
    await deleteMarketingLead(ml.id);
    await onRefresh();
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            onClick={() => setStageFilter("all")}
            className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
              stageFilter === "all"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Todos ({leads.length})
          </button>
          {(Object.keys(STAGE_META) as CommercialStage[]).map((st) => {
            const count = leads.filter((l) => l.commercial_stage === st).length;
            return (
              <button
                key={st}
                onClick={() => setStageFilter(st)}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  stageFilter === st
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {STAGE_META[st].label} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar lead, vendedor, Odoo..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs w-56"
            />
          </div>
          <button
            onClick={() => {
              setFormError(null);
              setNewSalesEmail((prev) => prev || defaultSalesEmail || "");
              setShowCreateModal(true);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Registrar Lead Manual</span>
          </button>
        </div>
      </div>

      {/* Tabla */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Lead / Agencia</th>
                <th className="px-4 py-2.5">Origen & Canal</th>
                <th className="px-4 py-2.5">Derivado a (Comercial)</th>
                <th className="px-4 py-2.5">Etapa en Odoo / Ventas</th>
                <th className="px-4 py-2.5 text-right">Cotizado / Venta USD</th>
                <th className="px-4 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredLeads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    Todavía no hay leads entregados con este filtro. Derivá uno desde{" "}
                    <strong>Respuestas</strong> o registrá uno manual (WhatsApp / Feria / Web).
                  </td>
                </tr>
              ) : (
                filteredLeads.map((ml) => {
                  const meta = STAGE_META[ml.commercial_stage] || STAGE_META.delivered;
                  return (
                    <tr key={ml.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {ml.company_name || ml.contact_name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {ml.contact_name}
                          {ml.contact_email ? ` · ${ml.contact_email}` : ""}
                        </div>
                        {ml.handoff_note && (
                          <div className="text-[11px] text-slate-500 italic mt-0.5 line-clamp-1">
                            &quot;{ml.handoff_note}&quot;
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">
                          {ml.source_name || "Sin fuente"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {CHANNEL_LABELS[ml.channel] || ml.channel}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-mono text-[11px] text-slate-800 flex items-center gap-1">
                          <UserCheck className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                          <span>{ml.delivered_to_email || "—"}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {new Date(ml.delivered_at).toLocaleDateString("es-AR")}
                          {ml.odoo_reference ? ` · Odoo: ${ml.odoo_reference}` : ""}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeCls}`}
                        >
                          {meta.label}
                        </span>
                        {ml.lost_reason && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Motivo: {ml.lost_reason}
                          </div>
                        )}
                        {ml.sales_feedback_note && (
                          <div className="text-[11px] text-slate-500 italic mt-0.5 line-clamp-1">
                            {ml.sales_feedback_note}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right font-mono">
                        {ml.commercial_stage === "won" && ml.won_amount_usd ? (
                          <span className="font-bold text-emerald-700 text-sm">
                            USD {Number(ml.won_amount_usd).toLocaleString("en-US", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        ) : ml.quoted_amount_usd ? (
                          <span className="text-indigo-700 font-semibold">
                            Cot. USD {Number(ml.quoted_amount_usd).toLocaleString("en-US", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEditModal(ml)}
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-indigo-50 text-indigo-700 cursor-pointer"
                            title="Actualizar etapa / Venta cerrada USD"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          <button
                            onClick={() => handleCopyLink(ml)}
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                            title="Copiar enlace 1-clic para enviar al vendedor"
                          >
                            {copiedId === ml.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>

                          {ml.lead_id && onOpenConversation && (
                            <button
                              onClick={() => onOpenConversation(ml.lead_id!)}
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-blue-600 cursor-pointer"
                              title="Ver hilo completo de conversación"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                            </button>
                          )}

                          <button
                            onClick={() => handleDelete(ml)}
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                            title="Eliminar registro"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Registrar Lead Manual */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Registrar Lead Entregado a Comercial
              </h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="p-5 space-y-3 text-xs">
              {formError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-rose-700">
                  {formError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nombre contacto *
                  </label>
                  <input
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ej. Laura Gómez"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Agencia / Empresa
                  </label>
                  <input
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    placeholder="Ej. Patagonia Travel"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Email del contacto
                  </label>
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="contacto@agencia.com"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">País</label>
                  <input
                    value={newCountry}
                    onChange={(e) => setNewCountry(e.target.value)}
                    placeholder="Ej. España / USA"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Fuente de origen
                  </label>
                  <select
                    value={newSourceId}
                    onChange={(e) => setNewSourceId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 bg-white"
                  >
                    <option value="">Sin fuente específica</option>
                    {sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Canal</label>
                  <select
                    value={newChannel}
                    onChange={(e) => setNewChannel(e.target.value as MarketingLeadChannel)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 bg-white"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="fair_event">Feria / Evento</option>
                    <option value="linkedin">LinkedIn</option>
                    <option value="web">Web / Formulario</option>
                    <option value="manual">Carga Manual</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Derivado a (email Comercial) *
                  </label>
                  <input
                    type="email"
                    required
                    value={newSalesEmail}
                    onChange={(e) => setNewSalesEmail(e.target.value)}
                    placeholder="vendedor@latincoming.com"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ref. Odoo (opcional)
                  </label>
                  <input
                    value={newOdooRef}
                    onChange={(e) => setNewOdooRef(e.target.value)}
                    placeholder="Ej. OP-1042"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nota</label>
                <input
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Contexto de lo que pidió el cliente..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isCreating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Contabilizar Lead</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Actualizar Etapa Comercial / Venta Cerrada */}
      {editingLead && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Seguimiento Comercial — {editingLead.company_name || editingLead.contact_name}
                </h3>
                <a
                  href={editingLead.feedback_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-indigo-600 hover:underline inline-flex items-center gap-1 mt-0.5"
                >
                  <span>Abrir enlace público de Comercial</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <button
                onClick={() => setEditingLead(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="p-5 space-y-3 text-xs">
              {formError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Etapa Comercial (Odoo)
                  </label>
                  <select
                    value={editStage}
                    onChange={(e) => setEditStage(e.target.value as CommercialStage)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 bg-white font-semibold"
                  >
                    <option value="delivered">Derivado (pendiente)</option>
                    <option value="contacted">En gestión en Odoo</option>
                    <option value="quoted">Cotización enviada</option>
                    <option value="won">Venta Cerrada (Ganada)</option>
                    <option value="lost">Perdido en negociación</option>
                    <option value="disqualified">No califica (calidad / B2C)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ejecutivo Comercial asignado
                  </label>
                  <input
                    type="email"
                    value={editSalesEmail}
                    onChange={(e) => setEditSalesEmail(e.target.value)}
                    placeholder="vendedor@..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Monto Cotizado (USD)
                  </label>
                  <div className="relative">
                    <DollarSign className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={editQuotedUsd}
                      onChange={(e) => setEditQuotedUsd(e.target.value)}
                      placeholder="0.00"
                      className="w-full pl-7 pr-3 py-2 rounded-lg border border-slate-200"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-emerald-800 mb-1">
                    Monto Venta Cerrada (USD)
                  </label>
                  <div className="relative">
                    <DollarSign className="h-3.5 w-3.5 text-emerald-600 absolute left-2.5 top-2.5" />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required={editStage === "won"}
                      disabled={editStage !== "won"}
                      value={editWonUsd}
                      onChange={(e) => setEditWonUsd(e.target.value)}
                      placeholder={editStage === "won" ? "Obligatorio > 0" : "Solo al cerrar"}
                      className="w-full pl-7 pr-3 py-2 rounded-lg border border-slate-200 disabled:bg-slate-50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nro. Oportunidad Odoo
                  </label>
                  <input
                    value={editOdooRef}
                    onChange={(e) => setEditOdooRef(e.target.value)}
                    placeholder="Ej. OP-1042"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>

                {(editStage === "lost" || editStage === "disqualified") && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Motivo de pérdida / descarte
                    </label>
                    <select
                      value={editLostReason}
                      onChange={(e) => setEditLostReason(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 bg-white"
                    >
                      <option value="">Seleccionar motivo...</option>
                      {LOST_REASON_PRESETS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Observaciones de Comercial / Cierre
                </label>
                <input
                  value={editFeedbackNote}
                  onChange={(e) => setEditFeedbackNote(e.target.value)}
                  placeholder="Comentarios del vendedor sobre el avance o cierre..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingLead(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isUpdating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Guardar Cambios</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
