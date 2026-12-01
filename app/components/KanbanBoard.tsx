"use client";

import React, { useState, useMemo } from "react";
import { type Lead, type LeadStatus, type Cadence } from "@/types/database";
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
  MapPin,
  Tag,
  Building2,
  ChevronDown,
  Edit2,
  Trash2,
} from "lucide-react";

interface KanbanBoardProps {
  leads: Lead[];
  cadences?: Cadence[];
  onStatusChange: (leadId: string, newStatus: LeadStatus) => void;
  onDelete: (leadId: string) => void;
  onEdit: (lead: Lead) => void;
  onNewLead: () => void;
  onAdvanceStep?: (leadId: string, nextStep: number) => void;
  onEnrollInSequence?: (leadId: string, cadenceId: string) => void;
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
    subtitle: "CRM central",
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

export function KanbanBoard({
  leads,
  cadences = [],
  onStatusChange,
  onDelete,
  onEdit,
  onNewLead,
  onAdvanceStep,
  onEnrollInSequence,
  onRefresh,
}: KanbanBoardProps) {
  // Filtros Elásticos
  const [searchTerm, setSearchTerm] = useState("");
  const [languageFilter, setLanguageFilter] = useState<string>("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [interestFilter, setInterestFilter] = useState<string>("all");
  const [sequenceFilter, setSequenceFilter] = useState<string>("all");

  // Opciones de vista: "compact" (por defecto) | "expanded" | "table"
  const [viewMode, setViewMode] = useState<"compact" | "expanded" | "table">("compact");

  const [draggedOverCol, setDraggedOverCol] = useState<LeadStatus | null>(null);
  const [enrollModalLead, setEnrollModalLead] = useState<Lead | null>(null);
  const [selectedCadenceId, setSelectedCadenceId] = useState<string>("");

  // Extracción dinámica de países e intereses existentes para los filtros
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
      // Filtro idioma
      if (languageFilter !== "all" && lead.preferred_language !== languageFilter) {
        return false;
      }
      // Filtro país
      if (
        countryFilter !== "all" &&
        (lead.company?.country || "").toLowerCase() !== countryFilter.toLowerCase()
      ) {
        return false;
      }
      // Filtro interés
      if (
        interestFilter !== "all" &&
        !lead.interests.some((t) => t.toLowerCase() === interestFilter.toLowerCase())
      ) {
        return false;
      }
      // Filtro secuencia
      if (sequenceFilter !== "all") {
        if (sequenceFilter === "none" && lead.enrollment) return false;
        if (
          sequenceFilter !== "none" &&
          lead.enrollment?.cadence_id !== sequenceFilter
        ) {
          return false;
        }
      }
      // Búsqueda libre
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const fullName = `${lead.first_name} ${lead.last_name || ""}`.toLowerCase();
        const email = lead.email.toLowerCase();
        const company = (lead.company?.name || "").toLowerCase();
        const country = (lead.company?.country || "").toLowerCase();

        const match =
          fullName.includes(term) ||
          email.includes(term) ||
          company.includes(term) ||
          country.includes(term) ||
          lead.interests.some((t) => t.toLowerCase().includes(term));

        if (!match) return false;
      }
      return true;
    });
  }, [leads, languageFilter, countryFilter, interestFilter, sequenceFilter, searchTerm]);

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
    sequenceFilter !== "all";

  const clearFilters = () => {
    setSearchTerm("");
    setLanguageFilter("all");
    setCountryFilter("all");
    setInterestFilter("all");
    setSequenceFilter("all");
  };

  return (
    <div className="flex flex-col h-full space-y-2.5 min-h-0">
      {/* Barra de Filtros Elásticos & Herramientas */}
      <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs space-y-2 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Input de Búsqueda rápida */}
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar email, empresa, contacto o tags..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {/* Switch de Vistas (Compacta / Expandida / Tabla Lista) */}
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
            <button
              onClick={() => setViewMode("compact")}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-all ${
                viewMode === "compact"
                  ? "bg-white text-indigo-700 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Vista compacta (óptima para 300+ leads)"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Compacta</span>
            </button>
            <button
              onClick={() => setViewMode("expanded")}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-all ${
                viewMode === "expanded"
                  ? "bg-white text-indigo-700 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Vista detallada con tags completos"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Detallada</span>
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-all ${
                viewMode === "table"
                  ? "bg-white text-indigo-700 shadow-2xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Vista en tabla para segmentación masiva"
            >
              <TableIcon className="h-3.5 w-3.5" />
              <span>Lista / Tabla</span>
            </button>
          </div>

          {/* Botón Nuevo Contacto */}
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
            className="text-[11px] font-medium text-slate-700 bg-slate-50 rounded-md border border-slate-200 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer max-w-[150px]"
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
            className="text-[11px] font-medium text-slate-700 bg-slate-50 rounded-md border border-slate-200 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer max-w-[150px]"
          >
            <option value="all">Interés: Todos</option>
            {availableInterests.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          {/* Filtro Secuencia */}
          <select
            value={sequenceFilter}
            onChange={(e) => setSequenceFilter(e.target.value)}
            className="text-[11px] font-medium text-slate-700 bg-slate-50 rounded-md border border-slate-200 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer max-w-[160px]"
          >
            <option value="all">Secuencia: Todas</option>
            <option value="none">Sin secuencia</option>
            {cadences.map((cad) => (
              <option key={cad.id} value={cad.id}>
                {cad.name}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="text-[10px] text-rose-600 hover:text-rose-800 font-semibold px-2 py-0.5 rounded border border-rose-200 bg-rose-50 cursor-pointer"
            >
              Limpiar filtros
            </button>
          )}

          <div className="ml-auto text-[11px] text-slate-500 font-medium">
            Mostrando <strong className="text-slate-800">{filteredLeads.length}</strong> de{" "}
            {leads.length} leads
          </div>
        </div>
      </div>

      {/* VISTA 1 & 2: KANBAN (Compacta o Expandida) */}
      {viewMode !== "table" ? (
        <div className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden rounded-xl border border-slate-200/80 bg-slate-100/50 p-2">
          <div className="flex gap-3 h-full items-stretch min-w-max">
            {COLUMNS.map((col) => {
              const colLeads = filteredLeads.filter((l) => l.status === col.id);
              const isTarget = draggedOverCol === col.id;

              return (
                <div
                  key={col.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDraggedOverCol(col.id);
                  }}
                  onDragLeave={() => {
                    setDraggedOverCol(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const leadId = e.dataTransfer.getData("text/plain");
                    if (leadId) {
                      onStatusChange(leadId, col.id);
                    }
                    setDraggedOverCol(null);
                  }}
                  className={`w-[260px] lg:w-[275px] xl:w-[285px] shrink-0 flex flex-col rounded-xl border transition-all ${
                    isTarget
                      ? "bg-indigo-50/80 border-indigo-500 ring-2 ring-indigo-400"
                      : "bg-slate-100/90 border-slate-200/80"
                  } p-2.5 h-full min-h-0`}
                >
                  {/* Cabecera de la columna */}
                  <div className={`pb-2 mb-2 border-b-2 ${col.headerBorder} shrink-0`}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-bold text-xs">
                        {col.icon}
                        <span>{col.title}</span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${col.badgeBg}`}
                      >
                        {colLeads.length}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                      {col.subtitle}
                    </p>
                  </div>

                  {/* Lista de tarjetas con scroll vertical interno exclusivo */}
                  <div className="space-y-2 flex-1 overflow-y-auto pr-1 min-h-0 scrollbar-thin">
                    {colLeads.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-10 text-center text-slate-400 border-2 border-dashed border-slate-200/90 rounded-lg my-1">
                        <p className="text-[11px]">Soltar aquí</p>
                      </div>
                    ) : (
                      colLeads.map((lead) => (
                        <div key={lead.id} className="relative">
                          <LeadCard
                            lead={lead}
                            isCompact={viewMode === "compact"}
                            onEdit={onEdit}
                            onDelete={onDelete}
                            onAdvanceStep={onAdvanceStep}
                          />

                          {/* Botón rápido para asignar secuencia en "Sin Iniciar" */}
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
        /* VISTA 3: TABLA DE ALTA DENSIDAD PARA 300+ LEADS */
        <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          <div className="overflow-x-auto overflow-y-auto flex-1 scrollbar-thin">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-700 sticky top-0 z-10">
                <tr>
                  <th className="px-3.5 py-2.5">Email</th>
                  <th className="px-3.5 py-2.5">Contacto</th>
                  <th className="px-3.5 py-2.5">Agencia / Empresa</th>
                  <th className="px-3.5 py-2.5">País</th>
                  <th className="px-3.5 py-2.5">Idioma</th>
                  <th className="px-3.5 py-2.5">Estado</th>
                  <th className="px-3.5 py-2.5">Secuencia & Paso</th>
                  <th className="px-3.5 py-2.5">Intereses</th>
                  <th className="px-3.5 py-2.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3.5 py-2 font-mono font-medium text-slate-900">
                      {lead.email}
                    </td>
                    <td className="px-3.5 py-2 font-medium">
                      {lead.first_name || lead.last_name
                        ? `${lead.first_name} ${lead.last_name || ""}`.trim()
                        : "—"}
                    </td>
                    <td className="px-3.5 py-2">{lead.company?.name || "—"}</td>
                    <td className="px-3.5 py-2">{lead.company?.country || "—"}</td>
                    <td className="px-3.5 py-2">
                      <span className="font-bold text-[10px] uppercase bg-slate-100 px-1.5 py-0.5 rounded">
                        {lead.preferred_language}
                      </span>
                    </td>
                    <td className="px-3.5 py-2">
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
                      </select>
                    </td>
                    <td className="px-3.5 py-2">
                      {lead.enrollment ? (
                        <div className="flex items-center gap-1.5 text-[11px] text-amber-900 font-medium">
                          <span className="truncate max-w-[120px]">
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
                    <td className="px-3.5 py-2">
                      <div className="flex flex-wrap gap-1">
                        {(lead.interests || []).slice(0, 2).map((t, i) => (
                          <span
                            key={i}
                            className="bg-slate-100 text-slate-600 px-1 text-[10px] rounded"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3.5 py-2 text-right">
                      <div className="flex items-center justify-end gap-1.5">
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
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Inscribir en Secuencia */}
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
              Inscribir a{" "}
              <strong className="text-slate-900">{enrollModalLead.email}</strong> en un
              flujo de calentamiento automático:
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
    </div>
  );
}
