"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Navbar, type NavTab } from "@/app/components/Navbar";
import { KanbanBoard } from "@/app/components/KanbanBoard";
import { CsvUploader } from "@/app/components/CsvUploader";
import { ResourcesView } from "@/app/components/ResourcesView";
import { CadencesView } from "@/app/components/CadencesView";
import { LeadModal } from "@/app/components/LeadModal";
import {
  getLeads,
  updateLeadStatus,
  deleteLead,
  enrollLeadInSequence,
  advanceLeadStep,
  createLead,
  updateLead,
} from "@/app/actions/leads";
import { getResources } from "@/app/actions/resources";
import { getCadences } from "@/app/actions/cadences";
import { getDashboardStats } from "@/app/actions/stats";
import {
  type Lead,
  type LeadStatus,
  type Resource,
  type Cadence,
  type DashboardStats,
  type LeadFormData,
} from "@/types/database";
import {
  Users,
  Building2,
  FolderArchive,
  Workflow,
  Flame,
  MessageSquare,
  UserCheck,
  Loader2,
} from "lucide-react";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<NavTab>("kanban");

  const [leads, setLeads] = useState<Lead[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [cadences, setCadences] = useState<Cadence[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Estados del modal de lead (creación y edición)
  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  const [leadToEdit, setLeadToEdit] = useState<Lead | null>(null);

  const handleOpenCreateLead = () => {
    setLeadToEdit(null);
    setIsLeadModalOpen(true);
  };

  const handleOpenEditLead = (lead: Lead) => {
    setLeadToEdit(lead);
    setIsLeadModalOpen(true);
  };

  // Carga reactiva de datos desde Supabase
  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [leadsData, resData, cadData, statsData] = await Promise.all([
        getLeads(),
        getResources(),
        getCadences(),
        getDashboardStats(),
      ]);

      setLeads(leadsData);
      setResources(resData);
      setCadences(cadData);
      setStats(statsData);
    } catch (err) {
      console.error("Error al cargar datos de Supabase:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Manejador de cambio de estado en Kanban
  const handleStatusChange = async (leadId: string, newStatus: LeadStatus) => {
    // Actualización optimista local
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l))
    );

    const res = await updateLeadStatus(leadId, newStatus);
    if (!res.success) {
      console.error("Error al actualizar estado:", res.error);
      loadData();
    } else {
      getDashboardStats().then(setStats);
    }
  };

  // Manejador para avanzar de paso (+1) en la secuencia
  const handleAdvanceStep = async (leadId: string, nextStep: number) => {
    // Optimista
    setLeads((prev) =>
      prev.map((l) => {
        if (l.id === leadId && l.enrollment) {
          return {
            ...l,
            enrollment: {
              ...l.enrollment,
              current_step_order: nextStep,
            },
          };
        }
        return l;
      })
    );

    await advanceLeadStep(leadId, nextStep);
    loadData();
  };

  // Manejador para inscribir un lead en una secuencia
  const handleEnrollInSequence = async (leadId: string, cadenceId: string) => {
    const res = await enrollLeadInSequence(leadId, cadenceId);
    if (res.success) {
      loadData();
    } else {
      alert("Error al inscribir en la secuencia: " + res.error);
    }
  };

  // Manejador para guardar lead (creación o edición) desde el modal
  const handleSaveLead = async (formData: LeadFormData) => {
    const res = leadToEdit
      ? await updateLead(leadToEdit.id, formData)
      : await createLead(formData);

    if (res.success) {
      loadData();
    }
    return res;
  };

  // Manejador de eliminación de lead
  const handleDeleteLead = async (leadId: string) => {
    if (!confirm("¿Deseas eliminar este contacto de la base de datos?")) return;

    setLeads((prev) => prev.filter((l) => l.id !== leadId));
    await deleteLead(leadId);
    getDashboardStats().then(setStats);
  };

  // Callback cuando se completa una importación CSV
  const handleImportComplete = () => {
    loadData();
    setActiveTab("kanban");
  };

  return (
    <div className="h-screen max-h-screen bg-slate-50 flex flex-col overflow-hidden">
      {/* Navbar con pestañas y medidor de warmup */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        quota={stats?.quota}
      />

      {/* Main Container que ocupa el 100% del alto restante sin provocar scroll vertical de página */}
      <main className="flex-1 mx-auto w-full max-w-[1750px] px-3 py-2.5 sm:px-4 lg:px-6 flex flex-col min-h-0 space-y-2">
        {/* KPI Bar Resumen Compacto */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 shrink-0">
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-2xs flex items-center justify-between">
            <div>
              <span className="text-[9px] font-semibold text-slate-500 uppercase tracking-wider">
                Total Contactos
              </span>
              <p className="text-base font-bold text-slate-900 leading-tight">
                {stats?.totalLeads ?? 0}
              </p>
            </div>
            <div className="rounded-md bg-indigo-50 p-1.5 text-indigo-600">
              <Users className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-2xs flex items-center justify-between">
            <div>
              <span className="text-[9px] font-semibold text-slate-500 uppercase tracking-wider">
                En Calentamiento
              </span>
              <p className="text-base font-bold text-amber-600 leading-tight">
                {stats?.inSequence ?? 0}
              </p>
            </div>
            <div className="rounded-md bg-amber-50 p-1.5 text-amber-600">
              <Flame className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-2xs flex items-center justify-between">
            <div>
              <span className="text-[9px] font-semibold text-slate-500 uppercase tracking-wider">
                Respondieron
              </span>
              <p className="text-base font-bold text-blue-600 leading-tight">
                {stats?.replied ?? 0}
              </p>
            </div>
            <div className="rounded-md bg-blue-50 p-1.5 text-blue-600">
              <MessageSquare className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-2xs flex items-center justify-between">
            <div>
              <span className="text-[9px] font-semibold text-slate-500 uppercase tracking-wider">
                Derivados Ventas
              </span>
              <p className="text-base font-bold text-purple-600 leading-tight">
                {stats?.assignedToSales ?? 0}
              </p>
            </div>
            <div className="rounded-md bg-purple-50 p-1.5 text-purple-600">
              <UserCheck className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-2xs flex items-center justify-between">
            <div>
              <span className="text-[9px] font-semibold text-slate-500 uppercase tracking-wider">
                Agencias Emisivas
              </span>
              <p className="text-base font-bold text-slate-900 leading-tight">
                {stats?.totalCompanies ?? 0}
              </p>
            </div>
            <div className="rounded-md bg-slate-100 p-1.5 text-slate-600">
              <Building2 className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-2xs flex items-center justify-between">
            <div>
              <span className="text-[9px] font-semibold text-slate-500 uppercase tracking-wider">
                Secuencias Activas
              </span>
              <p className="text-base font-bold text-slate-900 leading-tight">
                {stats?.totalCadences ?? 0}
              </p>
            </div>
            <div className="rounded-md bg-emerald-50 p-1.5 text-emerald-600">
              <Workflow className="h-3.5 w-3.5" />
            </div>
          </div>
        </div>

        {/* Loading Indicator */}
        {isLoading && (
          <div className="flex items-center justify-center gap-2 py-2 text-xs font-medium text-slate-500 shrink-0">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
            <span>Sincronizando con base de datos...</span>
          </div>
        )}

        {/* Tab Content que ocupa exactamente el espacio restante sin generar scroll en main */}
        {!isLoading && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {activeTab === "kanban" && (
              <KanbanBoard
                leads={leads}
                cadences={cadences}
                onStatusChange={handleStatusChange}
                onDelete={handleDeleteLead}
                onEdit={handleOpenEditLead}
                onNewLead={handleOpenCreateLead}
                onAdvanceStep={handleAdvanceStep}
                onEnrollInSequence={handleEnrollInSequence}
                onRefresh={loadData}
              />
            )}

            {activeTab === "importer" && (
              <CsvUploader onImportComplete={handleImportComplete} />
            )}

            {activeTab === "resources" && (
              <ResourcesView resources={resources} onRefresh={loadData} />
            )}

            {activeTab === "cadences" && (
              <CadencesView
                cadences={cadences}
                resources={resources}
                onRefresh={loadData}
              />
            )}
          </div>
        )}

        {/* Modal para Crear y Modificar Contactos Manualmente */}
        <LeadModal
          isOpen={isLeadModalOpen}
          onClose={() => setIsLeadModalOpen(false)}
          leadToEdit={leadToEdit}
          cadences={cadences}
          onSave={handleSaveLead}
        />
      </main>
    </div>
  );
}
