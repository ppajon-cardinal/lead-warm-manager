"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Upload,
  Plus,
  X,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import {
  type Lead,
  type LeadStatus,
  type Cadence,
  type LeadSource,
  type SuppressionReason,
} from "@/types/database";
import { getBrevoStatusAndLists, syncLeadsToBrevo } from "@/app/actions/brevo";
import { type BrevoList } from "@/lib/brevo";
import { cn } from "@/lib/utils";
import {
  LeadCard,
  RELEVANCE_BADGE_CONFIG,
  formatNextSendLabel,
} from "./LeadCard";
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
  ProgressBar,
  SegmentedControl,
  Select,
} from "@/app/components/ui";

export interface KanbanBoardProps {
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
  onOpenImporter?: () => void;
  onRefresh: () => void;
  initialViewMode?: "compact" | "expanded" | "table";
  initialSelectedIds?: string[];
  initialDraggedOverCol?: LeadStatus | null;
}

interface ColumnConfig {
  id: LeadStatus;
  title: string;
  subtitle: string;
  dotClass: string;
  dropLabel: string;
}

const COLUMNS: ColumnConfig[] = [
  {
    id: "new",
    title: "Sin iniciar",
    subtitle: "Por entrar a secuencia",
    dotClass: "bg-ink-subtle",
    dropLabel: "Soltá acá para mover a Sin iniciar",
  },
  {
    id: "in_sequence",
    title: "En calentamiento",
    subtitle: "Secuencia activa",
    dotClass: "bg-chart-2",
    dropLabel: "Soltá acá para pasar a calentamiento",
  },
  {
    id: "replied",
    title: "Respondió",
    subtitle: "Abrió conversación",
    dotClass: "bg-info-fg",
    dropLabel: "Soltá acá para marcar como respondió",
  },
  {
    id: "assigned_to_sales",
    title: "Derivado a comercial",
    subtitle: "Atención comercial",
    dotClass: "bg-olive",
    dropLabel: "Soltá acá para derivar a comercial",
  },
  {
    id: "added_to_master",
    title: "En base maestra",
    subtitle: "Lista en Brevo",
    dotClass: "bg-success-fg",
    dropLabel: "Soltá acá para mover a base maestra",
  },
  {
    id: "unresponsive",
    title: "Sin respuesta",
    subtitle: "Secuencia finalizada",
    dotClass: "bg-ink",
    dropLabel: "Soltá acá para marcar sin respuesta",
  },
];

const STATUS_BADGE_CONFIG: Record<
  LeadStatus,
  { label: string; tone: BadgeTone }
> = {
  new: { label: "Sin iniciar", tone: "neutral" },
  in_sequence: { label: "En calentamiento", tone: "warning" },
  replied: { label: "Respondió", tone: "info" },
  assigned_to_sales: { label: "Derivado a comercial", tone: "brand-soft" },
  added_to_master: { label: "En base maestra", tone: "success" },
  unresponsive: { label: "Sin respuesta", tone: "neutral" },
  bounced: { label: "Rebotado", tone: "danger" },
  unsubscribed: { label: "Dado de baja", tone: "neutral" },
};

const PAGE_SIZE = 50;

function formatInt(value: number): string {
  return Math.round(value).toLocaleString("es-AR");
}

function buildPaginationItems(
  current: number,
  total: number
): Array<number | "ellipsis"> {
  if (total <= 6) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const items: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, Math.max(3, current + 1));

  if (start > 2) items.push("ellipsis");
  for (let p = start; p <= end; p++) {
    items.push(p);
  }
  if (end < total - 1) items.push("ellipsis");
  items.push(total);
  return items;
}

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
  onOpenImporter,
  onRefresh,
  initialViewMode = "table",
  initialSelectedIds,
  initialDraggedOverCol = null,
}: KanbanBoardProps) {
  // Filtros elásticos
  const [searchTerm, setSearchTerm] = useState("");
  const [languageFilter, setLanguageFilter] = useState<string>("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [interestFilter, setInterestFilter] = useState<string>("all");
  const [sequenceFilter, setSequenceFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [relevanceFilter, setRelevanceFilter] = useState<string>("all");

  // Opciones de vista: "table" | "compact" | "expanded"
  const [viewMode, setViewMode] = useState<"compact" | "expanded" | "table">(
    initialViewMode
  );
  const [currentPage, setCurrentPage] = useState(1);

  // Límite visible por columna en el tablero (por defecto PAGE_SIZE = 50, ampliable con «Ver N más»)
  const [columnLimits, setColumnLimits] = useState<Record<string, number>>({});

  // Selección masiva en vista tabla
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialSelectedIds ?? [])
  );
  const [isBulkEnrollOpen, setIsBulkEnrollOpen] = useState(false);
  const [bulkCadenceId, setBulkCadenceId] = useState<string>("");
  const [isBulkBusy, setIsBulkBusy] = useState(false);

  // Menús flotantes de la barra masiva («Cambiar etapa» / «Asignar fuente»)
  const [openBulkMenu, setOpenBulkMenu] = useState<"stage" | "source" | null>(
    null
  );
  const bulkMenuContainerRef = useRef<HTMLDivElement | null>(null);

  // Modal de envío a Brevo (Base Maestra)
  const [brevoTargetIds, setBrevoTargetIds] = useState<string[] | null>(null);
  const [brevoLists, setBrevoLists] = useState<BrevoList[]>([]);
  const [selectedBrevoListId, setSelectedBrevoListId] = useState<number | "">("");
  const [brevoLoadingLists, setBrevoLoadingLists] = useState(false);
  const [brevoError, setBrevoError] = useState<string | null>(null);
  const [brevoSyncing, setBrevoSyncing] = useState(false);

  const [draggedOverCol, setDraggedOverCol] = useState<LeadStatus | null>(
    initialDraggedOverCol
  );
  const [enrollModalLead, setEnrollModalLead] = useState<Lead | null>(null);
  const [selectedCadenceId, setSelectedCadenceId] = useState<string>("");

  useEffect(() => {
    if (!openBulkMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        bulkMenuContainerRef.current &&
        !bulkMenuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenBulkMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenBulkMenu(null);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [openBulkMenu]);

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

  // Filtrado elástico reactivo (lógica intacta)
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
      if (
        relevanceFilter !== "all" &&
        (lead.relevance_tier || "unscored") !== relevanceFilter
      ) {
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

  // Resetear paginación al cambiar filtros (no borra initialSelectedIds en el primer render si se pasó)
  const isFirstFilterRun = useRef(true);
  useEffect(() => {
    if (isFirstFilterRun.current) {
      isFirstFilterRun.current = false;
      return;
    }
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
    paginatedLeads.length > 0 &&
    paginatedLeads.every((l) => selectedIds.has(l.id));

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
    setOpenBulkMenu(null);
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
    setOpenBulkMenu(null);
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
    if (!confirm(`¿Eliminar definitivamente ${selectedIds.size} contacto(s)?`)) {
      return;
    }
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
      const res = await syncLeadsToBrevo(
        brevoTargetIds,
        Number(selectedBrevoListId)
      );
      if (res.success) {
        alert(
          `Brevo sincronizado: ${res.syncedCount} subidos a Base Maestra, ${res.skippedCount} omitidos por seguridad (rebotes/bajas/MX inválido)${
            res.failedCount > 0 ? `, ${res.failedCount} fallos` : ""
          }.`
        );
        setBrevoTargetIds(null);
        setSelectedIds(new Set());
        onRefresh();
      } else {
        setBrevoError(
          res.errors.join(" | ") || "No se pudo sincronizar con Brevo."
        );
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

  const clearFilters = () => {
    setSearchTerm("");
    setLanguageFilter("all");
    setCountryFilter("all");
    setInterestFilter("all");
    setSourceFilter("all");
    setRelevanceFilter("all");
    setSequenceFilter("all");
  };

  const inSequenceCount = useMemo(
    () => leads.filter((l) => l.status === "in_sequence").length,
    [leads]
  );
  const repliedCount = useMemo(
    () => leads.filter((l) => l.status === "replied").length,
    [leads]
  );

  const headerSubtitle =
    viewMode === "table"
      ? "Seleccioná varios leads para inscribirlos, moverlos o exportarlos juntos."
      : `${formatInt(inSequenceCount)} ${
          inSequenceCount === 1 ? "lead" : "leads"
        } en calentamiento y ${formatInt(repliedCount)} que ${
          repliedCount === 1 ? "respondió" : "respondieron"
        }. Arrastrá una tarjeta para cambiar su etapa.`;

  const rangeStart =
    filteredLeads.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(currentPage * PAGE_SIZE, filteredLeads.length);
  const paginationItems = useMemo(
    () => buildPaginationItems(currentPage, totalPages),
    [currentPage, totalPages]
  );

  return (
    <div className="max-w-[var(--content-max)] mx-auto flex flex-col gap-6">
      {/* Encabezado */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="type-overline text-ink-subtle">Prospección</div>
          <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
            Pipeline
          </h1>
          <p className="text-[14px] leading-[20px] text-ink-muted">
            {headerSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {onOpenImporter && (
            <Button
              variant="secondary"
              size="lg"
              onClick={onOpenImporter}
            >
              <Upload
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              Importar leads
            </Button>
          )}
          <Button variant="primary" size="lg" onClick={onNewLead}>
            <Plus
              className="w-4 h-4 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            Nuevo lead
          </Button>
        </div>
      </header>

      {/* Búsqueda y filtros (superficie sólida) */}
      <Card
        as="section"
        aria-label="Búsqueda y filtros"
        className="px-5 py-4 flex flex-col gap-4"
      >
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <label className="relative block flex-[1_1_360px] max-w-[560px]">
            <span className="sr-only">Buscar leads</span>
            <Search
              className="w-4 h-4 text-ink-subtle absolute left-3 top-3 pointer-events-none"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <Field
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por correo, agencia, país o etiqueta"
              className="pl-9"
            />
          </label>

          <SegmentedControl<"table" | "compact" | "expanded">
            ariaLabel="Vista"
            value={viewMode}
            onChange={(next) => setViewMode(next)}
            options={[
              { value: "table", label: "Tabla" },
              { value: "compact", label: "Tablero" },
              { value: "expanded", label: "Detallado" },
            ]}
          />
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          <label className="flex flex-col gap-1 text-[12px] leading-[16px] font-semibold text-ink-muted">
            <span>Fuente</span>
            <Select
              controlSize="sm"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="w-auto min-w-[96px]"
            >
              <option value="all">Todas</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="none">Sin fuente</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1 text-[12px] leading-[16px] font-semibold text-ink-muted">
            <span>Afinidad</span>
            <Select
              controlSize="sm"
              value={relevanceFilter}
              onChange={(e) => setRelevanceFilter(e.target.value)}
              className="w-auto min-w-[92px]"
            >
              <option value="all">Todas</option>
              <option value="high">Alta</option>
              <option value="medium">Media</option>
              <option value="low">Baja</option>
              <option value="competitor">Posible DMC</option>
              <option value="unscored">Sin evaluar</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1 text-[12px] leading-[16px] font-semibold text-ink-muted">
            <span>Idioma</span>
            <Select
              controlSize="sm"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="w-auto min-w-[92px]"
            >
              <option value="all">Todos</option>
              <option value="es">Español</option>
              <option value="en">Inglés</option>
              <option value="pt">Portugués</option>
              <option value="de">Alemán</option>
              <option value="fr">Francés</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1 text-[12px] leading-[16px] font-semibold text-ink-muted">
            <span>País</span>
            <Select
              controlSize="sm"
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="w-auto min-w-[92px]"
            >
              <option value="all">Todos</option>
              {availableCountries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </label>

          <label className="flex flex-col gap-1 text-[12px] leading-[16px] font-semibold text-ink-muted">
            <span>Interés</span>
            <Select
              controlSize="sm"
              value={interestFilter}
              onChange={(e) => setInterestFilter(e.target.value)}
              className="w-auto min-w-[92px]"
            >
              <option value="all">Todos</option>
              {availableInterests.map((i) => (
                <option key={i} value={i}>
                  {i.charAt(0).toUpperCase() + i.slice(1)}
                </option>
              ))}
            </Select>
          </label>

          <label className="flex flex-col gap-1 text-[12px] leading-[16px] font-semibold text-ink-muted">
            <span>Secuencia</span>
            <Select
              controlSize="sm"
              value={sequenceFilter}
              onChange={(e) => setSequenceFilter(e.target.value)}
              className="w-auto min-w-[96px]"
            >
              <option value="all">Todas</option>
              {cadences.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="none">Sin secuencia</option>
            </Select>
          </label>

          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Limpiar filtros
          </Button>

          <span className="ml-auto text-[13px] leading-[18px] text-ink-muted pb-1">
            <strong className="tabular-nums text-ink font-bold">
              {formatInt(filteredLeads.length)}
            </strong>{" "}
            {filteredLeads.length === 1 ? "lead" : "leads"}
          </span>
        </div>
      </Card>

      {/* Barra de acciones masivas en vidrio (único elemento de vidrio en Pipeline) */}
      {viewMode === "table" && selectedIds.size > 0 && (
        <GlassPanel
          as="section"
          variant="light"
          radius="lg"
          aria-label="Acciones sobre la selección"
          className="px-4 py-3 flex flex-wrap items-center gap-3 relative z-20"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge
              tone="brand"
              className="h-[26px] text-[13px] font-bold"
            >
              <span className="tabular-nums">{formatInt(selectedIds.size)}</span>{" "}
              {selectedIds.size === 1 ? "seleccionado" : "seleccionados"}
            </Badge>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds(new Set())}
            >
              Deseleccionar
            </Button>

            {allOnPageSelected && selectedIds.size < filteredLeads.length && (
              <Button
                variant="ghost"
                size="sm"
                onClick={selectAllFiltered}
              >
                Seleccionar los {formatInt(filteredLeads.length)}
              </Button>
            )}
          </div>

          <div
            ref={bulkMenuContainerRef}
            className="flex flex-wrap items-center gap-2 ml-auto"
          >
            {cadences.length > 0 && onBulkEnroll && (
              <Button
                variant="primary"
                size="sm"
                disabled={isBulkBusy}
                onClick={() => {
                  setBulkCadenceId(cadences[0]?.id || "");
                  setIsBulkEnrollOpen(true);
                }}
              >
                Inscribir en secuencia
              </Button>
            )}

            {onBulkStatusChange && (
              <div className="relative">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isBulkBusy}
                  aria-expanded={openBulkMenu === "stage"}
                  onClick={() =>
                    setOpenBulkMenu((prev) => (prev === "stage" ? null : "stage"))
                  }
                >
                  Cambiar etapa
                </Button>
                {openBulkMenu === "stage" && (
                  <div
                    role="menu"
                    className="absolute left-0 top-10 z-30 w-52 p-1.5 rounded-md bg-surface border border-border shadow-md flex flex-col gap-0.5 text-[13px] leading-[18px]"
                  >
                    {COLUMNS.map((col) => (
                      <button
                        key={col.id}
                        type="button"
                        role="menuitem"
                        onClick={() => handleBulkStatus(col.id)}
                        className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-sm text-left text-ink hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${col.dotClass}`}
                        />
                        <span>{col.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {sources.length > 0 && onBulkAssignSource && (
              <div className="relative">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isBulkBusy}
                  aria-expanded={openBulkMenu === "source"}
                  onClick={() =>
                    setOpenBulkMenu((prev) =>
                      prev === "source" ? null : "source"
                    )
                  }
                >
                  Asignar fuente
                </Button>
                {openBulkMenu === "source" && (
                  <div
                    role="menu"
                    className="absolute left-0 top-10 z-30 w-56 p-1.5 rounded-md bg-surface border border-border shadow-md flex flex-col gap-0.5 text-[13px] leading-[18px] max-h-64 overflow-y-auto"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleBulkSource("__none__")}
                      className="w-full px-2.5 py-1.5 rounded-sm text-left text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                      Sin fuente asignada
                    </button>
                    {sources.map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        role="menuitem"
                        onClick={() => handleBulkSource(src.id)}
                        className="w-full px-2.5 py-1.5 rounded-sm text-left text-ink hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                      >
                        {src.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <Button
              variant="secondary"
              size="sm"
              disabled={isBulkBusy}
              onClick={() => openBrevoModal(Array.from(selectedIds))}
            >
              Enviar a Brevo
            </Button>

            {onBulkSuppress && (
              <Button
                variant="ghost"
                size="sm"
                disabled={isBulkBusy}
                onClick={() => handleBulkSuppressAction("manual_block")}
                className="text-danger-fg hover:bg-danger-bg"
              >
                Suprimir
              </Button>
            )}

            {onBulkDelete && (
              <Button
                variant="ghost"
                size="sm"
                disabled={isBulkBusy}
                onClick={handleBulkDeleteAction}
                className="text-danger-fg hover:bg-danger-bg"
              >
                Eliminar
              </Button>
            )}
          </div>
        </GlassPanel>
      )}

      {/* VISTAS PRINCIPALES */}
      {viewMode !== "table" ? (
        <section
          aria-label="Tablero de leads por etapa"
          className="-mx-2 px-2 pb-4 overflow-x-auto"
        >
          <div className="flex gap-4 items-start min-w-min">
            {COLUMNS.map((col) => {
              const colLeads = filteredLeads.filter((l) => l.status === col.id);
              const isOver = draggedOverCol === col.id;
              const visibleLimit = columnLimits[col.id] ?? PAGE_SIZE;
              const visibleLeads = colLeads.slice(0, visibleLimit);
              const remainingCount = colLeads.length - visibleLeads.length;

              return (
                <section
                  key={col.id}
                  aria-label={col.title}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (draggedOverCol !== col.id) {
                      setDraggedOverCol(col.id);
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setDraggedOverCol(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDraggedOverCol(null);
                    const leadId =
                      e.dataTransfer.getData("leadId") ||
                      e.dataTransfer.getData("text/plain");
                    if (leadId) onStatusChange(leadId, col.id);
                  }}
                  className={cn(
                    "w-[296px] shrink-0 flex flex-col gap-3 p-3 rounded-xl border border-border transition-colors duration-150",
                    isOver ? "pipeline-column-drop" : "pipeline-column"
                  )}
                >
                  {/* Encabezado de columna */}
                  <header className="flex items-center justify-between gap-2 py-0.5 px-1 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-[10px] h-[10px] rounded-full shrink-0 ${col.dotClass}`}
                      />
                      <div className="min-w-0">
                        <h2 className="font-display text-[16px] leading-[22px] font-semibold text-ink truncate">
                          {col.title}
                        </h2>
                        <div className="text-[12px] leading-[16px] text-ink-muted truncate">
                          {col.subtitle}
                        </div>
                      </div>
                    </div>

                    <span className="inline-flex items-center justify-center min-w-[24px] h-[22px] px-2 rounded-full bg-surface border border-border text-[12px] leading-[16px] font-bold text-ink tabular-nums shrink-0">
                      {formatInt(colLeads.length)}
                    </span>
                  </header>

                  {/* Lista desplazable de tarjetas */}
                  <div className="flex flex-col gap-3 max-h-[calc(100vh-410px)] overflow-y-auto pr-0.5">
                    {/* Zona de suelta resaltada durante el arrastre */}
                    {isOver && (
                      <div className="border-2 border-dashed border-olive rounded-md py-[18px] px-3 text-center text-[13px] leading-[18px] font-semibold text-brand-ink shrink-0">
                        {col.dropLabel}
                      </div>
                    )}

                    {/* Tarjetas de la columna */}
                    {colLeads.length === 0 && !isOver ? (
                      <div className="py-8 px-3 rounded-md border border-dashed border-border text-center text-[12px] leading-[16px] text-ink-subtle">
                        Sin leads en esta etapa
                      </div>
                    ) : (
                      visibleLeads.map((lead) => (
                        <LeadCard
                          key={lead.id}
                          lead={lead}
                          isCompact={viewMode === "compact"}
                          onEdit={onEdit}
                          onDelete={onDelete}
                          onAdvanceStep={onAdvanceStep}
                          onStatusChange={onStatusChange}
                          onOpenConversation={onOpenConversation}
                          onEnrollClick={
                            cadences.length > 0 && onEnrollInSequence
                              ? (targetLead) => {
                                  setEnrollModalLead(targetLead);
                                  setSelectedCadenceId(cadences[0]?.id || "");
                                }
                              : undefined
                          }
                        />
                      ))
                    )}

                    {/* Pie «Ver N más» cuando supera PAGE_SIZE */}
                    {remainingCount > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="self-center shrink-0"
                        onClick={() =>
                          setColumnLimits((prev) => ({
                            ...prev,
                            [col.id]: visibleLimit + PAGE_SIZE,
                          }))
                        }
                      >
                        Ver {formatInt(remainingCount)} más
                      </Button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </section>
      ) : (
        /* VISTA TABLA CON SELECCIÓN */
        <Card
          as="section"
          aria-label="Listado de leads"
          className="overflow-hidden"
        >
          <DataTable className="min-w-[920px]">
            <DataTableHead>
              <tr>
                <DataTableHeaderCell className="w-[44px]">
                  <input
                    type="checkbox"
                    aria-label="Seleccionar todos"
                    checked={allOnPageSelected}
                    onChange={toggleSelectPage}
                    className="manual-step-checkbox focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                  />
                </DataTableHeaderCell>
                <DataTableHeaderCell>Contacto</DataTableHeaderCell>
                <DataTableHeaderCell>Agencia</DataTableHeaderCell>
                <DataTableHeaderCell>Etapa</DataTableHeaderCell>
                <DataTableHeaderCell>Afinidad</DataTableHeaderCell>
                <DataTableHeaderCell>Secuencia</DataTableHeaderCell>
                <DataTableHeaderCell>Próximo envío</DataTableHeaderCell>
                <DataTableHeaderCell>Idioma</DataTableHeaderCell>
              </tr>
            </DataTableHead>

            <DataTableBody>
              {paginatedLeads.length === 0 ? (
                <DataTableRow>
                  <DataTableCell
                    colSpan={8}
                    className="py-12 text-center text-[13px] leading-[18px] text-ink-muted"
                  >
                    No hay leads que coincidan con los filtros actuales.
                  </DataTableCell>
                </DataTableRow>
              ) : (
                paginatedLeads.map((lead) => {
                  const isSelected = selectedIds.has(lead.id);
                  const fullName =
                    [lead.first_name, lead.last_name]
                      .filter(Boolean)
                      .join(" ")
                      .trim() || "—";
                  const statusCfg =
                    STATUS_BADGE_CONFIG[lead.status] || STATUS_BADGE_CONFIG.new;
                  const relevanceCfg =
                    RELEVANCE_BADGE_CONFIG[lead.relevance_tier || "unscored"];
                  const langCode = (lead.preferred_language || "en").toUpperCase();

                  return (
                    <DataTableRow
                      key={lead.id}
                      className={
                        isSelected ? "bg-brand-soft hover:bg-brand-soft" : ""
                      }
                    >
                      <DataTableCell className="w-[44px]">
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar a ${
                            fullName !== "—" ? fullName : lead.email
                          }`}
                          checked={isSelected}
                          onChange={() => toggleSelectOne(lead.id)}
                          className="manual-step-checkbox focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        />
                      </DataTableCell>

                      {/* Contacto */}
                      <DataTableCell>
                        <button
                          type="button"
                          onClick={() => onEdit(lead)}
                          className="font-bold text-ink hover:text-brand-ink hover:underline text-left cursor-pointer rounded-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                          {fullName}
                        </button>
                        <div className="text-[12px] leading-[16px] text-ink-subtle">
                          {lead.email}
                        </div>
                      </DataTableCell>

                      {/* Agencia */}
                      <DataTableCell>
                        <div className="text-ink">
                          {lead.company?.name || "—"}
                        </div>
                        {lead.company?.country && (
                          <div className="text-[12px] leading-[16px] text-ink-muted">
                            {lead.company.country}
                          </div>
                        )}
                      </DataTableCell>

                      {/* Etapa */}
                      <DataTableCell>
                        {lead.status === "replied" && onOpenConversation ? (
                          <button
                            type="button"
                            onClick={() => onOpenConversation(lead.id)}
                            title="Abrir conversación"
                            className="cursor-pointer rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                          >
                            <Badge tone={statusCfg.tone}>{statusCfg.label}</Badge>
                          </button>
                        ) : (
                          <Badge tone={statusCfg.tone}>{statusCfg.label}</Badge>
                        )}
                      </DataTableCell>

                      {/* Afinidad */}
                      <DataTableCell>
                        {relevanceCfg ? (
                          <Badge
                            tone={relevanceCfg.tone}
                            title={lead.relevance_reason || undefined}
                          >
                            {relevanceCfg.tableLabel}
                          </Badge>
                        ) : (
                          <span className="text-ink-subtle">—</span>
                        )}
                      </DataTableCell>

                      {/* Cadencia */}
                      <DataTableCell>
                        {lead.enrollment ? (
                          <div className="flex flex-col gap-1.5 min-w-[120px]">
                            <span className="text-[12px] leading-[16px] tabular-nums text-ink">
                              Paso{" "}
                              <strong className="font-bold">
                                {formatInt(lead.enrollment.current_step_order)} de{" "}
                                {formatInt(lead.enrollment.total_steps)}
                              </strong>
                            </span>
                            <ProgressBar
                              value={lead.enrollment.current_step_order}
                              max={lead.enrollment.total_steps}
                              label="Avance de la secuencia"
                              tone="olive"
                              className="h-[6px]"
                            />
                          </div>
                        ) : (
                          <span className="text-ink-subtle">Sin secuencia</span>
                        )}
                      </DataTableCell>

                      {/* Próximo envío */}
                      <DataTableCell>
                        {lead.status === "in_sequence" &&
                        lead.enrollment?.next_run_at ? (
                          <strong className="tabular-nums font-bold text-ink">
                            {formatNextSendLabel(lead.enrollment.next_run_at)}
                          </strong>
                        ) : (
                          <span className="text-ink-subtle">—</span>
                        )}
                      </DataTableCell>

                      {/* Idioma */}
                      <DataTableCell>
                        <span className="pipeline-chip">{langCode}</span>
                      </DataTableCell>
                    </DataTableRow>
                  );
                })
              )}
            </DataTableBody>
          </DataTable>

          {/* Pie de paginación */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-border bg-surface-muted text-[13px] leading-[18px] text-ink-muted">
            <span>
              Mostrando{" "}
              <strong className="tabular-nums text-ink font-semibold">
                {filteredLeads.length === 0
                  ? "0"
                  : `${formatInt(rangeStart)}–${formatInt(rangeEnd)}`}
              </strong>{" "}
              de{" "}
              <strong className="tabular-nums text-ink font-semibold">
                {formatInt(filteredLeads.length)}
              </strong>{" "}
              {filteredLeads.length === 1 ? "lead" : "leads"}
            </span>

            <nav aria-label="Paginación" className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Página anterior"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center justify-center min-w-[32px] h-[var(--control-sm)] px-2 rounded-sm border border-transparent text-ink-muted font-semibold hover:bg-surface cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                ‹
              </button>

              {paginationItems.map((item, idx) =>
                item === "ellipsis" ? (
                  <span key={`el-${idx}`} className="px-1 text-ink-muted">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    aria-current={item === currentPage ? "page" : undefined}
                    onClick={() => setCurrentPage(item)}
                    className={cn(
                      "inline-flex items-center justify-center min-w-[32px] h-[var(--control-sm)] px-2 rounded-sm text-[13px] font-semibold tabular-nums cursor-pointer transition-colors duration-150",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
                      item === currentPage
                        ? "bg-brand text-on-brand border border-olive"
                        : "border border-transparent text-ink-muted hover:bg-surface"
                    )}
                  >
                    {formatInt(item)}
                  </button>
                )
              )}

              <button
                type="button"
                aria-label="Página siguiente"
                disabled={currentPage >= totalPages}
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                className="inline-flex items-center justify-center min-w-[32px] h-[var(--control-sm)] px-2 rounded-sm border border-transparent text-ink-muted font-semibold hover:bg-surface cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                ›
              </button>
            </nav>
          </div>
        </Card>
      )}

      {/* Modal: Inscribir lead individual en secuencia */}
      {enrollModalLead && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-enroll-single"
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
        >
          <Card
            as="div"
            className="w-full max-w-md rounded-xl shadow-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3
                id="modal-enroll-single"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Inscribir en secuencia
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana"
                onClick={() => setEnrollModalLead(null)}
                className="w-8 h-8 rounded-sm flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

            <p className="text-[14px] leading-[20px] text-ink-muted">
              Vas a inscribir a{" "}
              <strong className="font-semibold text-ink">
                {[enrollModalLead.first_name, enrollModalLead.last_name]
                  .filter(Boolean)
                  .join(" ")
                  .trim() || enrollModalLead.email}
              </strong>{" "}
              desde el paso 1 respetando tu ventana horaria y cupo diario.
            </p>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px]">
              <span className="font-semibold text-ink">Secuencia</span>
              <Select
                value={selectedCadenceId}
                onChange={(e) => setSelectedCadenceId(e.target.value)}
              >
                {cadences.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.steps?.length || 0} pasos)
                  </option>
                ))}
              </Select>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                onClick={() => setEnrollModalLead(null)}
              >
                Cancelar
              </Button>
              <Button variant="primary" onClick={handleEnrollSubmit}>
                Inscribir en secuencia
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Modal: Inscripción masiva en secuencia */}
      {isBulkEnrollOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-enroll-bulk"
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
        >
          <Card
            as="div"
            className="w-full max-w-md rounded-xl shadow-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3
                id="modal-enroll-bulk"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Inscribir {formatInt(selectedIds.size)}{" "}
                {selectedIds.size === 1 ? "lead" : "leads"}
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana"
                onClick={() => setIsBulkEnrollOpen(false)}
                className="w-8 h-8 rounded-sm flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

            <p className="text-[13px] leading-[18px] text-ink-muted">
              Los contactos rebotados, dados de baja, con correo sin MX válido o que
              ya respondieron se omiten solos para cuidar el dominio.
            </p>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px]">
              <span className="font-semibold text-ink">
                Secuencia de calentamiento
              </span>
              <Select
                value={bulkCadenceId}
                onChange={(e) => setBulkCadenceId(e.target.value)}
              >
                {cadences.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.steps?.length || 0} pasos)
                  </option>
                ))}
              </Select>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                disabled={isBulkBusy}
                onClick={() => setIsBulkEnrollOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={isBulkBusy}
                onClick={handleBulkEnrollConfirm}
              >
                {isBulkBusy
                  ? "Inscribiendo…"
                  : `Inscribir ${formatInt(selectedIds.size)} ${
                      selectedIds.size === 1 ? "lead" : "leads"
                    }`}
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Modal: Enviar contactos a Brevo */}
      {brevoTargetIds && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-brevo"
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
        >
          <Card
            as="div"
            className="w-full max-w-md rounded-xl shadow-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3
                id="modal-brevo"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Enviar a Brevo ({formatInt(brevoTargetIds.length)})
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana"
                onClick={() => setBrevoTargetIds(null)}
                className="w-8 h-8 rounded-sm flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

            <p className="text-[13px] leading-[18px] text-ink-muted">
              Se enviarán únicamente contactos limpios (excluyendo bajas, rebotes,
              MX inválidos y suprimidos) y pasarán a «En base maestra».
            </p>

            {brevoLoadingLists ? (
              <div className="flex items-center gap-2 py-4 text-[13px] leading-[18px] text-ink-muted">
                <Loader2
                  className="w-4 h-4 animate-spin text-brand-ink"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span>Cargando listas desde Brevo…</span>
              </div>
            ) : brevoError ? (
              <div className="p-3 rounded-md bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-center gap-2">
                <AlertTriangle
                  className="w-4 h-4 shrink-0"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <span>{brevoError}</span>
              </div>
            ) : (
              <label className="flex flex-col gap-1.5 text-[13px] leading-[18px]">
                <span className="font-semibold text-ink">
                  Lista destino en Brevo
                </span>
                <Select
                  value={selectedBrevoListId}
                  onChange={(e) =>
                    setSelectedBrevoListId(Number(e.target.value))
                  }
                >
                  {brevoLists.map((list) => (
                    <option key={list.id} value={list.id}>
                      #{list.id} — {list.name} (
                      {formatInt(list.uniqueSubscribers)} contactos)
                    </option>
                  ))}
                </Select>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                disabled={brevoSyncing}
                onClick={() => setBrevoTargetIds(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={
                  brevoSyncing ||
                  brevoLoadingLists ||
                  !selectedBrevoListId ||
                  Boolean(brevoError)
                }
                onClick={handleBrevoSyncConfirm}
              >
                {brevoSyncing ? "Enviando…" : "Enviar a Brevo"}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
