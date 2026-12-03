"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  type Lead,
  type LeadStatus,
  type Cadence,
  type LeadSource,
  type RelevanceTier,
  type SuppressionReason,
} from "@/types/database";
import { LeadCard } from "./LeadCard";
import {
  Search,
  Filter,
  Inbox,
  Flame,
  MessageSquare,
  UserCheck,
  Database,
  Clock,
  UserPlus,
  Workflow,
  X,
  SlidersHorizontal,
  Table as TableIcon,
  LayoutGrid,
  Edit2,
  Trash2,
  ShieldAlert,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Ban,
  Send,
  Loader2,
} from "lucide-react";
import { getBrevoStatusAndLists, syncLeadsToBrevo } from "@/app/actions/brevo";
import { type BrevoList } from "@/lib/brevo";

interface KanbanBoardProps {
  leads: Lead[];
  cadences?: Cadence[];
  sources?: LeadSource[];
  onStatusChange: (leadId: string, newStatus: LeadStatus) => void;
  onDelete: (leadId: string) => void;
  onEdit: (lead: Lead) => void;
  onNewLead: () => void;
  onAdvanceStep?: (leadId: string, nextStep: number) => void;
  onEnrollInSequence?: (leadId: string, cadenceId: string) => void;
  onBulkEnroll?: (leadIds: string[], cadenceId: string) => Promise<void>;
  onBulkStatusChange?: (leadIds: string[], newStatus: LeadStatus) => Promise<void>;
  onBulkAssignSource?: (leadIds: string[], sourceId: string | null) => Promise<void>;
  onBulkDelete?: (leadIds: string[]) => Promise<void>;
  onBulkSuppress?: (leadIds: string[], reason: SuppressionReason) => Promise<void>;
  onOpenConversation?: (leadId: string) => void;
  onRefresh: () => void;
}

interface ColumnConfig {
  id: LeadStatus;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  headerBorder: string;
  badgeBg: string;
}

const COLUMNS: ColumnConfig[] = [
  {
    id: "new",
    title: "Sin Iniciar",
    subtitle: "Por entrar a secuencia",
    icon: <Inbox className="h-3.5 w-3.5 text-slate-500" />,
    headerBorder: "border-slate-400 text-slate-800",
    badgeBg: "bg-slate-200 text-slate-800",
  },
  {
    id: "in_sequence",
    title: "En Calentamiento",
    subtitle: "Secuencia activa",
    icon: <Flame className="h-3.5 w-3.5 text-amber-500" />,
    headerBorder: "border-amber-400 text-amber-900",
    badgeBg: "bg-amber-100 text-amber-900",
  },
  {
    id: "replied",
    title: "Respondió",
    subtitle: "Abrió conversación",
    icon: <MessageSquare className="h-3.5 w-3.5 text-blue-500" />,
    headerBorder: "border-blue-400 text-blue-900",
    badgeBg: "bg-blue-100 text-blue-900",
  },
  {
    id: "assigned_to_sales",
    title: "Derivado Comercial",
    subtitle: "Atención comercial",
    icon: <UserCheck className="h-3.5 w-3.5 text-purple-500" />,
    headerBorder: "border-purple-400 text-purple-900",
    badgeBg: "bg-purple-100 text-purple-900",
  },
  {
    id: "added_to_master",
    title: "En Base Maestra",
    subtitle: "Listo / Brevo",
    icon: <Database className="h-3.5 w-3.5 text-emerald-500" />,
    headerBorder: "border-emerald-400 text-emerald-900",
    badgeBg: "bg-emerald-100 text-emerald-900",
  },
  {
    id: "unresponsive",
    title: "Sin Respuesta",
    subtitle: "Secuencia finalizada",
    icon: <Clock className="h-3.5 w-3.5 text-slate-400" />,
    headerBorder: "border-slate-300 text-slate-600",
    badgeBg: "bg-slate-100 text-slate-600",
  },
];

const RELEVANCE_STYLES: Record<RelevanceTier, { label: string; cls: string }> = {
  high: { label: "Alta", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  medium: { label: "Media", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  low: { label: "Baja", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  competitor: { label: "DMC", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  unscored: { label: "—", cls: "bg-slate-50 text-slate-400 border-slate-200" },
};

const PAGE_SIZE = 50;

export function KanbanBoard({
  leads,
  cadences = [],
  sources = [],
  onStatusChange,
  onDelete,
  onEdit,
  onNewLead,
  onAdvanceStep,
  onEnrollInSequence,
  onBulkEnroll,
  onBulkStatusChange,
  onBulkAssignSource,
  onBulkDelete,
  onBulkSuppress,
  onOpenConversation,
  onRefresh,
}: KanbanBoardProps) {
  // Filtros Elásticos
  const [searchTerm, setSearchTerm] = useState("");
  const [languageFilter, setLanguageFilter] = useState<string>("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [interestFilter, setInterestFilter] = useState<string>("all");
  const [sequenceFilter, setSequenceFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [relevanceFilter, setRelevanceFilter] = useState<string>("all");

  // Opciones de vista: "table" | "compact" | "expanded"
  const [viewMode, setViewMode] = useState<"compact" | "expanded" | "table">("table");
  const [currentPage, setCurrentPage] = useState(1);

  // Selección masiva en vista tabla
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkEnrollOpen, setIsBulkEnrollOpen] = useState(false);
  const [bulkCadenceId, setBulkCadenceId] = useState<string>("");
  const [isBulkBusy, setIsBulkBusy] = useState(false);

  // Modal de envío a Brevo (Base Maestra)
  const [brevoTargetIds, setBrevoTargetIds] = useState<string[] | null>(null);
  const [brevoLists, setBrevoLists] = useState<BrevoList[]>([]);
  const [selectedBrevoListId, setSelectedBrevoListId] = useState<number | "">("");
  const [brevoLoadingLists, setBrevoLoadingLists] = useState(false);
  const [brevoError, setBrevoError] = useState<string | null>(null);
  const [brevoSyncing, setBrevoSyncing] = useState(false);

  const [draggedOverCol, setDraggedOverCol] = useState<LeadStatus | null>(null);
  const [enrollModalLead, setEnrollModalLead] = useState<Lead | null>(null);
  const [selectedCadenceId, setSelectedCadenceId] = useState<string>("");

  const availableCountries = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      if (l.company?.country) set.add(l.company.country.trim());
    });
    return Array.from(set).sort();
  }, [leads]);

  const availableInterests = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      (l.interests || []).forEach((t) => set.add(t.trim().toLowerCase()));
    });
    return Array.from(set).sort();
  }, [leads]);

  // Filtrado elástico reactivo
  const filteredLeads = useMemo(() => {
    return leads.filter((lead) => {
      if (languageFilter !== "all" && lead.preferred_language !== languageFilter) {
        return false;
      }
      if (
        countryFilter !== "all" &&
        (lead.company?.country || "").toLowerCase() !== countryFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        interestFilter !== "all" &&
        !lead.interests.some((t) => t.toLowerCase() === interestFilter.toLowerCase())
      ) {
        return false;
      }
      if (sourceFilter !== "all") {
        if (sourceFilter === "none" && lead.source_id) return false;
        if (sourceFilter !== "none" && lead.source_id !== sourceFilter) return false;
      }
      if (relevanceFilter !== "all" && (lead.relevance_tier || "unscored") !== relevanceFilter) {
        return false;
      }
      if (sequenceFilter !== "all") {
        if (sequenceFilter === "none" && lead.enrollment) return false;
        if (sequenceFilter !== "none" && lead.enrollment?.cadence_id !== sequenceFilter) {
          return false;
        }
      }
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const fullName = `${lead.first_name} ${lead.last_name || ""}`.toLowerCase();
        const email = lead.email.toLowerCase();
        const company = (lead.company?.name || "").toLowerCase();
        const country = (lead.company?.country || "").toLowerCase();
        const ig = (lead.instagram_handle || "").toLowerCase();

        const match =
          fullName.includes(term) ||
          email.includes(term) ||
          company.includes(term) ||
          country.includes(term) ||
          ig.includes(term) ||
          lead.interests.some((t) => t.toLowerCase().includes(term));

        if (!match) return false;
      }
      return true;
    });
  }, [
    leads,
    languageFilter,
    countryFilter,
    interestFilter,
    sourceFilter,
    relevanceFilter,
    sequenceFilter,
    searchTerm,
  ]);

  // Resetear paginación al cambiar filtros
  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds(new Set());
  }, [
    searchTerm,
    languageFilter,
    countryFilter,
    interestFilter,
    sourceFilter,
    relevanceFilter,
    sequenceFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / PAGE_SIZE));
  const paginatedLeads = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredLeads.slice(start, start + PAGE_SIZE);
  }, [filteredLeads, currentPage]);

  const allOnPageSelected =
    paginatedLeads.length > 0 && paginatedLeads.every((l) => selectedIds.has(l.id));

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        paginatedLeads.forEach((l) => next.delete(l.id));
      } else {
        paginatedLeads.forEach((l) => next.add(l.id));
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(filteredLeads.map((l) => l.id)));
  };

  const handleBulkEnrollConfirm = async () => {
    if (!onBulkEnroll || !bulkCadenceId || selectedIds.size === 0) return;
    setIsBulkBusy(true);
    try {
      await onBulkEnroll(Array.from(selectedIds), bulkCadenceId);
      setSelectedIds(new Set());
      setIsBulkEnrollOpen(false);
    } finally {
      setIsBulkBusy(false);
    }
  };

  const handleBulkStatus = async (status: LeadStatus) => {
    if (!onBulkStatusChange || selectedIds.size === 0) return;
    setIsBulkBusy(true);
    try {
      await onBulkStatusChange(Array.from(selectedIds), status);
      setSelectedIds(new Set());
    } finally {
      setIsBulkBusy(false);
    }
  };

  const handleBulkSource = async (sourceValue: string) => {
    if (!onBulkAssignSource || selectedIds.size === 0) return;
    setIsBulkBusy(true);
    try {
      await onBulkAssignSource(
        Array.from(selectedIds),
        sourceValue === "__none__" ? null : sourceValue
      );
      setSelectedIds(new Set());
    } finally {
      setIsBulkBusy(false);
    }
  };

  const handleBulkSuppressAction = async (reason: SuppressionReason) => {
    if (!onBulkSuppress || selectedIds.size === 0) return;
    if (
      !confirm(
        `¿Enviar ${selectedIds.size} contacto(s) a la lista de supresión (blacklist)? Nunca volverán a ser importados ni contactados.`
      )
    ) {
      return;
    }
    setIsBulkBusy(true);
    try {
      await onBulkSuppress(Array.from(selectedIds), reason);
      setSelectedIds(new Set());
    } finally {
      setIsBulkBusy(false);
    }
  };

  const handleBulkDeleteAction = async () => {
    if (!onBulkDelete || selectedIds.size === 0) return;
    if (!confirm(`¿Eliminar definitivamente ${selectedIds.size} contacto(s)?`)) return;
    setIsBulkBusy(true);
    try {
      await onBulkDelete(Array.from(selectedIds));
      setSelectedIds(new Set());
    } finally {
      setIsBulkBusy(false);
    }
  };

  const openBrevoModal = async (ids: string[]) => {
    setBrevoTargetIds(ids);
    setBrevoError(null);
    setBrevoLoadingLists(true);
    try {
      const res = await getBrevoStatusAndLists();
      if (!res.configured || res.error) {
        setBrevoError(res.error || "Brevo no está configurado.");
        setBrevoLists([]);
      } else {
        setBrevoLists(res.lists);
        const preferred =
          res.defaultListId && res.lists.some((l) => l.id === res.defaultListId)
            ? res.defaultListId
            : res.lists[0]?.id ?? "";
        setSelectedBrevoListId(preferred);
      }
    } finally {
      setBrevoLoadingLists(false);
    }
  };

  const handleBrevoSyncConfirm = async () => {
    if (!brevoTargetIds?.length || !selectedBrevoListId) return;
    setBrevoSyncing(true);
    setBrevoError(null);
    try {
      const res = await syncLeadsToBrevo(brevoTargetIds, Number(selectedBrevoListId));
      if (res.success) {
        alert(
          `Brevo sincronizado: ${res.syncedCount} subidos a Base Maestra, ${res.skippedCount} omitidos por seguridad (rebotes/bajas/MX inválido)${res.failedCount > 0 ? `, ${res.failedCount} fallos` : ""}.`
        );
        setBrevoTargetIds(null);
        setSelectedIds(new Set());
        onRefresh();
      } else {
        setBrevoError(res.errors.join(" | ") || "No se pudo sincronizar con Brevo.");
      }
    } finally {
      setBrevoSyncing(false);
    }
  };

  const handleEnrollSubmit = () => {
    if (!enrollModalLead || !selectedCadenceId || !onEnrollInSequence) return;
    onEnrollInSequence(enrollModalLead.id, selectedCadenceId);
    setEnrollModalLead(null);
    setSelectedCadenceId("");
  };

  const hasActiveFilters =
    searchTerm !== "" ||
    languageFilter !== "all" ||
    countryFilter !== "all" ||
    interestFilter !== "all" ||
    sourceFilter !== "all" ||
    relevanceFilter !== "all" ||
    sequenceFilter !== "all";

  const clearFilters = () => {
    setSearchTerm("");
    setLanguageFilter("all");
    setCountryFilter("all");
    setInterestFilter("all");
    setSourceFilter("all");
    setRelevanceFilter("all");
    setSequenceFilter("all");
  };

  return (
    <div className="flex flex-col h-full space-y-2.5 min-h-0">
      {/* Barra de Filtros Elásticos & Herramientas */}
      <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs space-y-2 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Input de Búsqueda rápida */}
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar email, @instagram, empresa, país o tags..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {/* Switch de Vistas */}
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
            <button
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                viewMode === "table"
                  ? "bg-white text-indigo-700 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Vista en tabla con selección y acciones masivas"
            >
              <TableIcon className="h-3.5 w-3.5" />
              <span>Tabla Masiva</span>
            </button>
            <button
              onClick={() => setViewMode("compact")}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                viewMode === "compact"
                  ? "bg-white text-indigo-700 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Kanban compacto"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Kanban</span>
            </button>
            <button
              onClick={() => setViewMode("expanded")}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                viewMode === "expanded"
                  ? "bg-white text-indigo-700 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Kanban detallado"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Detallado</span>
            </button>
          </div>

          <button
            onClick={onNewLead}
            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs px-3 py-1.5 rounded-lg transition-all shadow-2xs cursor-pointer shrink-0"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Nuevo Contacto</span>
          </button>
        </div>

        {/* Fila de Filtros Elásticos Dinámicos */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-1 text-slate-500 text-[11px] font-semibold mr-1">
            <Filter className="h-3 w-3" />
            <span>Filtros:</span>
          </div>

          {/* Filtro Fuente */}
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="text-[11px] font-medium text-slate-700 bg-slate-50 rounded-md border border-slate-200 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">Fuente: Todas</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {/* Filtro Afinidad */}
          <select
            value={relevanceFilter}
            onChange={(e) => setRelevanceFilter(e.target.value)}
            className="text-[11px] font-medium text-slate-700 bg-slate-50 rounded-md border border-slate-200 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">Afinidad: Todas</option>
            <option value="high">Alta (Latam)</option>
            <option value="medium">Media</option>
            <option value="low">Baja (Otras regiones)</option>
            <option value="competitor">Posible DMC</option>
            <option value="unscored">Sin evaluar</option>
          </select>

          {/* Filtro Idioma */}
          <select
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            className="text-[11px] font-medium text-slate-700 bg-slate-50 rounded-md border border-slate-200 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">Idioma: Todos</option>
            <option value="en">Inglés (EN)</option>
            <option value="es">Español (ES)</option>
            <option value="pt">Portugués (PT)</option>
            <option value="de">Alemán (DE)</option>
            <option value="fr">Francés (FR)</option>
          </select>

          {/* Filtro País */}
          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="text-[11px] font-medium text-slate-700 bg-slate-50 rounded-md border border-slate-200 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">País: Todos</option>
            {availableCountries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {/* Filtro Interés */}
          <select
            value={interestFilter}
            onChange={(e) => setInterestFilter(e.target.value)}
            className="text-[11px] font-medium text-slate-700 bg-slate-50 rounded-md border border-slate-200 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">Interés: Todos</option>
            {availableInterests.map((i) => (
              <option key={i} value={i}>
                #{i}
              </option>
            ))}
          </select>

          {/* Filtro Secuencia */}
          <select
            value={sequenceFilter}
            onChange={(e) => setSequenceFilter(e.target.value)}
            className="text-[11px] font-medium text-slate-700 bg-slate-50 rounded-md border border-slate-200 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">Secuencia: Todas</option>
            <option value="none">Sin secuencia</option>
            {cadences.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>Limpiar</span>
            </button>
          )}

          <span className="ml-auto text-[11px] font-semibold text-slate-500">
            Mostrando <strong className="text-slate-800">{filteredLeads.length}</strong> de{" "}
            {leads.length}
          </span>
        </div>
      </div>

      {/* Barra de Acciones Masivas (cuando hay filas seleccionadas en Tabla) */}
      {viewMode === "table" && selectedIds.size > 0 && (
        <div className="bg-indigo-900 text-white px-4 py-2 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm shrink-0">
          <div className="flex items-center gap-3">
            <span className="font-bold">
              {selectedIds.size} seleccionado{selectedIds.size !== 1 ? "s" : ""}
            </span>
            {selectedIds.size < filteredLeads.length && (
              <button
                onClick={selectAllFiltered}
                className="underline text-indigo-200 hover:text-white text-[11px] cursor-pointer"
              >
                Seleccionar los {filteredLeads.length} filtrados
              </button>
            )}
            <button
              onClick={() => setSelectedIds(new Set())}
              className="text-indigo-200 hover:text-white text-[11px] cursor-pointer"
            >
              Deseleccionar
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {cadences.length > 0 && (
              <button
                disabled={isBulkBusy}
                onClick={() => {
                  setBulkCadenceId(cadences[0]?.id || "");
                  setIsBulkEnrollOpen(true);
                }}
                className="flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-white font-semibold px-3 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Workflow className="h-3.5 w-3.5" />
                <span>Inscribir en Secuencia</span>
              </button>
            )}

            <select
              disabled={isBulkBusy}
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  handleBulkStatus(e.target.value as LeadStatus);
                  e.target.value = "";
                }
              }}
              className="bg-indigo-800 border border-indigo-700 text-white rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer"
            >
              <option value="" disabled>
                Cambiar Estado...
              </option>
              <option value="new">Sin Iniciar</option>
              <option value="replied">Respondió</option>
              <option value="assigned_to_sales">Derivado Comercial</option>
              <option value="added_to_master">En Base Maestra (Brevo)</option>
              <option value="unresponsive">Sin Respuesta</option>
            </select>

            {sources.length > 0 && (
              <select
                disabled={isBulkBusy}
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleBulkSource(e.target.value);
                    e.target.value = "";
                  }
                }}
                className="bg-indigo-800 border border-indigo-700 text-white rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer"
              >
                <option value="" disabled>
                  Asignar Base...
                </option>
                <option value="__none__">(Sin base / Global)</option>
                {sources.map((src) => (
                  <option key={src.id} value={src.id}>
                    {src.name}
                  </option>
                ))}
              </select>
            )}

            <button
              disabled={isBulkBusy}
              onClick={() => openBrevoModal(Array.from(selectedIds))}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-3 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              title="Subir contactos pulidos a tu lista maestra en Brevo"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Subir a Brevo</span>
            </button>

            <button
              disabled={isBulkBusy}
              onClick={() => handleBulkSuppressAction("manual_block")}
              className="flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white font-semibold px-2.5 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              title="Agregar a lista de supresión para no volver a contactar"
            >
              <Ban className="h-3.5 w-3.5" />
              <span>Blacklist</span>
            </button>

            <button
              disabled={isBulkBusy}
              onClick={handleBulkDeleteAction}
              className="flex items-center gap-1 bg-slate-700 hover:bg-slate-600 text-white font-semibold px-2.5 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Eliminar</span>
            </button>
          </div>
        </div>
      )}

      {/* VISTAS PRINCIPALES */}
      {viewMode !== "table" ? (
        <div className="flex-1 min-h-0 overflow-x-auto pb-2">
          <div className="flex h-full gap-2.5 min-w-[1200px]">
            {COLUMNS.map((col) => {
              const colLeads = filteredLeads.filter((l) => l.status === col.id);
              const isOver = draggedOverCol === col.id;

              return (
                <div
                  key={col.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDraggedOverCol(col.id);
                  }}
                  onDragLeave={() => setDraggedOverCol(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDraggedOverCol(null);
                    const leadId = e.dataTransfer.getData("leadId");
                    if (leadId) onStatusChange(leadId, col.id);
                  }}
                  className={`flex-1 flex flex-col rounded-xl border bg-slate-100/70 transition-colors min-w-[205px] ${
                    isOver ? "border-indigo-500 bg-indigo-50/40" : "border-slate-200/80"
                  }`}
                >
                  <div
                    className={`p-2.5 bg-white rounded-t-xl border-b-2 ${col.headerBorder} flex items-center justify-between shrink-0`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {col.icon}
                      <div className="truncate">
                        <h3 className="text-xs font-bold leading-tight truncate">{col.title}</h3>
                        <p className="text-[10px] text-slate-500 truncate">{col.subtitle}</p>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${col.badgeBg}`}
                    >
                      {colLeads.length}
                    </span>
                  </div>

                  <div className="flex-1 overflow-y-auto p-2 space-y-2 scrollbar-thin">
                    {colLeads.length === 0 ? (
                      <div className="h-24 flex items-center justify-center text-[11px] text-slate-400 text-center px-3 border border-dashed border-slate-200 rounded-lg">
                        Sin contactos en esta etapa
                      </div>
                    ) : (
                      colLeads.slice(0, 100).map((lead) => (
                        <div key={lead.id} className="relative">
                          <LeadCard
                            lead={lead}
                            isCompact={viewMode === "compact"}
                            onEdit={onEdit}
                            onDelete={onDelete}
                            onAdvanceStep={onAdvanceStep}
                          />

                          {col.id === "new" && !lead.enrollment && cadences.length > 0 && (
                            <button
                              onClick={() => {
                                setEnrollModalLead(lead);
                                setSelectedCadenceId(cadences[0]?.id || "");
                              }}
                              className="mt-1 w-full flex items-center justify-center gap-1 py-1 text-[10px] font-semibold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded border border-indigo-200 transition-colors cursor-pointer"
                            >
                              <Workflow className="h-3 w-3" />
                              <span>Iniciar Secuencia</span>
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* VISTA TABLA PAGINADA CON ACCIONES MASIVAS */
        <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          <div className="overflow-x-auto overflow-y-auto flex-1 scrollbar-thin">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-700 sticky top-0 z-10">
                <tr>
                  <th className="px-3 py-2.5 w-8">
                    <input
                      type="checkbox"
                      checked={allOnPageSelected}
                      onChange={toggleSelectPage}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                  </th>
                  <th className="px-3 py-2.5">Email & Validación</th>
                  <th className="px-3 py-2.5">Agencia / @IG</th>
                  <th className="px-3 py-2.5">País / Idioma</th>
                  <th className="px-3 py-2.5">Afinidad</th>
                  <th className="px-3 py-2.5">Fuente</th>
                  <th className="px-3 py-2.5">Estado</th>
                  <th className="px-3 py-2.5">Secuencia</th>
                  <th className="px-3 py-2.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {paginatedLeads.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-slate-400">
                      No hay contactos que coincidan con los filtros actuales.
                    </td>
                  </tr>
                ) : (
                  paginatedLeads.map((lead) => {
                    const rel = RELEVANCE_STYLES[lead.relevance_tier || "unscored"];
                    const isSelected = selectedIds.has(lead.id);
                    return (
                      <tr
                        key={lead.id}
                        className={`transition-colors ${
                          isSelected ? "bg-indigo-50/50" : "hover:bg-slate-50/80"
                        }`}
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(lead.id)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            {lead.validation_status === "valid_mx" ? (
                              <span title="MX Válido">
                                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                              </span>
                            ) : lead.validation_status === "invalid_mx" ||
                              lead.validation_status === "suppressed" ? (
                              <span title={`Estado: ${lead.validation_status}`}>
                                <ShieldAlert className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                              </span>
                            ) : null}
                            <span className="font-mono font-medium text-slate-900">
                              {lead.email}
                            </span>
                          </div>
                          {(lead.first_name || lead.last_name) && (
                            <div className="text-[10px] text-slate-500">
                              {`${lead.first_name} ${lead.last_name || ""}`.trim()}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-800">
                            {lead.company?.name || "—"}
                          </div>
                          {lead.instagram_handle && (
                            <a
                              href={`https://instagram.com/${lead.instagram_handle}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] text-indigo-600 hover:underline"
                            >
                              @{lead.instagram_handle}
                            </a>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <span>{lead.company?.country || "—"}</span>
                          <span className="ml-1.5 font-bold text-[10px] uppercase bg-slate-100 px-1.5 py-0.5 rounded">
                            {lead.preferred_language}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${rel.cls}`}
                            title={lead.relevance_reason || ""}
                          >
                            {rel.label}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-600">
                          <div>{lead.source?.name || "—"}</div>
                          {lead.import_batch?.name && (
                            <div className="text-[10px] text-slate-400 truncate max-w-[120px]">
                              {lead.import_batch.name}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={lead.status}
                            onChange={(e) =>
                              onStatusChange(lead.id, e.target.value as LeadStatus)
                            }
                            className="text-[11px] font-medium bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 cursor-pointer"
                          >
                            <option value="new">Sin Iniciar</option>
                            <option value="in_sequence">En Calentamiento</option>
                            <option value="replied">Respondió</option>
                            <option value="assigned_to_sales">Derivado Comercial</option>
                            <option value="added_to_master">En Base Maestra</option>
                            <option value="unresponsive">Sin Respuesta</option>
                            <option value="bounced">Rebotado</option>
                            <option value="unsubscribed">Baja</option>
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          {lead.enrollment ? (
                            <div className="flex items-center gap-1.5 text-[11px] text-amber-900 font-medium">
                              <span className="truncate max-w-[110px]">
                                {lead.enrollment.cadence_name}
                              </span>
                              <span className="bg-amber-100 text-amber-900 px-1 rounded text-[10px] font-bold">
                                {lead.enrollment.current_step_order}/
                                {lead.enrollment.total_steps}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Sin asignar</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {onOpenConversation &&
                              ["replied", "assigned_to_sales", "added_to_master"].includes(
                                lead.status
                              ) && (
                                <button
                                  onClick={() => onOpenConversation(lead.id)}
                                  className="text-blue-600 hover:text-blue-800 p-1 cursor-pointer"
                                  title="Ver conversación completa y reenviar a Comercial"
                                >
                                  <MessageSquare className="h-3.5 w-3.5" />
                                </button>
                              )}
                            {lead.brevo_synced_at ? (
                              <span
                                className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded"
                                title={`Sincronizado con Brevo el ${new Date(lead.brevo_synced_at).toLocaleDateString()}`}
                              >
                                Brevo ✓
                              </span>
                            ) : (
                              <button
                                onClick={() => openBrevoModal([lead.id])}
                                className="text-slate-400 hover:text-emerald-600 p-1 cursor-pointer"
                                title="Subir a Base Maestra (Brevo)"
                              >
                                <Send className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => onEdit(lead)}
                              className="text-slate-400 hover:text-indigo-600 p-1 cursor-pointer"
                              title="Editar"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => onDelete(lead.id)}
                              className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                              title="Eliminar"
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

          {/* Footer de Paginación */}
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 flex items-center justify-between text-xs text-slate-600 shrink-0">
            <span>
              Página <strong>{currentPage}</strong> de <strong>{totalPages}</strong> (
              {filteredLeads.length} contactos)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Anterior</span>
              </button>
              <button
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <span>Siguiente</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Inscribir Lead Individual en Secuencia */}
      {enrollModalLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Workflow className="h-4 w-4 text-indigo-600" />
                Iniciar Secuencia de Contacto
              </h3>
              <button
                onClick={() => setEnrollModalLead(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Inscribir a <strong className="text-slate-900">{enrollModalLead.email}</strong> en un
              flujo de calentamiento:
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Selecciona la secuencia:
              </label>
              <select
                value={selectedCadenceId}
                onChange={(e) => setSelectedCadenceId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                {cadences.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.steps?.length || 0} pasos)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setEnrollModalLead(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleEnrollSubmit}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
              >
                Comenzar desde Paso 1
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Inscripción Masiva en Secuencia */}
      {isBulkEnrollOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Workflow className="h-4 w-4 text-amber-600" />
                Inscripción Masiva ({selectedIds.size} contactos)
              </h3>
              <button
                onClick={() => setIsBulkEnrollOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Los contactos con estado <em>Rebotado</em>, <em>Baja</em>, <em>Respondió</em> o{" "}
              <em>MX Inválido</em> se omitirán automáticamente para proteger tu dominio.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Selecciona la secuencia de calentamiento:
              </label>
              <select
                value={bulkCadenceId}
                onChange={(e) => setBulkCadenceId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                {cadences.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.steps?.length || 0} pasos)
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setIsBulkEnrollOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isBulkBusy}
                onClick={handleBulkEnrollConfirm}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {isBulkBusy ? "Inscribiendo..." : `Inscribir ${selectedIds.size} contactos`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Subir Contactos Pulidos a Brevo (Base Maestra) */}
      {brevoTargetIds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Send className="h-4 w-4 text-emerald-600" />
                Subir a Base Maestra en Brevo ({brevoTargetIds.length})
              </h3>
              <button
                onClick={() => setBrevoTargetIds(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Solo se enviarán contactos limpios (se bloquean automáticamente rebotes, bajas, MX inválidos y blacklist) y se marcarán como <strong>En Base Maestra</strong>.
            </p>

            {brevoLoadingLists ? (
              <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                <span>Cargando listas desde tu cuenta de Brevo...</span>
              </div>
            ) : brevoError ? (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                {brevoError}
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Lista destino en Brevo:
                </label>
                <select
                  value={selectedBrevoListId}
                  onChange={(e) => setSelectedBrevoListId(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 p-2 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                >
                  {brevoLists.map((list) => (
                    <option key={list.id} value={list.id}>
                      #{list.id} — {list.name} ({list.uniqueSubscribers} contactos)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setBrevoTargetIds(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={brevoSyncing || brevoLoadingLists || !selectedBrevoListId || Boolean(brevoError)}
                onClick={handleBrevoSyncConfirm}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {brevoSyncing ? "Sincronizando..." : `Subir a Brevo`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
