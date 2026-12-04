"use client";

import React from "react";
import {
  Leaf,
  Sun,
  SquareKanban,
  MessageSquare,
  Upload,
  Briefcase,
  BarChart3,
  Workflow,
  Send,
  Folder,
  Shield,
  LogOut,
} from "lucide-react";
import { type AuthUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { Badge, GlassPanel } from "@/app/components/ui";

export type NavTab =
  | "today"
  | "kanban"
  | "replies"
  | "importer"
  | "derivados"
  | "resultados"
  | "cadences"
  | "envios"
  | "resources"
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

function getInitials(fullName: string | undefined): string {
  if (!fullName || !fullName.trim()) return "LM";
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getRoleLabel(role: AuthUser["role"] | undefined): string {
  if (role === "admin") return "Administrador";
  if (role === "operator") return "Operador";
  return "Lectura";
}

export function Navbar({
  activeTab,
  setActiveTab,
  repliedCount = 0,
  currentUser,
  onLogout,
}: NavbarProps) {
  const prospeccionItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    counter?: number;
  }> = [
    {
      id: "today",
      label: "Hoy",
      icon: <Sun className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />,
    },
    {
      id: "kanban",
      label: "Pipeline",
      icon: (
        <SquareKanban className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
      ),
    },
    {
      id: "replies",
      label: "Respuestas",
      icon: (
        <MessageSquare className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
      ),
      counter: repliedCount,
    },
    {
      id: "importer",
      label: "Importar leads",
      icon: <Upload className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />,
    },
  ];

  const comercialItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "derivados",
      label: "Derivados a comercial",
      icon: (
        <Briefcase className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
      ),
    },
    {
      id: "resultados",
      label: "Resultados",
      icon: (
        <BarChart3 className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
      ),
    },
  ];

  const automatizacionItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    visible?: boolean;
  }> = [
    {
      id: "cadences",
      label: "Secuencias",
      icon: <Workflow className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />,
    },
    {
      id: "envios",
      label: "Envíos",
      icon: <Send className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />,
    },
    {
      id: "resources",
      label: "Recursos",
      icon: <Folder className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />,
    },
    {
      id: "access",
      label: "Accesos",
      icon: <Shield className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />,
      visible: !currentUser || currentUser.role === "admin",
    },
  ];

  const renderNavButton = (item: {
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    counter?: number;
  }) => {
    const isActive = activeTab === item.id;
    const showCounter = typeof item.counter === "number" && item.counter > 0;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setActiveTab(item.id)}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "flex items-center w-full h-[var(--control-lg)] lg:h-[var(--control-md)] px-[14px] rounded-full text-[14px] leading-[20px] cursor-pointer transition-colors duration-150",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2",
          showCounter ? "justify-between" : "gap-3",
          isActive
            ? "bg-brand text-on-brand font-semibold focus-visible:outline-focus-ring"
            : "sidebar-nav-idle font-medium focus-visible:outline-on-dark"
        )}
      >
        {showCounter ? (
          <>
            <span className="flex items-center gap-3 min-w-0">
              {item.icon}
              <span className="truncate">{item.label}</span>
            </span>
            <Badge
              tone={isActive ? "neutral" : "brand"}
              className="tabular-nums"
            >
              {item.counter!.toLocaleString("es-AR")}
            </Badge>
          </>
        ) : (
          <>
            {item.icon}
            <span className="truncate">{item.label}</span>
          </>
        )}
      </button>
    );
  };

  return (
    <GlassPanel
      as="aside"
      variant="dark"
      radius="xl"
      className="w-full lg:w-[var(--sidebar-width)] lg:shrink-0 lg:sticky lg:top-4 lg:h-[calc(100vh-32px)] lg:self-start pt-6 px-4 pb-4 flex flex-col gap-7"
    >
      {/* Marca */}
      <div className="flex items-center gap-3 px-2">
        <div className="w-9 h-9 rounded-md bg-brand text-on-brand flex items-center justify-center shrink-0">
          <Leaf className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="font-display text-[18px] leading-[22px] font-semibold text-on-dark truncate">
            Latincoming
          </div>
          <div className="text-[12px] leading-[16px] sidebar-muted truncate">
            Lead Manager
          </div>
        </div>
      </div>

      {/* Navegación principal */}
      <nav aria-label="Principal" className="flex flex-col gap-1">
        <div className="type-overline sidebar-muted px-[14px] pb-2">Prospección</div>
        {prospeccionItems.map(renderNavButton)}

        <div className="type-overline sidebar-muted px-[14px] pt-5 pb-2">
          Comercial
        </div>
        {comercialItems.map(renderNavButton)}

        <div className="type-overline sidebar-muted px-[14px] pt-5 pb-2">
          Automatización
        </div>
        {automatizacionItems
          .filter((item) => item.visible !== false)
          .map(renderNavButton)}
      </nav>

      {/* Usuario autenticado */}
      {currentUser && (
        <div className="mt-auto flex items-center gap-3 p-3 rounded-lg sidebar-profile-card">
          <div className="w-10 h-10 rounded-full bg-brand text-on-brand text-[13px] font-bold flex items-center justify-center shrink-0">
            {getInitials(currentUser.full_name)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-on-dark truncate">
              {currentUser.full_name}
            </div>
            <div className="text-[12px] leading-[16px] sidebar-muted truncate">
              {getRoleLabel(currentUser.role)}
            </div>
          </div>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="w-[var(--control-lg)] h-[var(--control-lg)] -mr-1 rounded-md flex items-center justify-center sidebar-nav-idle cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark shrink-0"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </GlassPanel>
  );
}
