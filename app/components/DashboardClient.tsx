"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Navbar, type NavTab } from "@/app/components/Navbar";
import { TodayView } from "@/app/components/TodayView";
import { KanbanBoard } from "@/app/components/KanbanBoard";
import { CsvUploader } from "@/app/components/CsvUploader";
import { ResourcesView } from "@/app/components/ResourcesView";
import { CadencesView } from "@/app/components/CadencesView";
import { ResultadosView } from "@/app/components/ResultadosView";
import { DerivadosView } from "@/app/components/DerivadosView";
import { EnviosView } from "@/app/components/EnviosView";
import { AccessControlView } from "@/app/components/AccessControlView";
import { RepliesInboxView } from "@/app/components/RepliesInboxView";
import { LeadModal } from "@/app/components/LeadModal";
import { VersionWatcher } from "@/app/components/VersionWatcher";
import { type AuthUser } from "@/lib/session";
import {
  getLeads,
  updateLeadStatus,
  deleteLead,
  enrollLeadInSequence,
  advanceLeadStep,
  createLead,
  updateLead,
  bulkEnrollLeadsInSequence,
  bulkUpdateLeadStatus,
  bulkAssignLeadsToSource,
  bulkDeleteLeads,
  bulkSuppressLeads,
} from "@/app/actions/leads";
import { getResources } from "@/app/actions/resources";
import { getCadences } from "@/app/actions/cadences";
import { getDashboardStats } from "@/app/actions/stats";
import { getLeadSources } from "@/app/actions/sources";
import {
  type Lead,
  type LeadStatus,
  type Resource,
  type Cadence,
  type LeadSource,
  type DashboardStats,
  type LeadFormData,
  type SuppressionReason,
} from "@/types/database";
import {
  Users,
  Building2,
  Workflow,
  Flame,
  MessageSquare,
  UserCheck,
  Loader2,
} from "lucide-react";

interface DashboardClientProps {
  initialUser: AuthUser;
  initialBuildId: string;
}

export function DashboardClient({ initialUser, initialBuildId }: DashboardClientProps) {
  const [activeTab, setActiveTab] = useState<NavTab>("today");
  const [selectedReplyLeadId, setSelectedReplyLeadId] = useState<string | null>(null);
  const [currentUser] = useState<AuthUser>(initialUser);

  const [leads, setLeads] = useState<Lead[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [cadences, setCadences] = useState<Cadence[]>([]);
  const [sources, setSources] = useState<LeadSource[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);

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

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [leadsData, resData, cadData, srcData, statsData] = await Promise.all([
        getLeads(),
        getResources(),
        getCadences(),
        getLeadSources(),
        getDashboardStats(),
      ]);

      setLeads(leadsData);
      setResources(resData);
      setCadences(cadData);
      setSources(srcData);
      setStats(statsData);
    } catch (err) {
      console.error("Error al cargar datos de PostgreSQL:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  const refreshSilently = useCallback(async () => {
    try {
      const [leadsData, cadData, srcData, statsData] = await Promise.all([
        getLeads(),
        getCadences(),
        getLeadSources(),
        getDashboardStats(),
      ]);
      setLeads(leadsData);
      setCadences(cadData);
      setSources(srcData);
      setStats(statsData);
    } catch {
      // Ignorar errores transitorios en refresco en segundo plano
    }
  }, []);

  const handleTabChange = (nextTab: NavTab) => {
    setActiveTab(nextTab);
    if (nextTab === "kanban" || nextTab === "today" || nextTab === "cadences") {
      refreshSilently();
    }
  };

  const handleOpenConversation = (leadId: string) => {
    setSelectedReplyLeadId(leadId);
    setActiveTab("replies");
  };

  const handleStatusChange = async (leadId: string, newStatus: LeadStatus) => {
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

  const handleAdvanceStep = async (leadId: string, nextStep: number) => {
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

  const handleEnrollInSequence = async (leadId: string, cadenceId: string) => {
    const res = await enrollLeadInSequence(leadId, cadenceId);
    if (res.success) {
      loadData();
    } else {
      alert("Error al inscribir en la secuencia: " + res.error);
    }
  };

  const handleBulkEnroll = async (leadIds: string[], cadenceId: string) => {
    const res = await bulkEnrollLeadsInSequence(leadIds, cadenceId);
    if (res.success) {
      if (res.skippedCount > 0) {
        alert(
          `Se inscribieron ${res.enrolledCount} contactos. Se omitieron ${res.skippedCount} por seguridad (rebotes/bajas/MX inválido).`
        );
      }
      await loadData();
    } else {
      alert("Error en inscripción masiva: " + res.error);
    }
  };

  const handleBulkStatusChange = async (leadIds: string[], newStatus: LeadStatus) => {
    const res = await bulkUpdateLeadStatus(leadIds, newStatus);
    if (res.success) {
      await loadData();
    } else {
      alert("Error al actualizar lote: " + res.error);
    }
  };

  const handleBulkAssignSource = async (leadIds: string[], sourceId: string | null) => {
    const res = await bulkAssignLeadsToSource(leadIds, sourceId);
    if (res.success) {
      await loadData();
    } else {
      alert("Error al asignar base: " + res.error);
    }
  };

  const handleBulkDelete = async (leadIds: string[]) => {
    const res = await bulkDeleteLeads(leadIds);
    if (res.success) {
      await loadData();
    } else {
      alert("Error al eliminar lote: " + res.error);
    }
  };

  const handleBulkSuppress = async (leadIds: string[], reason: SuppressionReason) => {
    const res = await bulkSuppressLeads(leadIds, reason);
    if (res.success) {
      await loadData();
    } else {
      alert("Error al enviar a blacklist: " + res.error);
    }
  };

  const handleSaveLead = async (formData: LeadFormData) => {
    const res = leadToEdit
      ? await updateLead(leadToEdit.id, formData)
      : await createLead(formData);

    if (res.success) {
      loadData();
    }
    return res;
  };

  const handleDeleteLead = async (leadId: string) => {
    if (!confirm("¿Deseas eliminar este contacto de la base de datos?")) return;

    setLeads((prev) => prev.filter((l) => l.id !== leadId));
    await deleteLead(leadId);
    getDashboardStats().then(setStats);
  };

  const handleImportComplete = () => {
    loadData();
  };

  const isBosqueTab =
    activeTab === "today" ||
    activeTab === "importer" ||
    activeTab === "kanban" ||
    activeTab === "cadences" ||
    activeTab === "resultados" ||
    activeTab === "derivados" ||
    activeTab === "envios" ||
    activeTab === "resources" ||
    activeTab === "access";

  return (
    <div
      className={
        isBosqueTab
          ? "flex flex-col lg:flex-row gap-4 min-h-screen p-4"
          : "flex flex-col lg:flex-row gap-4 min-h-screen lg:h-screen lg:max-h-screen lg:overflow-hidden p-4"
      }
    >
      <Navbar
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        quota={stats?.quota}
        repliedCount={stats?.replied ?? 0}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {isBosqueTab ? (
        <main className="flex-1 min-w-0 p-4 lg:pl-2">
          {activeTab === "today" ? (
            <TodayView
              currentUser={currentUser}
              stats={stats}
              leads={leads}
              onNavigate={handleTabChange}
              onOpenConversation={handleOpenConversation}
              onStatsChanged={refreshSilently}
            />
          ) : activeTab === "importer" ? (
            <CsvUploader
              sources={sources}
              cadences={cadences}
              onImportComplete={handleImportComplete}
              onNavigate={handleTabChange}
            />
          ) : activeTab === "cadences" ? (
            <CadencesView
              cadences={cadences}
              resources={resources}
              leads={leads}
              onRefresh={loadData}
            />
          ) : activeTab === "resultados" ? (
            <ResultadosView
              sources={sources}
              onNavigate={handleTabChange}
            />
          ) : activeTab === "derivados" ? (
            <DerivadosView
              sources={sources}
              onOpenConversation={handleOpenConversation}
            />
          ) : activeTab === "envios" ? (
            <EnviosView
              quota={stats?.quota}
              onSourcesUpdated={refreshSilently}
              onOpenReplies={() => handleTabChange("replies")}
              onOpenConversation={handleOpenConversation}
            />
          ) : activeTab === "resources" ? (
            <ResourcesView
              resources={resources}
              cadences={cadences}
              onRefresh={loadData}
            />
          ) : activeTab === "access" && currentUser?.role === "admin" ? (
            <AccessControlView currentUser={currentUser} />
          ) : (
            <KanbanBoard
              leads={leads}
              cadences={cadences}
              sources={sources}
              onStatusChange={handleStatusChange}
              onDelete={handleDeleteLead}
              onEdit={handleOpenEditLead}
              onNewLead={handleOpenCreateLead}
              onAdvanceStep={handleAdvanceStep}
              onEnrollInSequence={handleEnrollInSequence}
              onBulkEnroll={handleBulkEnroll}
              onBulkStatusChange={handleBulkStatusChange}
              onBulkAssignSource={handleBulkAssignSource}
              onBulkDelete={handleBulkDelete}
              onBulkSuppress={handleBulkSuppress}
              onOpenConversation={handleOpenConversation}
              onOpenImporter={() => handleTabChange("importer")}
              onRefresh={loadData}
            />
          )}
        </main>
      ) : (
        <main className="flex-1 min-w-0 min-h-0 flex flex-col space-y-2 overflow-hidden">
          {/* KPI Bar Resumen Compacto para las vistas existentes aún no rediseñadas */}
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
                  Derivados / Brevo
                </span>
                <p className="text-base font-bold text-purple-600 leading-tight">
                  {(stats?.assignedToSales ?? 0) + (stats?.addedToMaster ?? 0)}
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

          {isLoading && (
            <div className="flex items-center justify-center gap-2 py-2 text-xs font-medium text-ink-muted shrink-0">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-ink" />
              <span>Sincronizando con base de datos…</span>
            </div>
          )}

          {!isLoading && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {activeTab === "replies" && (
                <RepliesInboxView
                  initialLeadId={selectedReplyLeadId}
                  onDataChanged={refreshSilently}
                />
              )}
            </div>
          )}
        </main>
      )}

      <LeadModal
        isOpen={isLeadModalOpen}
        onClose={() => setIsLeadModalOpen(false)}
        leadToEdit={leadToEdit}
        cadences={cadences}
        sources={sources}
        onSave={handleSaveLead}
      />

      <VersionWatcher initialVersion={initialBuildId} />
    </div>
  );
}
