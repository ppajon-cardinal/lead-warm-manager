"use client";

import React, { useEffect, useMemo, useState } from "react";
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
  Select,
} from "@/app/components/ui";
import {
  AlertTriangle,
  Check,
  Link2,
  Loader2,
  MessageSquare,
  Plus,
  Trash2,
  X,
} from "lucide-react";

export interface MarketingLeadsPanelProps {
  leads: MarketingLeadWithUrl[];
  sources: LeadSource[];
  defaultSalesEmail?: string;
  onRefresh: () => Promise<void> | void;
  onOpenConversation?: (leadId: string) => void;
}

const STAGE_CHIPS: Array<{
  id: CommercialStage;
  chipLabel: string;
  badgeLabel: string;
  selectLabel: string;
  tone: BadgeTone;
}> = [
  {
    id: "delivered",
    chipLabel: "Derivados",
    badgeLabel: "Derivado",
    selectLabel: "Derivado (pendiente)",
    tone: "info",
  },
  {
    id: "contacted",
    chipLabel: "En gestión",
    badgeLabel: "En gestión",
    selectLabel: "En gestión en Odoo",
    tone: "warning",
  },
  {
    id: "quoted",
    chipLabel: "Cotizados",
    badgeLabel: "Cotizado",
    selectLabel: "Cotización enviada",
    tone: "info",
  },
  {
    id: "won",
    chipLabel: "Ganados",
    badgeLabel: "Ganado",
    selectLabel: "Venta cerrada (ganada)",
    tone: "success",
  },
  {
    id: "lost",
    chipLabel: "Perdidos",
    badgeLabel: "Perdido",
    selectLabel: "Perdido en negociación",
    tone: "danger",
  },
  {
    id: "disqualified",
    chipLabel: "No califican",
    badgeLabel: "No califica",
    selectLabel: "No califica (calidad o B2C)",
    tone: "neutral",
  },
];

const STAGE_BY_ID: Record<
  CommercialStage,
  { badgeLabel: string; tone: BadgeTone }
> = {
  delivered: { badgeLabel: "Derivado", tone: "info" },
  contacted: { badgeLabel: "En gestión", tone: "warning" },
  quoted: { badgeLabel: "Cotizado", tone: "info" },
  won: { badgeLabel: "Ganado", tone: "success" },
  lost: { badgeLabel: "Perdido", tone: "danger" },
  disqualified: { badgeLabel: "No califica", tone: "neutral" },
};

const CHANNEL_LABELS: Record<MarketingLeadChannel, string> = {
  email_reply: "Respuesta a email",
  linkedin: "LinkedIn",
  whatsapp: "WhatsApp",
  fair_event: "Feria o evento",
  web: "Web",
  manual: "Carga manual",
};

const LOST_REASON_PRESETS = [
  "No respondió al equipo comercial",
  "Sin presupuesto o precio",
  "Eligió competencia",
  "Postergado para próxima temporada",
  "Fuera de perfil o viajero particular (B2C)",
  "Ya es cliente activo",
  "Otro motivo",
];

function fmtIntAr(val: number): string {
  return val.toLocaleString("es-AR");
}

function fmtAmountAr(val: number | null | undefined): string {
  if (val === null || val === undefined || Number(val) <= 0) return "—";
  const num = Number(val);
  return Number.isInteger(num)
    ? num.toLocaleString("es-AR", { maximumFractionDigits: 0 })
    : num.toLocaleString("es-AR", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      });
}

export function MarketingLeadsPanel({
  leads,
  sources,
  defaultSalesEmail = "",
  onRefresh,
  onOpenConversation,
}: MarketingLeadsPanelProps) {
  // Filtros
  const [stageFilter, setStageFilter] = useState<"all" | CommercialStage>("all");
  const [search, setSearch] = useState("");
  const [repFilter, setRepFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [channelFilter, setChannelFilter] = useState<
    "" | MarketingLeadChannel
  >("");

  // Enlace copiado
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [bannerInfo, setBannerInfo] = useState<string | null>(null);

  // Panel lateral: lead seleccionado
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(
    () => leads[0]?.id || null
  );
  const [editStage, setEditStage] = useState<CommercialStage>("delivered");
  const [editSalesEmail, setEditSalesEmail] = useState("");
  const [editAmountUsd, setEditAmountUsd] = useState("");
  const [editOdooRef, setEditOdooRef] = useState("");
  const [editLostReason, setEditLostReason] = useState("");
  const [editFeedbackNote, setEditFeedbackNote] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [leadToDelete, setLeadToDelete] =
    useState<MarketingLeadWithUrl | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Modal: registrar lead manual
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [newCountry, setNewCountry] = useState("");
  const [newSourceId, setNewSourceId] = useState("");
  const [newChannel, setNewChannel] =
    useState<MarketingLeadChannel>("whatsapp");
  const [newSalesEmail, setNewSalesEmail] = useState(defaultSalesEmail);
  const [newOdooRef, setNewOdooRef] = useState("");
  const [newNote, setNewNote] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const distinctReps = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      const email = l.delivered_to_email?.trim();
      if (email) set.add(email);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((ml) => {
      if (stageFilter !== "all" && ml.commercial_stage !== stageFilter) {
        return false;
      }
      if (repFilter && ml.delivered_to_email !== repFilter) {
        return false;
      }
      if (sourceFilter && ml.source_id !== sourceFilter) {
        return false;
      }
      if (channelFilter && ml.channel !== channelFilter) {
        return false;
      }
      if (q) {
        const hay = [
          ml.contact_name,
          ml.contact_email,
          ml.company_name,
          ml.country,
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
  }, [leads, stageFilter, repFilter, sourceFilter, channelFilter, search]);

  const selectedLead = useMemo(() => {
    if (!selectedLeadId) return null;
    return leads.find((l) => l.id === selectedLeadId) || null;
  }, [leads, selectedLeadId]);

  const populateSidePanel = (ml: MarketingLeadWithUrl) => {
    setPanelError(null);
    setSelectedLeadId(ml.id);
    setEditStage(ml.commercial_stage);
    setEditSalesEmail(ml.delivered_to_email || defaultSalesEmail || "");
    const activeAmount =
      ml.commercial_stage === "won"
        ? ml.won_amount_usd ?? ml.quoted_amount_usd
        : ml.quoted_amount_usd ?? ml.won_amount_usd;
    setEditAmountUsd(activeAmount ? String(activeAmount) : "");
    setEditOdooRef(ml.odoo_reference || "");
    setEditLostReason(ml.lost_reason || "");
    setEditFeedbackNote(ml.sales_feedback_note || "");
  };

  // Inicializar los campos del panel lateral cuando carga el primer lead
  useEffect(() => {
    if (selectedLead) {
      setEditStage(selectedLead.commercial_stage);
      setEditSalesEmail(
        selectedLead.delivered_to_email || defaultSalesEmail || ""
      );
      const activeAmount =
        selectedLead.commercial_stage === "won"
          ? selectedLead.won_amount_usd ?? selectedLead.quoted_amount_usd
          : selectedLead.quoted_amount_usd ?? selectedLead.won_amount_usd;
      setEditAmountUsd(activeAmount ? String(activeAmount) : "");
      setEditOdooRef(selectedLead.odoo_reference || "");
      setEditLostReason(selectedLead.lost_reason || "");
      setEditFeedbackNote(selectedLead.sales_feedback_note || "");
    }
  }, [selectedLead, defaultSalesEmail]);

  const handleCopyLink = async (
    ml: MarketingLeadWithUrl | null,
    key: string
  ) => {
    const target = ml || filteredLeads[0] || leads[0] || null;
    if (!target?.feedback_url) {
      setBannerInfo(
        "Registrá o elegí primero un lead para copiar su enlace público."
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(target.feedback_url);
      setCopiedKey(key);
      setBannerInfo(null);
      setTimeout(
        () => setCopiedKey((prev) => (prev === key ? null : prev)),
        2200
      );
    } catch {
      setBannerInfo("No se pudo copiar el enlace al portapapeles.");
    }
  };

  const handleClearFilters = () => {
    setStageFilter("all");
    setSearch("");
    setRepFilter("");
    setSourceFilter("");
    setChannelFilter("");
  };

  const hasFilters = Boolean(
    stageFilter !== "all" ||
      search.trim() ||
      repFilter ||
      sourceFilter ||
      channelFilter
  );

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead) return;
    setPanelError(null);

    const parsedAmount = editAmountUsd.trim()
      ? Number(editAmountUsd.replace(",", "."))
      : null;

    if (
      parsedAmount !== null &&
      (Number.isNaN(parsedAmount) || parsedAmount < 0)
    ) {
      setPanelError("Revisá el monto en USD.");
      return;
    }

    if (editStage === "won" && (!parsedAmount || parsedAmount <= 0)) {
      setPanelError("Para marcar como ganado, ingresá el monto vendido en USD.");
      return;
    }

    setIsUpdating(true);
    try {
      const quotedToSave =
        editStage === "won"
          ? selectedLead.quoted_amount_usd ?? parsedAmount
          : parsedAmount;
      const wonToSave = editStage === "won" ? parsedAmount : null;

      const res = await updateMarketingLeadStage({
        id: selectedLead.id,
        commercial_stage: editStage,
        delivered_to_email: editSalesEmail.trim(),
        quoted_amount_usd: quotedToSave,
        won_amount_usd: wonToSave,
        odoo_reference: editOdooRef.trim(),
        lost_reason:
          editStage === "lost" || editStage === "disqualified"
            ? editLostReason
            : "",
        sales_feedback_note: editFeedbackNote.trim(),
      });

      if (!res.success) {
        setPanelError(res.error || "No se pudieron guardar los cambios.");
        return;
      }

      await onRefresh();
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setIsCreating(true);
    try {
      const res = await createManualMarketingLead({
        contact_name: newName.trim(),
        contact_email: newEmail.trim(),
        company_name: newCompany.trim(),
        country: newCountry.trim(),
        source_id: newSourceId || null,
        channel: newChannel,
        delivered_to_email: newSalesEmail.trim(),
        handoff_note: newNote.trim(),
        odoo_reference: newOdooRef.trim(),
      });

      if (!res.success) {
        setModalError(res.error || "No se pudo registrar el lead.");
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
    } finally {
      setIsCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!leadToDelete) return;
    setIsDeleting(true);
    try {
      await deleteMarketingLead(leadToDelete.id);
      if (selectedLeadId === leadToDelete.id) {
        setSelectedLeadId(null);
      }
      setLeadToDelete(null);
      await onRefresh();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Encabezado */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5 max-w-[720px]">
          <div className="type-overline text-ink-subtle">Comercial</div>
          <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
            Derivados a comercial
          </h1>
          <p className="text-[14px] leading-[20px] text-ink-muted">
            Los leads que pasaron al equipo de ventas y cómo avanza cada uno en
            Odoo.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="lg"
            onClick={() => handleCopyLink(selectedLead, "header")}
          >
            {copiedKey === "header" ? (
              <>
                <Check
                  className="w-4 h-4 shrink-0 text-brand-ink"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                Enlace copiado
              </>
            ) : (
              "Copiar enlace para comercial"
            )}
          </Button>

          <Button
            variant="primary"
            size="lg"
            onClick={() => {
              setModalError(null);
              setNewSalesEmail((prev) => prev || defaultSalesEmail || "");
              setShowCreateModal(true);
            }}
          >
            <Plus
              className="w-4 h-4 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            Registrar lead manual
          </Button>
        </div>
      </header>

      {bannerInfo && (
        <div
          role="status"
          className="px-4 py-3 rounded-md bg-info-bg text-info-fg text-[13px] leading-[18px]"
        >
          {bannerInfo}
        </div>
      )}

      {/* Filtros por etapa como chips con conteos */}
      <section aria-label="Etapas" className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={stageFilter === "all"}
          onClick={() => setStageFilter("all")}
          className={cn(
            "stage-chip",
            stageFilter === "all" && "stage-chip-active"
          )}
        >
          <span>Todos</span>
          <span className="tabular-nums text-ink-muted font-medium">
            {fmtIntAr(leads.length)}
          </span>
        </button>

        {STAGE_CHIPS.map((st) => {
          const count = leads.filter(
            (l) => l.commercial_stage === st.id
          ).length;
          const isActive = stageFilter === st.id;
          return (
            <button
              key={st.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => setStageFilter(st.id)}
              className={cn("stage-chip", isActive && "stage-chip-active")}
            >
              <span>{st.chipLabel}</span>
              <span className="tabular-nums text-ink-muted font-medium">
                {fmtIntAr(count)}
              </span>
            </button>
          );
        })}
      </section>

      {/* Barra de búsqueda y filtros */}
      <Card
        as="section"
        aria-label="Filtros de búsqueda"
        className="px-5 py-4 flex flex-wrap gap-4 items-end"
      >
        <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink flex-[1_1_260px]">
          <span>Buscar</span>
          <Field
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Lead, agencia, vendedor u Odoo"
            className="font-normal"
          />
        </label>

        <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink min-w-[196px]">
          <span>Derivado a</span>
          <Select
            value={repFilter}
            onChange={(e) => setRepFilter(e.target.value)}
            className="font-normal"
          >
            <option value="">Todos los vendedores</option>
            {distinctReps.map((rep) => (
              <option key={rep} value={rep}>
                {rep}
              </option>
            ))}
          </Select>
        </label>

        <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink min-w-[164px]">
          <span>Fuente</span>
          <Select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="font-normal"
          >
            <option value="">Todas</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </label>

        <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink min-w-[164px]">
          <span>Canal</span>
          <Select
            value={channelFilter}
            onChange={(e) =>
              setChannelFilter(e.target.value as "" | MarketingLeadChannel)
            }
            className="font-normal"
          >
            <option value="">Todos</option>
            <option value="email_reply">Email</option>
            <option value="linkedin">LinkedIn</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="fair_event">Feria o evento</option>
            <option value="web">Web</option>
            <option value="manual">Carga manual</option>
          </Select>
        </label>

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={handleClearFilters}>
            Limpiar filtros
          </Button>
        )}
      </Card>

      {/* Tabla compacta (sin columna de acciones) + panel lateral GlassPanel */}
      <div className={cn(selectedLead ? "derivados-grid" : "flex flex-col")}>
        <Card as="section" className="p-0 overflow-hidden">
          <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
            <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
              Leads derivados
            </h2>
            <span className="text-[13px] leading-[18px] text-ink-muted">
              Elegí un lead para actualizar su avance
            </span>
          </header>

          <DataTable className="min-w-[700px]">
            <DataTableHead>
              <tr>
                <DataTableHeaderCell className="px-3">
                  Lead y agencia
                </DataTableHeaderCell>
                <DataTableHeaderCell className="px-3">
                  Origen y canal
                </DataTableHeaderCell>
                <DataTableHeaderCell className="px-3">
                  Derivado a
                </DataTableHeaderCell>
                <DataTableHeaderCell className="px-3">Etapa</DataTableHeaderCell>
                <DataTableHeaderCell align="right" className="px-3">
                  Monto (USD)
                </DataTableHeaderCell>
              </tr>
            </DataTableHead>

            <DataTableBody>
              {filteredLeads.length === 0 ? (
                <DataTableRow>
                  <DataTableCell
                    colSpan={5}
                    className="py-12 text-center text-[13px] leading-[18px] text-ink-muted"
                  >
                    No hay leads derivados con este filtro. Podés derivar uno
                    desde Respuestas o registrar uno manual arriba.
                  </DataTableCell>
                </DataTableRow>
              ) : (
                filteredLeads.map((ml) => {
                  const isSelected = selectedLead?.id === ml.id;
                  const stageCfg =
                    STAGE_BY_ID[ml.commercial_stage] || STAGE_BY_ID.delivered;
                  const primaryName =
                    ml.contact_name?.trim() ||
                    ml.company_name?.trim() ||
                    ml.contact_email ||
                    "Sin nombre";
                  const subAgency = [ml.company_name, ml.country]
                    .filter(Boolean)
                    .join(" · ");
                  const displayAmount =
                    ml.commercial_stage === "won" && ml.won_amount_usd
                      ? ml.won_amount_usd
                      : ml.quoted_amount_usd;

                  return (
                    <DataTableRow
                      key={ml.id}
                      tabIndex={0}
                      aria-selected={isSelected}
                      onClick={() => populateSidePanel(ml)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          populateSidePanel(ml);
                        }
                      }}
                      className={cn(
                        "cursor-pointer whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring",
                        isSelected && "bg-brand-soft hover:bg-brand-soft"
                      )}
                    >
                      <DataTableCell className="p-3 whitespace-normal">
                        <div className="font-bold text-ink">{primaryName}</div>
                        <div className="text-[13px] leading-[18px] text-ink-muted">
                          {subAgency || ml.contact_email || "—"}
                        </div>
                      </DataTableCell>

                      <DataTableCell className="p-3">
                        <div className="text-ink">
                          {ml.source_name || "Sin fuente"}
                        </div>
                        <div className="text-[13px] leading-[18px] text-ink-muted">
                          {CHANNEL_LABELS[ml.channel] || ml.channel}
                        </div>
                      </DataTableCell>

                      <DataTableCell className="p-3 text-ink-muted">
                        {ml.delivered_to_email || "—"}
                      </DataTableCell>

                      <DataTableCell className="p-3">
                        <Badge tone={stageCfg.tone}>{stageCfg.badgeLabel}</Badge>
                      </DataTableCell>

                      <DataTableCell align="right" numeric className="p-3">
                        {fmtAmountAr(displayAmount)}
                      </DataTableCell>
                    </DataTableRow>
                  );
                })
              )}
            </DataTableBody>
          </DataTable>
        </Card>

        {/* Panel lateral GlassPanel: Actualizar avance */}
        {selectedLead && (
          <GlassPanel
            as="aside"
            variant="light"
            radius="xl"
            aria-label="Actualizar avance"
            className="p-6 flex flex-col gap-4 self-start"
          >
            <div>
              <div className="type-overline text-ink-subtle">
                Actualizar avance
              </div>
              <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink mt-1">
                {selectedLead.contact_name ||
                  selectedLead.company_name ||
                  selectedLead.contact_email}
              </h2>
              <p className="text-[13px] leading-[18px] text-ink-muted">
                {[
                  selectedLead.company_name,
                  selectedLead.delivered_to_email
                    ? `derivado a ${selectedLead.delivered_to_email}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>

            {panelError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-sm bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-start gap-2"
              >
                <AlertTriangle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span>{panelError}</span>
              </div>
            )}

            <form onSubmit={handleEditSubmit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                <span>Etapa</span>
                <Select
                  value={editStage}
                  onChange={(e) =>
                    setEditStage(e.target.value as CommercialStage)
                  }
                  className="font-normal"
                >
                  {STAGE_CHIPS.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.selectLabel}
                    </option>
                  ))}
                </Select>
              </label>

              <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                <span>
                  {editStage === "won"
                    ? "Monto vendido (USD)"
                    : "Monto cotizado o vendido (USD)"}
                </span>
                <Field
                  type="number"
                  min={0}
                  step="0.01"
                  required={editStage === "won"}
                  value={editAmountUsd}
                  onChange={(e) => setEditAmountUsd(e.target.value)}
                  placeholder="0,00"
                  className="font-normal tabular-nums"
                />
              </label>

              {(editStage === "lost" || editStage === "disqualified") && (
                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>Motivo</span>
                  <Select
                    value={editLostReason}
                    onChange={(e) => setEditLostReason(e.target.value)}
                    className="font-normal"
                  >
                    <option value="">Elegir motivo…</option>
                    {LOST_REASON_PRESETS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </label>
              )}

              <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                <span>Referencia de Odoo</span>
                <Field
                  value={editOdooRef}
                  onChange={(e) => setEditOdooRef(e.target.value)}
                  placeholder="OP-1042"
                  className="font-normal"
                />
                <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
                  Opcional
                </span>
              </label>

              <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                <span>Derivado a (email comercial)</span>
                <Field
                  type="email"
                  value={editSalesEmail}
                  onChange={(e) => setEditSalesEmail(e.target.value)}
                  placeholder="vendedor@latincoming.com"
                  className="font-normal"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                <span>Comentarios del vendedor</span>
                <textarea
                  rows={4}
                  value={editFeedbackNote}
                  onChange={(e) => setEditFeedbackNote(e.target.value)}
                  placeholder="Contexto de lo que pidió el cliente o cómo avanza"
                  className="w-full px-3 py-2.5 border border-border-strong rounded-md bg-surface text-ink placeholder:text-ink-subtle font-normal text-[14px] leading-[20px] resize-y focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                />
              </label>

              <div className="flex gap-2">
                <Button
                  variant="primary"
                  type="submit"
                  disabled={isUpdating}
                  className="flex-1"
                >
                  {isUpdating && (
                    <Loader2
                      className="w-4 h-4 shrink-0 animate-spin"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  )}
                  {isUpdating ? "Guardando…" : "Guardar cambios"}
                </Button>
                <Button
                  variant="secondary"
                  disabled={isUpdating}
                  onClick={() => setSelectedLeadId(null)}
                >
                  Cerrar
                </Button>
              </div>
            </form>

            <div className="flex flex-col items-start gap-1 pt-1 border-t border-border">
              <Button
                variant="ghost"
                size="sm"
                className="-ml-3"
                onClick={() => handleCopyLink(selectedLead, selectedLead.id)}
              >
                {copiedKey === selectedLead.id ? (
                  <>
                    <Check
                      className="w-4 h-4 shrink-0"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    Enlace copiado
                  </>
                ) : (
                  <>
                    <Link2
                      className="w-4 h-4 shrink-0"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    Copiar enlace público para el vendedor
                  </>
                )}
              </Button>

              {selectedLead.lead_id && onOpenConversation && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="-ml-3"
                  onClick={() => onOpenConversation(selectedLead.lead_id!)}
                >
                  <MessageSquare
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  Abrir conversación original
                </Button>
              )}

              <button
                type="button"
                onClick={() => setLeadToDelete(selectedLead)}
                className="-ml-3 inline-flex items-center gap-2 h-[var(--control-sm)] px-3 rounded-sm text-[13px] leading-[18px] font-semibold text-danger-fg hover:bg-danger-bg cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <Trash2
                  className="w-4 h-4 shrink-0"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                Eliminar registro
              </button>
            </div>
          </GlassPanel>
        )}
      </div>

      {/* Modal: Registrar lead manual */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-manual-lead-title"
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
        >
          <Card
            as="div"
            className="w-full max-w-lg rounded-xl shadow-lg p-6 flex flex-col gap-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3
                id="create-manual-lead-title"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Registrar lead manual
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana"
                disabled={isCreating}
                onClick={() => setShowCreateModal(false)}
                className="w-8 h-8 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-sm bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-start gap-2"
              >
                <AlertTriangle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>Nombre del contacto</span>
                  <Field
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ej. Laura Gómez"
                    className="font-normal"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>
                    Agencia{" "}
                    <span className="font-normal text-ink-muted">
                      (opcional)
                    </span>
                  </span>
                  <Field
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    placeholder="Ej. Patagonia Travel"
                    className="font-normal"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>
                    Email del contacto{" "}
                    <span className="font-normal text-ink-muted">
                      (opcional)
                    </span>
                  </span>
                  <Field
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="contacto@agencia.com"
                    className="font-normal"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>
                    País{" "}
                    <span className="font-normal text-ink-muted">
                      (opcional)
                    </span>
                  </span>
                  <Field
                    value={newCountry}
                    onChange={(e) => setNewCountry(e.target.value)}
                    placeholder="Ej. España, EE. UU."
                    className="font-normal"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>Fuente de origen</span>
                  <Select
                    value={newSourceId}
                    onChange={(e) => setNewSourceId(e.target.value)}
                    className="font-normal"
                  >
                    <option value="">Sin fuente específica</option>
                    {sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>Canal</span>
                  <Select
                    value={newChannel}
                    onChange={(e) =>
                      setNewChannel(e.target.value as MarketingLeadChannel)
                    }
                    className="font-normal"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="fair_event">Feria o evento</option>
                    <option value="linkedin">LinkedIn</option>
                    <option value="web">Web</option>
                    <option value="manual">Carga manual</option>
                  </Select>
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>Derivado a (email comercial)</span>
                  <Field
                    type="email"
                    required
                    value={newSalesEmail}
                    onChange={(e) => setNewSalesEmail(e.target.value)}
                    placeholder="vendedor@latincoming.com"
                    className="font-normal"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>
                    Referencia de Odoo{" "}
                    <span className="font-normal text-ink-muted">
                      (opcional)
                    </span>
                  </span>
                  <Field
                    value={newOdooRef}
                    onChange={(e) => setNewOdooRef(e.target.value)}
                    placeholder="Ej. OP-1042"
                    className="font-normal"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                <span>
                  Nota para comercial{" "}
                  <span className="font-normal text-ink-muted">(opcional)</span>
                </span>
                <Field
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="Contexto de lo que pidió el cliente…"
                  className="font-normal"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  disabled={isCreating}
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancelar
                </Button>
                <Button variant="primary" type="submit" disabled={isCreating}>
                  {isCreating && (
                    <Loader2
                      className="w-4 h-4 shrink-0 animate-spin"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  )}
                  {isCreating ? "Guardando…" : "Registrar lead"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Modal: Confirmar eliminación de registro derivado */}
      {leadToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-marketing-lead-title"
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
        >
          <Card
            as="div"
            className="w-full max-w-md rounded-xl shadow-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3
                id="delete-marketing-lead-title"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Eliminar registro derivado
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana"
                disabled={isDeleting}
                onClick={() => setLeadToDelete(null)}
                className="w-8 h-8 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

            <p className="text-[14px] leading-[20px] text-ink-muted">
              Vas a quitar a{" "}
              <strong className="font-semibold text-ink">
                {leadToDelete.company_name || leadToDelete.contact_name}
              </strong>{" "}
              del listado de derivados a comercial.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                disabled={isDeleting}
                onClick={() => setLeadToDelete(null)}
              >
                Cancelar
              </Button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center justify-center gap-2 h-[var(--control-md)] px-[18px] rounded-md text-[14px] leading-[20px] font-semibold bg-danger-bg text-danger-fg border border-transparent hover:opacity-90 cursor-pointer disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                {isDeleting ? "Eliminando…" : "Eliminar"}
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
