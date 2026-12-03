"use client";

import React from "react";
import {
  Globe,
  Kanban,
  FileSpreadsheet,
  FolderArchive,
  Workflow,
  ShieldCheck,
  BarChart3,
  Shield,
  LogOut,
  MessageSquare,
} from "lucide-react";
import { type AuthUser } from "@/lib/session";

export type NavTab =
  | "kanban"
  | "replies"
  | "importer"
  | "resources"
  | "cadences"
  | "analytics"
  | "access";

interface NavbarProps {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  quota?: {
    emailsSentToday: number;
    dailyLimit: number;
  };
  repliedCount?: number;
  currentUser?: AuthUser | null;
  onLogout?: () => void;
}

export function Navbar({
  activeTab,
  setActiveTab,
  quota,
  repliedCount = 0,
  currentUser,
  onLogout,
}: NavbarProps) {
  const sent = quota?.emailsSentToday ?? 0;
  const limit = quota?.dailyLimit ?? 30;
  const percentage = Math.min(100, Math.round((sent / limit) * 100));

  return (
    <header className="border-b border-slate-200 bg-white sticky top-0 z-30 shadow-xs">
      <div className="mx-auto max-w-[1700px] px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          {/* Logo / Brand */}
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-indigo-600 p-2 text-white shadow-xs">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-slate-900 tracking-tight">
                  Latincoming
                </span>
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 uppercase tracking-wider border border-indigo-100">
                  DMC Receptivo B2B
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Prospección y Calentamiento de Agencias Emisivas
              </p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <nav className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              onClick={() => setActiveTab("kanban")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "kanban"
                  ? "bg-white text-indigo-600 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Kanban className="h-4 w-4" />
              <span>Pipeline</span>
            </button>

            <button
              onClick={() => setActiveTab("replies")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "replies"
                  ? "bg-white text-indigo-600 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <MessageSquare className="h-4 w-4" />
              <span>Respuestas</span>
              {repliedCount > 0 && (
                <span className="rounded-full bg-blue-600 text-white px-1.5 py-0.2 text-[10px] font-bold">
                  {repliedCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab("importer")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "importer"
                  ? "bg-white text-indigo-600 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Importar CSV</span>
            </button>

            <button
              onClick={() => setActiveTab("resources")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "resources"
                  ? "bg-white text-indigo-600 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FolderArchive className="h-4 w-4" />
              <span>Recursos</span>
            </button>

            <button
              onClick={() => setActiveTab("cadences")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "cadences"
                  ? "bg-white text-indigo-600 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Workflow className="h-4 w-4" />
              <span>Secuencias</span>
            </button>

            <button
              onClick={() => setActiveTab("analytics")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "analytics"
                  ? "bg-white text-indigo-600 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <BarChart3 className="h-4 w-4" />
              <span>Métricas & ROI</span>
            </button>

            {currentUser?.role === "admin" && (
              <button
                onClick={() => setActiveTab("access")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === "access"
                    ? "bg-white text-indigo-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Shield className="h-4 w-4" />
                <span>Accesos</span>
              </button>
            )}
          </nav>

          {/* Domain Warmup Status & User Session */}
          <div className="hidden md:flex items-center gap-2.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <div>
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="text-slate-500 font-medium">Warmup 24h</span>
                  <span className="font-bold text-slate-700">
                    {sent}/{limit} emails
                  </span>
                </div>
                <div className="w-24 bg-slate-200 rounded-full h-1.5 mt-0.5 overflow-hidden">
                  <div
                    className="bg-emerald-500 h-1.5 rounded-full transition-all"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            </div>

            {currentUser && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5">
                <div className="text-right leading-tight">
                  <p className="text-[11px] font-semibold text-slate-800 max-w-[120px] truncate">
                    {currentUser.full_name}
                  </p>
                  <p className="text-[10px] text-slate-500 uppercase font-medium">
                    {currentUser.role === "admin"
                      ? "Admin"
                      : currentUser.role === "operator"
                        ? "Operador"
                        : "Lectura"}
                  </p>
                </div>
                {onLogout && (
                  <button
                    onClick={onLogout}
                    title="Cerrar sesión"
                    className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
